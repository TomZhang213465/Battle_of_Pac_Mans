/** Manage the current board, score, and special-skill timers. */

const MAX_ROCKS = 20;
const ROCK_KINDS = ["stone", "tree", "thorn"];

function createGameState(size) {
  return {
    columns: size, rows: size, snake: [], direction: { x: 1, y: 0 }, nextDirection: { x: 1, y: 0 },
    candy: null, rocks: [], score: 0, speed: 0, boostHeld: false,
    settings: null, mode: "classic", phase: "home", nextRockAt: 0,
    cooldowns: { E: 0, Q: 0 }, qActiveUntil: 0, cinematic: null,
  };
}

function newRock(state) {
  const head = state.snake[0];
  const candidates = [];
  for (let y = 0; y < state.rows; y += 1) {
    for (let x = 0; x < state.columns; x += 1) {
      const used = state.snake.some((part) => part.x === x && part.y === y) || state.rocks.some((rock) => rock.x === x && rock.y === y) || (state.candy && state.candy.x === x && state.candy.y === y);
      const nearHeadCross = (y === head.y && Math.abs(x - head.x) < 3) ||
        (x === head.x && Math.abs(y - head.y) < 3);
      if (!used && !nearHeadCross) candidates.push({ x, y });
    }
  }
  if (!candidates.length) return null;
  return { ...candidates[Math.floor(Math.random() * candidates.length)], kind: ROCK_KINDS[Math.floor(Math.random() * ROCK_KINDS.length)] };
}

function resetGame(state, now, settings, mode) {
  const center = Math.floor(settings.mapSize / 2);
  state.columns = settings.mapSize; state.rows = settings.mapSize;
  state.snake = [{ x: center, y: center }, { x: center - 1, y: center }, { x: center - 2, y: center }];
  state.direction = { x: 1, y: 0 }; state.nextDirection = { x: 1, y: 0 };
  state.rocks = []; state.candy = null; state.score = 0; state.speed = settings.initialSpeed;
  state.boostHeld = false; state.settings = { ...settings }; state.mode = mode; state.phase = "running";
  state.cooldowns = { E: 0, Q: 0 }; state.qActiveUntil = 0; state.cinematic = null;
  for (let index = 0; index < settings.initialRocks; index += 1) {
    const rock = newRock(state);
    if (!rock) break;
    state.rocks.push(rock);
  }
  state.candy = findCandyCell(state);
  if (!state.candy) state.phase = "over";
  state.nextRockAt = now + settings.rockInterval * 1000;
}

/** Add candy points and one body segment. The speed is sampled at pickup. */
function collectCandy(state, candy, speed) {
  const tail = state.snake[state.snake.length - 1];
  state.snake.push({ ...tail });
  state.score += calculateCandyScore(state, candy, speed);
  state.speed = Math.min(30, state.speed + state.settings.acceleration);
  state.candy = findCandyCell(state, candy);
  if (!state.candy) state.phase = "over";
}

/** Move one tile; Q mode allows the head to pass through and score on rocks. */
function advanceSnake(state, now) {
  state.direction = state.nextDirection;
  const head = { x: state.snake[0].x + state.direction.x, y: state.snake[0].y + state.direction.y };
  const candyPickup = head.x === state.candy.x && head.y === state.candy.y;
  const rockIndex = state.rocks.findIndex((rock) => rock.x === head.x && rock.y === head.y);
  const qIsActive = state.mode === "fun" && now < state.qActiveUntil;
  const body = candyPickup ? state.snake : state.snake.slice(0, -1);
  const hitWall = head.x < 0 || head.y < 0 || head.x >= state.columns || head.y >= state.rows;
  const hitSelf = body.some((part) => part.x === head.x && part.y === head.y);
  if (hitWall || hitSelf || (rockIndex >= 0 && !qIsActive)) return false;

  state.snake.unshift(head);
  if (candyPickup) {
    const speedAtPickup = state.speed + (state.boostHeld ? 3 : 0);
    collectCandy(state, state.candy, speedAtPickup);
  } else if (rockIndex >= 0) {
    // Grow by one and score while this obstacle is still included in the count.
    const rock = state.rocks[rockIndex];
    const speedAtPickup = state.speed + (state.boostHeld ? 3 : 0);
    state.score += calculateRockScore(state, rock, speedAtPickup);
    state.rocks.splice(rockIndex, 1);
    const replacement = newRock(state);
    if (replacement) state.rocks.push(replacement);
  } else {
    state.snake.pop();
  }
  return true;
}

function addScheduledRock(state, now) {
  if (now < state.nextRockAt) return;
  if (state.rocks.length < MAX_ROCKS) {
    const rock = newRock(state);
    if (rock) state.rocks.push(rock);
  }
  state.nextRockAt = now + state.settings.rockInterval * 1000;
}




