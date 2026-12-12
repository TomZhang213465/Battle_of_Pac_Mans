
const canvas = document.querySelector("#game-board");
const skillDock = document.querySelector("#skill-dock");
const gameLayout = document.querySelector(".game-layout");
const skillButtons = { E: document.querySelector("#skill-e"), Q: document.querySelector("#skill-q") };
const settings = loadSettings();
const state = createGameState(settings.mapSize);
const ui = {
  score: document.querySelector("#score"), length: document.querySelector("#length"),
  rocks: document.querySelector("#rock-count"), mode: document.querySelector("#mode-label"),
  eCooldown: document.querySelector("#e-cooldown"), qCooldown: document.querySelector("#q-cooldown"),
  newRecord: document.querySelector("#new-record"),
};
let previousFrame = 0;
let accumulator = 0;
let activeMode = "classic";
let roundRecorded = false;
let previousBestScore = 0;
let menus;

function scoreText(score) {
  return Number.isInteger(score) ? String(score) : Number(score).toLocaleString("zh-CN", { maximumFractionDigits: 1 });
}

function refresh(now = performance.now()) {
  ui.score.textContent = scoreText(state.score);
  ui.newRecord.classList.toggle("hidden", state.score <= previousBestScore);
  ui.length.textContent = state.snake.length || 3;
  ui.rocks.textContent = state.rocks.length;
  ui.mode.textContent = activeMode === "fun" ? "趣味版" : "经典版";
  skillDock.classList.toggle("hidden", activeMode !== "fun" || state.phase !== "running");
  gameLayout.classList.toggle("fun-mode", activeMode === "fun" && (state.phase === "running" || state.phase === "paused"));
  if (activeMode === "fun") {
    const eLeft = getSkillRemaining(state, "E", now);
    const qLeft = getSkillRemaining(state, "Q", now);
    const qActive = getQRemaining(state, now);
    ui.eCooldown.textContent = eLeft > 0 ? `冷却 ${Math.ceil(eLeft)}s` : "可用";
    ui.qCooldown.textContent = qActive > 0 ? `强化 ${qActive.toFixed(1)}s` : qLeft > 0 ? `冷却 ${Math.ceil(qLeft)}s` : "可用";
    skillButtons.E.disabled = eLeft > 0 || Boolean(state.cinematic) || state.phase !== "running";
    skillButtons.Q.disabled = qLeft > 0 || qActive > 0 || Boolean(state.cinematic) || state.phase !== "running";
  }
  drawBoard(canvas, state, now);
}

function startRound(mode = activeMode) {
  activeMode = mode;
  roundRecorded = false;
  previousBestScore = Number(loadBestScores()[`${settings.mapSize}:${activeMode}`]?.score || 0);
  const pixelSize = Math.min(900, settings.mapSize * 30);
  canvas.width = pixelSize; canvas.height = pixelSize;
  resetGame(state, performance.now(), settings, activeMode);
  refresh();
  if (state.phase === "over") { finishRound(); return; }
  menus.hide();
  previousFrame = performance.now(); accumulator = 0;
  requestAnimationFrame(frame);
}

function finishRound() {
  if (roundRecorded) return;
  state.phase = "over"; state.boostHeld = false; state.cinematic = null;
  roundRecorded = true;
  recordBestScore(state.columns, state.score, activeMode);
  refresh();
  menus.showGameOver(state.score, state.snake.length, state.columns, activeMode);
}

function setDirection(name) {
  if (state.phase !== "running" || state.cinematic) return;
  const vectors = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
  const next = vectors[name];
  if (next && !(next.x === -state.direction.x && next.y === -state.direction.y)) state.nextDirection = next;
}

function setBoost(held) {
  state.boostHeld = held && state.phase === "running" && !state.cinematic;
}

function useSkill(key) {
  if (startSkill(state, key, performance.now())) {
    accumulator = 0;
    refresh();
  }
}

function pauseGame() {
  if (state.phase !== "running" || state.cinematic) return;
  state.phase = "paused"; state.boostHeld = false;
  menus.showPause();
}

function continueGame() {
  if (state.phase !== "paused") return;
  state.phase = "running"; menus.hide();
  previousFrame = performance.now(); accumulator = 0;
  requestAnimationFrame(frame);
}

function returnHome() {
  state.phase = "home"; state.boostHeld = false; state.cinematic = null;
  menus.showHome(); refresh();
}

function frame(now) {
  if (state.phase !== "running") return;
  if (state.cinematic) {
    const shouldEnd = updateSkill(state, now);
    refresh(now);
    previousFrame = now; accumulator = 0;
    if (shouldEnd) { finishRound(); return; }
    requestAnimationFrame(frame);
    return;
  }

  accumulator += now - previousFrame;
  previousFrame = now;
  const currentSpeed = state.speed + (state.boostHeld ? 3 : 0);
  const stepDuration = 1000 / currentSpeed;
  while (accumulator >= stepDuration && state.phase === "running" && !state.cinematic) {
    accumulator -= stepDuration;
    if (!advanceSnake(state, now)) { finishRound(); return; }
    if (state.phase === "over") { finishRound(); return; }
  }
  if (!state.cinematic) addScheduledRock(state, now);
  refresh(now);
  requestAnimationFrame(frame);
}

menus = createMenus({
  getSettings: () => settings,
  onSaveSettings: (saved) => {
    Object.assign(settings, saved);
    state.columns = saved.mapSize; state.rows = saved.mapSize;
    canvas.width = Math.min(900, saved.mapSize * 30); canvas.height = canvas.width;
    refresh();
  },
  onStart: (mode) => startRound(mode),
  onContinue: continueGame,
  onReturnHome: returnHome,
  onRestart: () => startRound(activeMode),
});

bindControls(setDirection, pauseGame, setBoost, useSkill);
menus.showHome();
refresh();




