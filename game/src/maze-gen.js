// SPDX-License-Identifier: MIT
// maze-gen.js — seeded maze generation for TIDEWALL.
//
// A chamber is a grid of cells; each cell knows which of its four walls stand.
// Generation is a randomised depth-first carve (perfect maze: exactly one
// route between any two cells), then a few extra walls are knocked through to
// make loops, so a wrong turn can be recovered from instead of only retraced.
// Everything is driven by a seeded RNG, so a level seed always builds the
// same chamber — screenshots and replays are reproducible.

export const DIRS = [
  { name: 'N', dx: 0, dy: -1, opposite: 2 },
  { name: 'E', dx: 1, dy: 0, opposite: 3 },
  { name: 'S', dx: 0, dy: 1, opposite: 0 },
  { name: 'W', dx: -1, dy: 0, opposite: 1 },
];

/** Deterministic RNG (mulberry32): same seed, same stream, every run. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Small stable hash of a cell coordinate, for per-tile art variation. */
export function cellHash(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

/**
 * Carve a maze of cols x rows cells. `loops` extra walls are removed after
 * the perfect-maze carve so the chamber has shortcuts and escape routes.
 * Returns { cols, rows, walls } where walls[i] is [N, E, S, W] booleans.
 */
export function generateMaze(cols, rows, seed, loops) {
  const rng = makeRng(seed);
  const walls = Array.from({ length: cols * rows }, () => [true, true, true, true]);
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: 0, y: rows - 1 }];
  visited[(rows - 1) * cols] = 1;

  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const options = [];
    for (let d = 0; d < 4; d++) {
      const nx = cell.x + DIRS[d].dx;
      const ny = cell.y + DIRS[d].dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!visited[ny * cols + nx]) options.push(d);
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(rng() * options.length)];
    const nx = cell.x + DIRS[dir].dx;
    const ny = cell.y + DIRS[dir].dy;
    walls[cell.y * cols + cell.x][dir] = false;
    walls[ny * cols + nx][DIRS[dir].opposite] = false;
    visited[ny * cols + nx] = 1;
    stack.push({ x: nx, y: ny });
  }

  // Knock through a few interior walls to create loops.
  let knocked = 0;
  let guard = loops * 40 + 40;
  while (knocked < loops && guard-- > 0) {
    const x = Math.floor(rng() * cols);
    const y = Math.floor(rng() * rows);
    const dir = Math.floor(rng() * 4);
    const nx = x + DIRS[dir].dx;
    const ny = y + DIRS[dir].dy;
    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
    if (!walls[y * cols + x][dir]) continue;
    walls[y * cols + x][dir] = false;
    walls[ny * cols + nx][DIRS[dir].opposite] = false;
    knocked++;
  }

  return { cols, rows, walls };
}

/**
 * Breadth-first distances from (sx, sy) through open edges. `blockedEdges`
 * is a Set of "x,y,dir" keys treated as walls (locked gates), so placement
 * and pathfinding can ask "reachable without opening this gate?".
 * Unreached cells keep distance -1.
 */
export function bfsDistances(maze, sx, sy, blockedEdges = null) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: sx, y: sy }];
  dist[sy * maze.cols + sx] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    const here = dist[y * maze.cols + x];
    for (let d = 0; d < 4; d++) {
      if (maze.walls[y * maze.cols + x][d]) continue;
      if (blockedEdges && blockedEdges.has(edgeKey(x, y, d))) continue;
      const nx = x + DIRS[d].dx;
      const ny = y + DIRS[d].dy;
      if (!inBounds(maze, nx, ny)) continue;
      if (dist[ny * maze.cols + nx] !== -1) continue;
      dist[ny * maze.cols + nx] = here + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

/** Canonical key for the edge leaving cell (x, y) in direction d. */
export function edgeKey(x, y, d) {
  // Normalise so both sides of one edge produce the same key: express every
  // edge as the E or S edge of its north-west cell.
  if (d === 1) return `${x},${y},E`;
  if (d === 2) return `${x},${y},S`;
  if (d === 3) return `${x - 1},${y},E`;
  return `${x},${y - 1},S`;
}

/**
 * Shortest path from (sx, sy) to (tx, ty) as a list of cells, honouring
 * blockedEdges. Returns null when the target cannot be reached.
 */
export function findPath(maze, sx, sy, tx, ty, blockedEdges = null) {
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [{ x: sx, y: sy }];
  prev[sy * maze.cols + sx] = -1;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    if (x === tx && y === ty) break;
    for (let d = 0; d < 4; d++) {
      if (maze.walls[y * maze.cols + x][d]) continue;
      if (blockedEdges && blockedEdges.has(edgeKey(x, y, d))) continue;
      const nx = x + DIRS[d].dx;
      const ny = y + DIRS[d].dy;
      if (!inBounds(maze, nx, ny)) continue;
      if (prev[ny * maze.cols + nx] !== -2) continue;
      prev[ny * maze.cols + nx] = y * maze.cols + x;
      queue.push({ x: nx, y: ny });
    }
  }
  const target = ty * maze.cols + tx;
  if (prev[target] === -2) return null;
  const path = [];
  for (let at = target; at !== -1; at = prev[at]) {
    path.push({ x: at % maze.cols, y: Math.floor(at / maze.cols) });
  }
  return path.reverse();
}

/** Cells with exactly one open edge — the dead ends where loot hides. */
export function deadEnds(maze) {
  const ends = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const open = maze.walls[y * maze.cols + x].filter((w) => !w).length;
      if (open === 1) ends.push({ x, y });
    }
  }
  return ends;
}

/**
 * Knock through `loops` extra interior walls, but only where
 * `sameRegion(x, y, nx, ny)` approves — TIDEWALL uses this to add shortcut
 * loops inside each gate-separated region without ever opening a way
 * around a locked gate. Returns how many walls were knocked through.
 */
export function knockLoopWalls(maze, seed, loops, sameRegion) {
  const rng = makeRng(seed);
  let knocked = 0;
  let guard = loops * 60 + 60;
  while (knocked < loops && guard-- > 0) {
    const x = Math.floor(rng() * maze.cols);
    const y = Math.floor(rng() * maze.rows);
    const dir = Math.floor(rng() * 4);
    const nx = x + DIRS[dir].dx;
    const ny = y + DIRS[dir].dy;
    if (!inBounds(maze, nx, ny)) continue;
    if (!maze.walls[y * maze.cols + x][dir]) continue;
    if (!sameRegion(x, y, nx, ny)) continue;
    maze.walls[y * maze.cols + x][dir] = false;
    maze.walls[ny * maze.cols + nx][DIRS[dir].opposite] = false;
    knocked++;
  }
  return knocked;
}

/**
 * Label each cell with its region when `blockedEdges` are treated as walls:
 * cells sharing a label can reach each other without crossing a blocked
 * edge. Used to keep loops and whirlpools on the correct side of gates.
 */
export function regionLabels(maze, blockedEdges) {
  const labels = new Int32Array(maze.cols * maze.rows).fill(-1);
  let nextLabel = 0;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (labels[y * maze.cols + x] !== -1) continue;
      const queue = [{ x, y }];
      labels[y * maze.cols + x] = nextLabel;
      for (let head = 0; head < queue.length; head++) {
        const cell = queue[head];
        for (let d = 0; d < 4; d++) {
          if (maze.walls[cell.y * maze.cols + cell.x][d]) continue;
          if (blockedEdges && blockedEdges.has(edgeKey(cell.x, cell.y, d))) continue;
          const nx = cell.x + DIRS[d].dx;
          const ny = cell.y + DIRS[d].dy;
          if (!inBounds(maze, nx, ny)) continue;
          if (labels[ny * maze.cols + nx] !== -1) continue;
          labels[ny * maze.cols + nx] = nextLabel;
          queue.push({ x: nx, y: ny });
        }
      }
      nextLabel++;
    }
  }
  return labels;
}
