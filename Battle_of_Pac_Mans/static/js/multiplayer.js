/** Browser-side room lobby, input relay, and live multiplayer display. */
(() => {
  const canvas = document.querySelector("#game-board");
  const overlay = document.querySelector("#overlay");
  const views = [...document.querySelectorAll(".menu-view")];
  const gameLayout = document.querySelector(".game-layout");
  const onlinePanel = document.querySelector("#online-panel");
  const skillDock = document.querySelector("#skill-dock");
  onlinePanel.prepend(skillDock);
  const settingsForm = document.querySelector("#settings-form");
  const rankList = document.querySelector("#online-ranking");
  const feedList = document.querySelector("#online-feed");
  const lobbyList = document.querySelector("#lobby-player-list");
  const status = document.querySelector("#online-status");

  let socket = null;
  let selectedMode = "single";
  let localPlayerId = "";
  let host = false;
  let started = false;
  let lastState = null;
  let countdownValue = null;
  let localColor = "#ff4b55";
  let localAlive = true;
  let lastLobby = null;
  document.querySelector("#network-mode").value = settings.networkMode || "single";
  document.querySelector("#player-nickname").value = settings.nickname || `玩家${100000 + Math.floor(Math.random() * 900000)}`;

  function showView(name) {
    views.forEach((view) => view.classList.toggle("hidden", view.dataset.view !== name));
    overlay.classList.remove("hidden");
  }

  function showStatus(text, error = false) {
    status.textContent = text;
    status.style.color = error ? "#ff9d9d" : "";
  }

  function nickname() {
    const field = document.querySelector("#player-nickname");
    const name = field.value.trim() || `玩家${100000 + Math.floor(Math.random() * 900000)}`;
    field.value = name;
    settings.nickname = name;
    try { localStorage.setItem("pacman-game-settings", JSON.stringify(settings)); } catch {}
    return name;
  }

  function connect() {
    return new Promise((resolve, reject) => {
      if (socket && socket.readyState === WebSocket.OPEN) return resolve();
      const hostName = location.hostname || "localhost";
const isHttps = location.protocol === 'https:';
const protocol = isHttps ? 'wss:' : 'ws:';
// 关键：有显式端口就用端口；没有则 HTTPS(隧道)不带端口、本地才补 :8080
const portSuffix = location.port
    ? `:${location.port}`
    : (isHttps ? '' : ':8080');
socket = new WebSocket(`${protocol}//${hostName}${portSuffix}/ws`);
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", () => reject(new Error("连接失败。请确认房主已启动联机服务，且双方在同一局域网。")), { once: true });
      socket.addEventListener("message", (event) => {
        try { receive(JSON.parse(event.data)); } catch { showStatus("收到无效的房间数据。", true); }
      });
      socket.addEventListener("close", () => {
        if (started) showStatus("与房间断开连接。", true);
      });
    });
  }

  function send(data) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data));
  }

  async function openOnline() {
    selectedMode = document.querySelector("#network-mode").value;
    showView("online-lobby");
    document.querySelector("#lobby-title").textContent = "联机房间";
    document.querySelector("#lobby-player-list").replaceChildren();
    document.querySelector("#room-code-display").textContent = "";
    document.querySelector("#lobby-start-button").classList.add("hidden");
    document.querySelector("#guest-join-form").classList.toggle("hidden", selectedMode.startsWith("host") || selectedMode === "single");
    if (selectedMode === "single") {
      showStatus("请先到设置中选择房主或房客身份。", true);
      return;
    }
    showStatus("正在连接房间服务…");
    try {
      await connect();
      if (selectedMode.startsWith("host")) {
        host = true;
        send({ type: "createRoom", mode: selectedMode, nickname: nickname(), settings });
      } else {
        host = false;
        showStatus("输入房主显示的6位房间号加入。房主的设置将用于本局。 ");
      }
    } catch (error) { showStatus(error.message, true); }
  }

  function updateLobby(message) {
    lastLobby = message;
    localPlayerId = message.playerId || localPlayerId;
    host = Boolean(message.host);
    document.querySelector("#room-code-display").textContent = `房间号：${message.code}`;
    showStatus(`等待玩家加入：${message.players.length}/${message.capacity} 人`);
    lobbyList.replaceChildren();
    for (const [index, player] of message.players.entries()) {
      const item = document.createElement("div");
      item.className = "lobby-player";
      item.style.borderLeft = `4px solid ${player.color}`;
      item.textContent = `${index + 1}. ${player.nickname}`;
      if (player.host) { const badge = document.createElement("small"); badge.textContent = "房主"; item.append(badge); }
      lobbyList.append(item);
    }
    document.querySelector("#lobby-start-button").classList.toggle("hidden", !host);
    const modeWrap = document.querySelector("#room-game-mode-wrap");
    modeWrap.classList.toggle("hidden", !host);
    document.querySelector("#room-game-mode").value = message.gameMode || "classic";
    document.querySelector("#guest-join-form").classList.add("hidden");
    if (!started) showView("online-lobby");
  }

  function formatScore(score) {
    return Number(score || 0).toLocaleString("zh-CN", { maximumFractionDigits: 1 });
  }

  function updateScores(game) {
    const players = [...(game.players || [])].sort((a, b) => b.score - a.score);
    rankList.replaceChildren();
    for (const player of players) {
      const item = document.createElement("li");
      item.classList.toggle("self", player.id === localPlayerId);
      item.style.color = player.color;
      item.textContent = `${player.nickname}  ${formatScore(player.score)}${player.alive ? "" : " · 淘汰"}`;
      rankList.append(item);
    }
    feedList.replaceChildren();
    for (const text of game.feed || []) {
      const item = document.createElement("li"); item.textContent = text; feedList.append(item);
    }
    const own = game.players.find((player) => player.id === localPlayerId);
    if (own) {
      document.querySelector("#score").textContent = formatScore(own.score);
      document.querySelector("#length").textContent = own.snake.length;
    }
    document.querySelector("#rock-count").textContent = game.rocks.length;
    document.querySelector("#mode-label").textContent = "联机";
    for (const key of ["E", "Q"]) {
      const value = own?.cooldowns[key] || 0;
      const label = document.querySelector(`#${key.toLowerCase()}-cooldown`);
      label.textContent = value > 0 ? `冷却 ${Math.ceil(value / 1000)}s` : key === "Q" && own?.qRemaining > 0 ? `强化 ${Math.ceil(own.qRemaining / 1000)}s` : "可用";
      document.querySelector(`#skill-${key.toLowerCase()}`).disabled = !own?.alive || value > 0 || Boolean(game.cinematic) || (key === "Q" && own?.qRemaining > 0);
    }
  }

  function receive(message) {
    if (message.type === "error") { showStatus(message.message, true); return; }
    if (message.type === "room-closed") {
      showStatus(message.message, true); cleanupGame(); return;
    }
    if (message.type === "lobby") {
      if (message.status === "lobby") {
        started = false; countdownValue = null; cleanupGame(); updateLobby(message);
      }
      return;
    }
    if (message.type === "countdown") { countdownValue = message.value; return; }
    if (message.type === "replay-vote") {
      document.querySelector("#replay-status").textContent = `${message.nickname}请求再来一局（${message.votes}/${message.total}）`;
      return;
    }
    if (message.type === "game-started") {
      localPlayerId = message.playerId; started = true; localColor = message.color || localColor;
      countdownValue = 3;
      canvas.width = Math.min(900, message.settings.mapSize * 30); canvas.height = canvas.width;
      onlinePanel.classList.remove("hidden"); skillDock.classList.toggle("hidden", message.mode !== "fun");
      gameLayout.classList.add("online-mode");
      overlay.classList.add("hidden");
      return;
    }
    if (message.type === "snapshot") {
      localPlayerId = message.playerId || localPlayerId;
      lastState = message;
      if (started) {
        drawMultiplayerBoard(canvas, message);
        const own = message.players.find((player) => player.id === localPlayerId);
        if (own) localAlive = own.alive;
        if (countdownValue !== null && message.phase === "countdown") drawCountdown(canvas, countdownValue, localColor);
        updateScores(message);
      }
      return;
    }
    if (message.type === "game-over") {
      started = false;
      countdownValue = null;
      document.querySelector("#replay-status").textContent = "";
      onlinePanel.classList.add("hidden"); skillDock.classList.add("hidden"); gameLayout.classList.remove("online-mode");
      const target = document.querySelector("#online-final-ranking");
      target.replaceChildren();
      for (const [index, player] of message.ranking.entries()) {
        const row = document.createElement("div");
        row.className = `online-final-row${player.id === message.playerId ? " self" : ""}`;
        row.style.borderLeft = `5px solid ${player.color}`;
        row.innerHTML = `<span>${index + 1}</span><span></span><strong>${formatScore(player.score)}</strong>`;
        row.children[1].textContent = player.nickname;
        target.append(row);
      }
      showView("online-gameover");
    }
  }

  function cleanupGame() {
    started = false; lastState = null;
    onlinePanel.classList.add("hidden"); skillDock.classList.add("hidden"); gameLayout.classList.remove("online-mode");
  }

  function leaveRoom() {
    send({ type: "leave" });
    socket?.close(); socket = null;
    cleanupGame();
    views.forEach((view) => view.classList.toggle("hidden", view.dataset.view !== "home"));
    overlay.classList.remove("hidden");
  }

  document.querySelector("#open-online").addEventListener("click", openOnline);
  document.querySelector("#join-room-button").addEventListener("click", () => {
    const code = document.querySelector("#room-code-input").value.trim();
    if (!/^\d{6}$/.test(code)) { showStatus("房间号需要是6位数字。", true); return; }
    send({ type: "joinRoom", code, mode: selectedMode, nickname: nickname() });
  });
  document.querySelector("#room-code-input").addEventListener("keydown", (event) => { if (event.key === "Enter") document.querySelector("#join-room-button").click(); });
  document.querySelector("#lobby-start-button").addEventListener("click", () => send({ type: "startGame" }));
  document.querySelector("#room-game-mode").addEventListener("change", (event) => send({ type: "setGameMode", mode: event.target.value }));
  document.querySelector("#lobby-exit-button").addEventListener("click", leaveRoom);
  document.querySelector("#online-gameover-home").addEventListener("click", () => send({ type: "returnLobby" }));
  document.querySelector("#spectator-resume").addEventListener("click", () => overlay.classList.add("hidden"));
  document.querySelector("#spectator-lobby").addEventListener("click", () => {
    if (lastLobby) updateLobby(lastLobby);
    showView("online-lobby");
    showStatus("本局仍在进行，你正在观战。可退出房间返回主页面。");
    document.querySelector("#lobby-start-button").classList.add("hidden");
    document.querySelector("#room-game-mode-wrap").classList.add("hidden");
  });
  document.querySelector("#online-replay").addEventListener("click", () => {
    send({ type: "replay" });
    document.querySelector("#replay-status").textContent = "你请求再来一局，等待其他玩家…";
  });
  for (const button of document.querySelectorAll("[data-skill]")) button.addEventListener("click", () => send({ type: "skill", key: button.dataset.skill }));

  const vectors = { ArrowUp: "up", w: "up", W: "up", ArrowRight: "right", d: "right", D: "right", ArrowDown: "down", s: "down", S: "down", ArrowLeft: "left", a: "left", A: "left" };
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && started && !localAlive) {
      event.preventDefault();
      showView("spectator-menu");
      return;
    }
    if (!started) return;
    if (vectors[event.key]) { event.preventDefault(); send({ type: "direction", direction: vectors[event.key] }); }
    else if (!event.repeat && event.key.toLowerCase() === "e") send({ type: "skill", key: "E" });
    else if (!event.repeat && event.key.toLowerCase() === "q") send({ type: "skill", key: "Q" });
  });
  canvas.addEventListener("pointerdown", (event) => { if (started && event.pointerType === "mouse" && event.button === 0) send({ type: "boost", held: true }); });
  window.addEventListener("pointerup", () => { if (started) send({ type: "boost", held: false }); });
})();
