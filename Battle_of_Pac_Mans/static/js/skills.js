/** Trigger timed E/Q skills and animate their short game-pausing intro. */

const SKILL_INTRO_MS = 1200;
const E_FLIGHT_LEG_MS = 900;
const Q_DURATION_MS = 6000;

function startSkill(state, key, now) {
  if (state.mode !== "fun" || state.phase !== "running" || state.cinematic) return false;
  if (key === "Q" && now < state.qActiveUntil) return false;
  if (now < state.cooldowns[key]) return false;

  const cooldownMs = key === "E" ? 20_000 : 30_000;
  state.cooldowns[key] = now + cooldownMs;
  state.cinematic = {
    type: key,
    startedAt: now,
    cooldownUpdatedAt: now,
    origin: { ...state.snake[0] },
    target: key === "E" && state.candy ? { ...state.candy } : null,
    collected: false,
  };
  state.boostHeld = false;
  return true;
}

/** Advance the skill cut-in while ordinary snake movement remains frozen. */
function updateSkill(state, now) {
  const scene = state.cinematic;
  if (scene) {
    const cooldownElapsed = now - scene.cooldownUpdatedAt;
    state.cooldowns.E += cooldownElapsed;
    state.cooldowns.Q += cooldownElapsed;
    scene.cooldownUpdatedAt = now;
    const elapsed = now - scene.startedAt;
    if (scene.type === "E" && elapsed >= SKILL_INTRO_MS + E_FLIGHT_LEG_MS && !scene.collected) {
      scene.collected = true;
      if (scene.target) {
        // The Pac-Man head returns to its original cell after the candy pickup.
        collectCandy(state, scene.target, state.speed);
      }
    }
    if (scene.type === "E" && elapsed >= SKILL_INTRO_MS + E_FLIGHT_LEG_MS * 2) {
      state.cinematic = null;
    } else if (scene.type === "Q" && elapsed >= SKILL_INTRO_MS) {
      state.qActiveUntil = now + Q_DURATION_MS;
      state.cinematic = null;
    }
  }
  return state.phase === "over" && !state.cinematic;
}

function getSkillRemaining(state, key, now) {
  return Math.max(0, (state.cooldowns[key] - now) / 1000);
}

function getQRemaining(state, now) {
  return Math.max(0, (state.qActiveUntil - now) / 1000);
}



