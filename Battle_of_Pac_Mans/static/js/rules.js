/** Candy placement and position scores based on nearby rocks and map edges. */
function isForbiddenCell(state, x, y) {
  return x < 0 || y < 0 || x >= state.columns || y >= state.rows ||
    state.rocks.some((rock) => rock.x === x && rock.y === y);
}

/** Candy spots need at least two open orthogonal neighbor cells. */
function isCandyCellAllowed(state, x, y) {
  if (isForbiddenCell(state, x, y) || state.snake.some((part) => part.x === x && part.y === y)) return false;
  const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  return sides.filter(([dx, dy]) => isForbiddenCell(state, x + dx, y + dy)).length < 3;
}

/** Prefer a legal candy spot, then fall back to any unoccupied random cell. */
function findCandyCell(state, excluded = null) {
  const legal = [];
  const fallback = [];
  for (let y = 0; y < state.rows; y += 1) {
    for (let x = 0; x < state.columns; x += 1) {
      if (excluded && x === excluded.x && y === excluded.y) continue;
      const occupied = state.snake.some((part) => part.x === x && part.y === y) ||
        state.rocks.some((rock) => rock.x === x && rock.y === y);
      if (occupied) continue;
      const cell = { x, y };
      fallback.push(cell);
      if (isCandyCellAllowed(state, x, y)) legal.push(cell);
    }
  }
  const choices = legal.length ? legal : fallback;
  return choices.length ? choices[Math.floor(Math.random() * choices.length)] : null;
}
/** Return f and g for a candy or rock location, using rocks and edges as blocked. */
function getCandyPositionValue(state, position) {
  const diagonal = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const f = diagonal.filter(([dx, dy]) => isForbiddenCell(state, position.x + dx, position.y + dy)).length;
  const canEnter = sides.map(([dx, dy]) => !isForbiddenCell(state, position.x + dx, position.y + dy));
  const count = canEnter.filter(Boolean).length;
  const oppositePair = (canEnter[0] && canEnter[2]) || (canEnter[1] && canEnter[3]);
  const g = count === 4 ? 2 : count === 3 ? 3 : count === 2 && oppositePair ? 4 : 5;
  return { f, g };
}

/** Score at the current speed, current rock count, and current snake length. */
function calculateCandyScore(state, position, speed) {
  const { f, g } = getCandyPositionValue(state, position);
  return (f + g) * (state.rocks.length + 2 * state.snake.length) * speed ** 2;
}


/** Score Q-mode obstacle pickups using corner, edge, and interior weights. */
function calculateRockScore(state, position, speed) {
  const lastColumn = state.columns - 1;
  const lastRow = state.rows - 1;
  const onHorizontalEdge = position.y === 0 || position.y === lastRow;
  const onVerticalEdge = position.x === 0 || position.x === lastColumn;
  const atCorner = onHorizontalEdge && onVerticalEdge;
  const onEdge = onHorizontalEdge || onVerticalEdge;
  const h = atCorner ? 9 : onEdge ? 6 : 3;
  return h * (state.rocks.length + 2 * state.snake.length) * speed ** 2;
}




