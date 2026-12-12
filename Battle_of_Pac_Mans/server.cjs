const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8080);
const rooms = new Map();
const sockets = new Set();
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml" };

function sendFrame(socket, data, opcode = 1) {
  if (socket.destroyed || !socket.writable) return;
  const body = Buffer.from(data);
  let header;
  if (body.length < 126) header = Buffer.from([0x80 | opcode, body.length]);
  else if (body.length < 65536) { header = Buffer.alloc(4); header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(body.length, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(body.length), 2); }
  socket.write(Buffer.concat([header, body]));
}

function send(peer, message) {
  try { sendFrame(peer.socket, JSON.stringify(message)); } catch { peer.socket.destroy(); }
}

function parseFrames(peer, chunk) {
  peer.buffer = Buffer.concat([peer.buffer, chunk]);
  while (peer.buffer.length >= 2) {
    const first = peer.buffer[0], second = peer.buffer[1];
    const opcode = first & 15, masked = (second & 128) !== 0;
    let length = second & 127, offset = 2;
    if (length === 126) { if (peer.buffer.length < 4) return; length = peer.buffer.readUInt16BE(2); offset = 4; }
    else if (length === 127) { if (peer.buffer.length < 10) return; const wide = peer.buffer.readBigUInt64BE(2); if (wide > 1_000_000n) return peer.socket.destroy(); length = Number(wide); offset = 10; }
    const maskLength = masked ? 4 : 0;
    if (peer.buffer.length < offset + maskLength + length) return;
    const mask = masked ? peer.buffer.subarray(offset, offset + 4) : null;
    offset += maskLength;
    const payload = Buffer.from(peer.buffer.subarray(offset, offset + length));
    peer.buffer = peer.buffer.subarray(offset + length);
    if (masked) for (let i = 0; i < payload.length; i += 1) payload[i] ^= mask[i % 4];
    if (opcode === 8) { peer.socket.end(); return; }
    if (opcode === 9) { sendFrame(peer.socket, payload, 10); continue; }
    if (opcode === 1) {
      try { handleMessage(peer, JSON.parse(payload.toString("utf8"))); }
      catch { send(peer, { type: "error", message: "消息格式无效。" }); }
    }
  }
}

function randomCode() {
  let code;
  do { code = String(100000 + Math.floor(Math.random() * 900000)); } while (rooms.has(code));
  return code;
}

function cleanNickname(value) {
  const name = String(value || "").replace(/[<>\r\n]/g, "").trim().slice(0, 16);
  return name || `玩家${100000 + Math.floor(Math.random() * 900000)}`;
}

function gameSettings(value = {}) {
  const number = (key, fallback, min, max, integer = false) => {
    let result = Number(value[key]);
    if (!Number.isFinite(result)) result = fallback;
    result = Math.max(min, Math.min(max, result));
    return integer ? Math.round(result) : result;
  };
  return {
    initialSpeed: number("initialSpeed", 5, 1, 20),
    acceleration: number("acceleration", .5, 0, 5),
    rockInterval: number("rockInterval", 14, 2, 120, true),
    initialRocks: number("initialRocks", 0, 0, 20, true),
    mapSize: number("mapSize", 25, 10, 50, true),
  };
}

function announce(room, message) {
  room.feed.unshift(message);
  room.feed = room.feed.slice(0, 8);
}

function broadcastLobby(room) {
  const players = room.clients.map((peer) => ({ id: peer.id, nickname: peer.nickname, color: peer.color, host: peer === room.host }));
  for (const peer of room.clients) send(peer, { type: "lobby", code: room.code, capacity: room.capacity, host: peer === room.host, playerId: peer.id, players, status: room.phase, gameMode: room.gameMode });
}

function removePeer(peer) {
  if (peer.removed) return;
  peer.removed = true;
  sockets.delete(peer);
  const room = peer.room;
  if (!room) return;
  if (peer === room.host) {
    for (const member of room.clients) if (member !== peer) send(member, { type: "room-closed", message: "房主已退出，房间关闭。" });
    rooms.delete(room.code);
    return;
  }
  room.clients = room.clients.filter((member) => member !== peer);
  room.replayVotes?.delete(peer.id);
  if (room.phase === "running" && room.game) {
    const player = room.game.players.find((item) => item.id === peer.id);
    if (player?.alive) killPlayer(room, player);
  }
  announce(room, `${peer.nickname}退出了房间`);
  broadcastLobby(room);
  broadcastSnapshot(room);
}

function handleMessage(peer, message) {
  if (!message || typeof message !== "object") return;
  if (message.type === "createRoom") {
    if (peer.room) return send(peer, { type: "error", message: "你已经在一个房间里。" });
    const mode = String(message.mode || "host2");
    const capacity = mode === "host4" ? 4 : mode === "host3" ? 3 : 2;
    const room = { code: randomCode(), capacity, clients: [peer], host: peer, settings: gameSettings(message.settings), gameMode: "classic", phase: "lobby", game: null, feed: [], replayVotes: new Set() };
    peer.room = room; peer.nickname = cleanNickname(message.nickname); peer.color = ["#ff4b55", "#ffeb3b", "#4ca8ff", "#55d682"][0]; peer.id = crypto.randomUUID();
    rooms.set(room.code, room);
    broadcastLobby(room);
    return;
  }
  if (message.type === "joinRoom") {
    const code = String(message.code || "").replace(/\D/g, "").slice(0, 6);
    const room = rooms.get(code);
    if (!room) return send(peer, { type: "error", message: "房间号不存在，请检查后重试。" });
    const requested = String(message.mode || "guest2");
    const requestedCapacity = requested === "guest4" ? 4 : requested === "guest3" ? 3 : 2;
    if (requestedCapacity !== room.capacity) return send(peer, { type: "error", message: `这是${room.capacity}人房间，请在设置中选择对应人数。` });
    if (room.phase !== "lobby") return send(peer, { type: "error", message: "游戏已经开始，无法加入。" });
    if (room.clients.length >= room.capacity) return send(peer, { type: "error", message: "房间人数已满。" });
    peer.room = room; peer.nickname = cleanNickname(message.nickname); peer.id = crypto.randomUUID();
    peer.color = ["#ff4b55", "#ffeb3b", "#4ca8ff", "#55d682"][room.clients.length];
    room.clients.push(peer);
    announce(room, `${peer.nickname}加入了房间`);
    broadcastLobby(room);
    return;
  }
  const room = peer.room;
  if (!room) return send(peer, { type: "error", message: "请先加入房间。" });
  if (message.type === "leave") { peer.socket.end(); return; }
  if (message.type === "startGame") {
    if (peer !== room.host || room.phase !== "lobby") return;
    startGame(room);
    return;
  }
  if (message.type === "setGameMode" && peer === room.host && room.phase === "lobby") {
    room.gameMode = message.mode === "fun" ? "fun" : "classic";
    broadcastLobby(room);
    return;
  }
  if (message.type === "replay" && room.phase === "over") {
    if (!room.replayVotes.has(peer.id)) {
      room.replayVotes.add(peer.id);
      announce(room, `${peer.nickname}请求再来一局`);
      for (const member of room.clients) send(member, { type: "replay-vote", playerId: peer.id, nickname: peer.nickname, votes: room.replayVotes.size, total: room.clients.length });
    }
    if (room.clients.length && room.clients.every((member) => room.replayVotes.has(member.id))) startGame(room);
    return;
  }
  if (message.type === "returnLobby" && room.phase === "over") {
    room.phase = "lobby"; room.game = null; room.replayVotes = new Set();
    announce(room, "所有玩家返回了联机房间。");
    broadcastLobby(room);
    return;
  }
  if (message.type === "direction" && room.phase === "running") {
    const directions = { up: { x: 0, y: -1 }, right: { x: 1, y: 0 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 } };
    const target = directions[message.direction];
    const player = room.game.players.find((item) => item.id === peer.id);
    if (target && player && !(target.x === -player.direction.x && target.y === -player.direction.y)) player.nextDirection = target;
  }
  if (message.type === "boost" && room.phase === "running") {
    const player = room.game.players.find((item) => item.id === peer.id);
    if (player) player.boost = Boolean(message.held);
  }
  if (message.type === "skill" && room.phase === "running") castSkill(room, peer, message.key);
}

function spawnFor(size, priorHeads) {
  const directions = [{ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }];
  const candidates = [];
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) for (const direction of directions) {
    const head = { x, y };
    const points = [-2, -1, 0, 1, 2, 3].map((step) => ({ x: x + direction.x * step, y: y + direction.y * step }));
    if (points.some((point) => point.x < 0 || point.y < 0 || point.x >= size || point.y >= size)) continue;
    if (priorHeads.some((other) => Math.hypot(other.x - x, other.y - y) < 6)) continue;
    candidates.push({ head, direction, snake: [head, points[1], points[0]] });
  }
  return candidates.length ? candidates[Math.floor(Math.random() * candidates.length)] : null;
}

function newRock(game) {
  const safe = game.players.filter((player) => player.alive).map((player) => player.snake[0]);
  const choices = [];
  for (let y = 0; y < game.size; y += 1) for (let x = 0; x < game.size; x += 1) {
    const occupied = game.players.some((player) => player.alive && player.snake.some((part) => part.x === x && part.y === y)) ||
      game.rocks.some((rock) => rock.x === x && rock.y === y) || game.candies.some((candy) => candy.x === x && candy.y === y);
    const nearHead = safe.some((head) => (head.y === y && Math.abs(head.x - x) < 3) || (head.x === x && Math.abs(head.y - y) < 3));
    if (!occupied && !nearHead) choices.push({ x, y });
  }
  if (!choices.length) return null;
  const kinds = ["stone", "tree", "thorn"];
  return { ...choices[Math.floor(Math.random() * choices.length)], kind: kinds[Math.floor(Math.random() * kinds.length)] };
}

function candyCell(game) {
  const legal = [], fallback = [];
  const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let y = 0; y < game.size; y += 1) for (let x = 0; x < game.size; x += 1) {
    if (game.players.some((player) => player.alive && player.snake.some((part) => part.x === x && part.y === y)) || game.rocks.some((rock) => rock.x === x && rock.y === y) || game.candies.some((candy) => candy.x === x && candy.y === y)) continue;
    const blocked = (cx, cy) => cx < 0 || cy < 0 || cx >= game.size || cy >= game.size || game.rocks.some((rock) => rock.x === cx && rock.y === cy);
    const spot = { x, y };
    fallback.push(spot);
    if (sides.filter(([dx, dy]) => blocked(x + dx, y + dy)).length < 3) legal.push(spot);
  }
  const cells = legal.length ? legal : fallback;
  return cells.length ? cells[Math.floor(Math.random() * cells.length)] : null;
}

function addCandy(game, color) {
  const spot = candyCell(game);
  if (spot) game.candies.push({ ...spot, color, id: game.nextCandyId++ });
}

function startGame(room) {
  const colors = ["#ff4b55", "#ffeb3b", "#4ca8ff", "#55d682"];
  const names = ["小红", "小黄", "小蓝", "小绿"];
  room.replayVotes = new Set();
  const participants = room.clients.map((peer) => ({ peer, id: peer.id, nickname: peer.nickname, color: peer.color, bot: false }));
  while (participants.length < room.capacity) {
    const i = participants.length;
    participants.push({ peer: null, id: `bot-${i}`, nickname: names[i], color: colors[i], bot: true });
  }
  const size = room.settings.mapSize;
  const spawnHeads = [];
  const players = participants.map((participant) => {
    const spawn = spawnFor(size, spawnHeads);
    if (!spawn) return null;
    spawnHeads.push(spawn.head);
    return { ...participant, alive: true, score: 0, snake: spawn.snake, direction: spawn.direction, nextDirection: spawn.direction,
      t: participant.bot ? .06 + Math.random() * .05 : 0, targetCandy: null,
      speed: room.settings.initialSpeed, moveAccumulator: 0, cooldowns: { E: 0, Q: 0 }, qUntil: 0, boost: false };
  });
  if (players.some((player) => !player)) {
    for (const peer of room.clients) send(peer, { type: "error", message: "地图空间不足，无法安排所有玩家的安全出生点。请增大地图边长。" });
    return;
  }
  const game = { size, settings: room.settings, mode: room.gameMode, players, rocks: [], candies: [], nextCandyId: 1, cinematic: null, nextRockAt: Date.now() + room.settings.rockInterval * 1000, lastTick: Date.now(), accumulator: 0, phase: "countdown", countdownStartedAt: Date.now() };
  room.game = game; room.phase = "running";
  for (let i = 0; i < 2 * room.capacity - 1; i += 1) addCandy(game, Math.random() < .5 ? "red" : "blue");
  announce(room, "游戏即将开始！");
  for (const peer of room.clients) send(peer, { type: "game-started", playerId: peer.id, settings: room.settings, mode: game.mode, countdown: 3, color: players.find((player) => player.id === peer.id)?.color });
  broadcastLobby(room);
  broadcastSnapshot(room);
}

function blocked(game, x, y) {
  return x < 0 || y < 0 || x >= game.size || y >= game.size || game.rocks.some((rock) => rock.x === x && rock.y === y);
}

function candyValue(game, position) {
  const diagonal = [[-1, -1], [1, -1], [-1, 1], [1, 1]], sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const f = diagonal.filter(([dx, dy]) => blocked(game, position.x + dx, position.y + dy)).length;
  const canEnter = sides.map(([dx, dy]) => !blocked(game, position.x + dx, position.y + dy));
  const count = canEnter.filter(Boolean).length;
  const opposite = canEnter[0] && canEnter[2] || canEnter[1] && canEnter[3];
  const g = count === 4 ? 2 : count === 3 ? 3 : count === 2 && opposite ? 4 : 5;
  return f + g;
}

function killPlayer(room, player) {
  if (!player.alive) return;
  player.alive = false; player.boost = false;
  for (const part of player.snake) if (Math.random() < .5 && !room.game.candies.some((candy) => candy.x === part.x && candy.y === part.y)) room.game.candies.push({ ...part, color: "yellow", id: room.game.nextCandyId++ });
  announce(room, `${player.nickname}玩家已被击败`);
}

function collectAt(game, player, head, candyIndex) {
  const candy = game.candies[candyIndex];
  if (player.bot && player.targetCandy === candy.id) player.targetCandy = null;
  const score = (candy.color === "red" ? 1 : .5) * candyValue(game, candy) * (game.rocks.length + 2 * (player.snake.length - 1)) * (player.speed + (player.boost ? 3 : 0)) ** 2;
  player.score += score;
  const tail = player.snake[player.snake.length - 1];
  player.snake.push({ ...tail });
  player.speed = Math.min(30, player.speed + game.settings.acceleration);
  game.candies.splice(candyIndex, 1);
  if (candy.color === "red" || candy.color === "blue") addCandy(game, Math.random() < .5 ? "red" : "blue");
}

function rotate(direction, turn) {
  return turn === "left" ? { x: direction.y, y: -direction.x } : { x: -direction.y, y: direction.x };
}

function botTurn(room, player) {
  const game = room.game;
  let target = game.candies.find((candy) => candy.id === player.targetCandy);
  if (!target) {
    target = game.candies.length ? game.candies[Math.floor(Math.random() * game.candies.length)] : null;
    player.targetCandy = target?.id ?? null;
  }

  if (game.mode === "fun" && !game.cinematic) {
    for (const key of Math.random() < .5 ? ["E", "Q"] : ["Q", "E"]) {
      if (player.cooldowns[key] === 0 && (key !== "Q" || player.qUntil === 0) && Math.random() < player.t) {
        castPlayerSkill(room, player, key);
        return;
      }
    }
  }

  const options = [rotate(player.direction, "left"), player.direction, rotate(player.direction, "right")];
  const origin = player.snake[0];
  const distance = (point) => target ? Math.abs(point.x - target.x) + Math.abs(point.y - target.y) : 0;
  const classes = { A: [], B: [], C: [] };
  for (const direction of options) {
    const next = { x: origin.x + direction.x, y: origin.y + direction.y };
    const hitsRock = game.rocks.some((rock) => rock.x === next.x && rock.y === next.y);
    const dies = next.x < 0 || next.y < 0 || next.x >= game.size || next.y >= game.size || (hitsRock && player.qUntil <= 0) ||
      player.snake.slice(0, -1).some((part) => part.x === next.x && part.y === next.y) ||
      game.players.some((other) => other !== player && other.alive && other.snake.some((part) => part.x === next.x && part.y === next.y));
    if (dies) { classes.A.push(direction); continue; }
    if (target && distance(next) > distance(origin)) classes.B.push(direction);
    else classes.C.push(direction);
  }

  const weights = [];
  const addWeight = (directions, weight) => directions.forEach((direction) => weights.push({ direction, weight }));
  addWeight(classes.A, player.t / 2);
  if (classes.C.length) {
    addWeight(classes.B, player.t);
    addWeight(classes.C, Math.max(0, 1 - classes.A.length * player.t / 2 - classes.B.length * player.t) / classes.C.length);
  } else if (classes.B.length) {
    addWeight(classes.B, Math.max(0, 1 - classes.A.length * player.t / 2) / classes.B.length);
  } else {
    addWeight(classes.A, classes.A.length ? (1 - classes.A.length * player.t / 2) / classes.A.length : 1);
  }
  let roll = Math.random();
  for (const option of weights) {
    roll -= option.weight;
    if (roll <= 0) { player.nextDirection = option.direction; return; }
  }
  player.nextDirection = weights.at(-1)?.direction || player.direction;
}

function gameStep(room, elapsed) {
  const game = room.game;
  const living = game.players.filter((player) => player.alive);
  const plans = new Map();
  for (const player of living) {
    player.cooldowns.E = Math.max(0, player.cooldowns.E - elapsed);
    player.cooldowns.Q = Math.max(0, player.cooldowns.Q - elapsed);
    player.qUntil = Math.max(0, player.qUntil - elapsed);
    player.moveAccumulator += elapsed;
    const step = 1000 / (player.speed + (player.boost ? 3 : 0));
    if (player.moveAccumulator < step) continue;
    player.moveAccumulator -= step;
    if (player.bot) {
      botTurn(room, player);
      if (game.cinematic) return;
    }
    const direction = player.nextDirection;
    const head = { x: player.snake[0].x + direction.x, y: player.snake[0].y + direction.y };
    plans.set(player.id, { player, head, direction });
  }
  const dead = new Set();
  for (const [id, plan] of plans) {
    const { player, head } = plan;
    if (blocked(game, head.x, head.y) && !(player.qUntil > 0 && game.rocks.some((rock) => rock.x === head.x && rock.y === head.y))) dead.add(id);
    if (player.snake.slice(0, -1).some((part) => part.x === head.x && part.y === head.y)) dead.add(id);
    for (const other of living) if (other !== player && other.snake.some((part) => part.x === head.x && part.y === head.y)) dead.add(id);
    for (const otherPlan of plans.values()) if (otherPlan.player !== player && otherPlan.head.x === head.x && otherPlan.head.y === head.y) { dead.add(id); dead.add(otherPlan.player.id); }
  }
  for (const id of dead) { const player = game.players.find((item) => item.id === id); if (player) killPlayer(room, player); }
  for (const [id, plan] of plans) {
    if (dead.has(id) || !plan.player.alive) continue;
    const { player, head, direction } = plan;
    player.direction = direction; player.snake.unshift(head);
    const candyIndex = game.candies.findIndex((item) => item.x === head.x && item.y === head.y);
    const rockIndex = game.rocks.findIndex((item) => item.x === head.x && item.y === head.y);
    if (candyIndex >= 0) collectAt(game, player, head, candyIndex);
    else if (rockIndex >= 0 && player.qUntil > 0) {
      const rock = game.rocks[rockIndex];
      const edge = rock.x === 0 || rock.y === 0 || rock.x === game.size - 1 || rock.y === game.size - 1;
      const corner = (rock.x === 0 || rock.x === game.size - 1) && (rock.y === 0 || rock.y === game.size - 1);
      player.score += (corner ? 9 : edge ? 6 : 3) * (game.rocks.length + 2 * (player.snake.length - 1)) * (player.speed + (player.boost ? 3 : 0)) ** 2;
      const tail = player.snake[player.snake.length - 1]; player.snake.push({ ...tail });
      game.rocks.splice(rockIndex, 1);
      const replacement = newRock(game); if (replacement) game.rocks.push(replacement);
    } else player.snake.pop();
  }
  const now = Date.now();
  if (now >= game.nextRockAt) {
    if (game.rocks.length < 20) { const rock = newRock(game); if (rock) game.rocks.push(rock); }
    game.nextRockAt = now + game.settings.rockInterval * 1000;
  }
  if (!game.players.some((player) => player.alive)) finishGame(room);
}

function castPlayerSkill(room, player, key) {
  const game = room.game;
  if (!player || !player.alive || game.mode !== "fun" || game.cinematic || !["E", "Q"].includes(key) || player.cooldowns[key] > 0 || (key === "Q" && player.qUntil > 0)) return;
  if (key === "E" && !game.candies.length) return;
  player.cooldowns[key] = key === "E" ? 20_000 : 30_000;
  game.cinematic = { playerId: player.id, key, startedAt: Date.now(), duration: key === "E" ? 3000 : 1200,
    target: key === "E" ? { ...game.candies[Math.floor(Math.random() * game.candies.length)] } : null };
  broadcastSnapshot(room);
}

function castSkill(room, peer, key) {
  const player = room.game?.players.find((item) => item.id === peer.id);
  if (player) castPlayerSkill(room, player, key);
}

function finishSkill(room) {
  const game = room.game, scene = game.cinematic;
  if (!scene) return;
  const player = game.players.find((item) => item.id === scene.playerId);
  if (player?.alive && scene.key === "E" && scene.target) {
    const index = game.candies.findIndex((item) => item.x === scene.target.x && item.y === scene.target.y && item.color === scene.target.color);
    if (index >= 0) collectAt(game, player, player.snake[0], index);
  }
  if (player?.alive && scene.key === "Q") player.qUntil = Q_ACTIVE_MS;
  game.cinematic = null;
  if (!game.players.some((item) => item.alive)) finishGame(room);
}

const Q_ACTIVE_MS = 6000;

function finishGame(room) {
  const game = room.game;
  if (game.phase === "over") return;
  game.phase = "over"; room.phase = "over";
  const ranking = [...game.players].sort((a, b) => b.score - a.score).map((player) => ({ id: player.id, nickname: player.nickname, score: player.score, color: player.color }));
  for (const peer of room.clients) send(peer, { type: "game-over", ranking, playerId: peer.id });
}

function snapshot(room) {
  const game = room.game;
  if (!game) return null;
  return {
    type: "snapshot", phase: game.phase, size: game.size, mode: game.mode, rocks: game.rocks, candies: game.candies, feed: room.feed,
    cinematic: game.cinematic,
    players: game.players.map((player) => ({ id: player.id, nickname: player.nickname, color: player.color, bot: player.bot, alive: player.alive, score: player.score,
      snake: player.snake, direction: player.direction, qRemaining: player.qUntil,
      cooldowns: player.cooldowns })),
  };
}

function broadcastSnapshot(room) {
  const state = snapshot(room);
  if (!state) return;
  for (const peer of room.clients) send(peer, { ...state, playerId: peer.id });
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    const game = room.game;
    if (!game) continue;
    if (game.phase === "countdown") {
      const left = 4000 - (now - game.countdownStartedAt);
      for (const peer of room.clients) send(peer, { type: "countdown", value: left > 3000 ? 3 : left > 2000 ? 2 : left > 1000 ? 1 : "GO" });
      if (left <= 0) {
        game.phase = "running"; game.lastTick = now;
        for (let i = 0; i < game.settings.initialRocks; i += 1) { const rock = newRock(game); if (!rock) break; game.rocks.push(rock); }
        announce(room, "游戏开始！");
      }
      broadcastSnapshot(room);
      continue;
    }
    if (game.phase !== "running") continue;
    const elapsed = Math.min(100, Math.max(0, now - game.lastTick));
    game.lastTick = now;
    if (game.cinematic) {
      if (now - game.cinematic.startedAt >= game.cinematic.duration) finishSkill(room);
    } else gameStep(room, elapsed);
    broadcastSnapshot(room);
  }
}, 50);

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const file = path.resolve(ROOT, `.${pathname}`);
  if (!file.startsWith(`${ROOT}${path.sep}`) && file !== path.join(ROOT, "index.html")) { response.writeHead(403); return response.end("Forbidden"); }
  fs.readFile(file, (error, body) => {
    if (error) { response.writeHead(404); return response.end("Not found"); }
    response.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    response.end(body);
  });
});

server.on("upgrade", (request, socket) => {
  if (request.url !== "/ws" || !request.headers["sec-websocket-key"]) { socket.destroy(); return; }
  const accept = crypto.createHash("sha1").update(request.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const peer = { socket, buffer: Buffer.alloc(0), room: null, nickname: "", id: "", color: "" };
  sockets.add(peer);
  socket.on("data", (chunk) => parseFrames(peer, chunk));
  socket.on("close", () => removePeer(peer));
  socket.on("error", () => removePeer(peer));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`吃豆人大作战联机服务已启动：http://localhost:${PORT}`);
  const addresses = Object.values(os.networkInterfaces()).flat().filter((item) => item && item.family === "IPv4" && !item.internal).map((item) => item.address);
  for (const address of addresses) console.log(`局域网玩家访问：http://${address}:${PORT}`);
  console.log("按 Ctrl+C 停止服务。请允许 Windows 防火墙通过专用网络连接。\n");
});

