// SPDX-License-Identifier: MIT
// world.js — TIDEWALL's chambers and rules.
//
// Five sinking chambers of a flooded temple. Each is bigger, deeper and
// floods faster than the last, with more locked gates, silt traps and
// current-whirlpools. The flood front creeps cell by cell from the entrance
// along the corridors; wading in it burns air three times as fast, and air
// is health — when the tank is empty the run ends. Brass keys open the gates
// that bar the only route onward, bubble vents refill the tank, and paired
// whirlpool currents fling the diver across the chamber.
//
// Placement is solvability-checked with breadth-first search: a key always
// sits in a dead end reachable before its gate, never behind it.

import {
  DIRS, bfsDistances, deadEnds, edgeKey, findPath, generateMaze,
  knockLoopWalls, makeRng, regionLabels,
} from './maze-gen.js';

export const LEVELS = [
  {
    name: 'The Drowned Steps', cols: 17, rows: 13, loops: 7, gates: 1, vents: 2,
    currents: 1, traps: 0, floodRate: 0.5, airDrain: 0.5, depth: 12,
    palette: { wall: '#1d5f6b', wallTop: '#2e8b96', floorA: '#0d3542', floorB: '#0a2c38', accent: '#37d5c4' },
  },
  {
    name: 'Hall of Currents', cols: 21, rows: 15, loops: 9, gates: 1, vents: 2,
    currents: 1, traps: 2, floodRate: 0.65, airDrain: 0.6, depth: 24,
    palette: { wall: '#1b5570', wallTop: '#2b7fa3', floorA: '#0c3045', floorB: '#092736', accent: '#3fc1e8' },
  },
  {
    name: 'The Silt Galleries', cols: 25, rows: 17, loops: 11, gates: 2, vents: 3,
    currents: 1, traps: 4, floodRate: 0.8, airDrain: 0.72, depth: 38,
    palette: { wall: '#24506b', wallTop: '#35779b', floorA: '#0d2a3d', floorB: '#0a2231', accent: '#54b8d8' },
  },
  {
    name: 'Vault of the Tide King', cols: 29, rows: 19, loops: 13, gates: 2, vents: 3,
    currents: 2, traps: 6, floodRate: 0.95, airDrain: 0.85, depth: 55,
    palette: { wall: '#2c4470', wallTop: '#40679e', floorA: '#0e2438', floorB: '#0b1c2c', accent: '#6fa8e8' },
  },
  {
    name: 'The Sunken Heart', cols: 33, rows: 21, loops: 15, gates: 2, vents: 4,
    currents: 2, traps: 8, floodRate: 1.1, airDrain: 1.0, depth: 74,
    palette: { wall: '#383a6e', wallTop: '#52549c', floorA: '#121e38', floorB: '#0e182c', accent: '#9a8fe8' },
  },
];

export const PLAYER_RADIUS = 0.3;
export const PLAYER_SPEED = 4.4; // cells per second on dry stone

function pickCell(candidates, used, scoreOf) {
  let best = null;
  let bestScore = -Infinity;
  for (const cell of candidates) {
    const key = `${cell.x},${cell.y}`;
    if (used.has(key)) continue;
    const score = scoreOf(cell);
    if (score === null) continue;
    if (score > bestScore) {
      bestScore = score;
      best = cell;
    }
  }
  if (best) used.add(`${best.x},${best.y}`);
  return best;
}

/**
 * Build one chamber: maze, entrance, exit, gates with their keys, vents,
 * whirlpool pairs and silt traps, all placed under reachability rules.
 */
export function buildChamber(levelIndex, seed) {
  const level = LEVELS[levelIndex];
  const rng = makeRng(seed * 7919 + levelIndex * 104729 + 17);
  // Carve a perfect maze first (no loops yet): gates are placed on its one
  // true route, and only then are loop shortcuts knocked through — inside
  // each gate-separated region, never around a gate.
  const maze = generateMaze(level.cols, level.rows, seed + levelIndex * 131, 0);
  const start = { x: 0, y: level.rows - 1 };
  const exit = { x: level.cols - 1, y: 0 };
  const carvedSolution = findPath(maze, start.x, start.y, exit.x, exit.y);

  // Gates bar the solution route itself, so the key is never optional.
  const gateFractions = level.gates === 1 ? [0.58] : [0.36, 0.7];
  const gates = gateFractions.map((fraction, id) => {
    const at = Math.min(carvedSolution.length - 2, Math.max(2, Math.floor(carvedSolution.length * fraction)));
    const from = carvedSolution[at];
    const to = carvedSolution[at + 1];
    const dir = DIRS.findIndex((d) => from.x + d.dx === to.x && from.y + d.dy === to.y);
    return { id, x: from.x, y: from.y, dir, open: false, pathIndex: at };
  });
  const gateEdges = new Set(gates.map((g) => edgeKey(g.x, g.y, g.dir)));

  const regions = regionLabels(maze, gateEdges);
  knockLoopWalls(maze, seed * 31 + levelIndex * 7 + 5, level.loops,
    (x, y, nx, ny) => regions[y * level.cols + x] === regions[ny * level.cols + nx]);

  const distFromStart = bfsDistances(maze, start.x, start.y);
  const solution = findPath(maze, start.x, start.y, exit.x, exit.y);
  const exitDist = distFromStart[exit.y * level.cols + exit.x];
  const onSolution = new Set(solution.map((c) => `${c.x},${c.y}`));
  const used = new Set([`${start.x},${start.y}`, `${exit.x},${exit.y}`]);
  const ends = deadEnds(maze);
  // Refresh each gate's index along the (possibly shortened) solution.
  for (const gate of gates) {
    const key = edgeKey(gate.x, gate.y, gate.dir);
    for (let i = 0; i + 1 < solution.length; i++) {
      const a = solution[i];
      const b = solution[i + 1];
      const dir = DIRS.findIndex((d) => a.x + d.dx === b.x && a.y + d.dy === b.y);
      if (edgeKey(a.x, a.y, dir) === key) gate.pathIndex = i;
    }
  }

  // Key i must be reachable with gates i..end still locked (earlier gates
  // may be opened with earlier keys), and hides in a dead end off the route.
  const keys = gates.map((gate, id) => {
    const stillLocked = new Set(gates.slice(id).map((g) => edgeKey(g.x, g.y, g.dir)));
    const reachable = bfsDistances(maze, start.x, start.y, stillLocked);
    const cell = pickCell(ends, used, (c) => {
      const d = reachable[c.y * level.cols + c.x];
      if (d < 4) return null;
      return d + rng() * 6 - (onSolution.has(`${c.x},${c.y}`) ? 40 : 0);
    }) || pickCell(solution.slice(2, gate.pathIndex), used, (c) => rng());
    return { id, x: cell.x, y: cell.y, taken: false };
  });

  // Bubble vents sit near the route at spread-out depths, so topping up air
  // is a small detour, not a treasure hunt.
  const vents = [];
  for (let i = 0; i < level.vents; i++) {
    const want = exitDist * (0.28 + (0.55 * (i + 0.5)) / level.vents);
    const pool = [];
    for (let y = 0; y < level.rows; y++) {
      for (let x = 0; x < level.cols; x++) pool.push({ x, y });
    }
    const cell = pickCell(pool, used, (c) => {
      const d = distFromStart[c.y * level.cols + c.x];
      if (d < 3) return null;
      return -Math.abs(d - want) + rng() * 8;
    });
    if (cell) vents.push({ x: cell.x, y: cell.y });
  }

  // Whirlpool pairs live beyond the last gate: a shortcut for the bold that
  // never lets anyone skip a key. "Beyond" means unreachable while only the
  // last gate is locked (earlier gates may already stand open).
  const lastGate = gates[gates.length - 1];
  const beyondGate = lastGate
    ? bfsDistances(maze, start.x, start.y, new Set([edgeKey(lastGate.x, lastGate.y, lastGate.dir)]))
    : distFromStart;
  const currents = [];
  for (let i = 0; i < level.currents; i++) {
    const pool = [];
    for (let y = 0; y < level.rows; y++) {
      for (let x = 0; x < level.cols; x++) {
        if (beyondGate[y * level.cols + x] === -1) pool.push({ x, y });
      }
    }
    const nearWant = exitDist * (0.62 + i * 0.08);
    const farWant = exitDist * (0.9 - i * 0.05);
    const a = pickCell(pool, used, (c) => -Math.abs(distFromStart[c.y * level.cols + c.x] - nearWant) + rng() * 6);
    const b = pickCell(pool, used, (c) => -Math.abs(distFromStart[c.y * level.cols + c.x] - farWant) + rng() * 6);
    if (a && b) currents.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, cooldown: 0 });
  }

  // Silt traps wait in dead ends: the classic wrong turn, priced in air.
  const traps = [];
  for (let i = 0; i < level.traps; i++) {
    const cell = pickCell(ends, used, (c) => {
      const d = distFromStart[c.y * level.cols + c.x];
      if (d < exitDist * 0.25) return null;
      return rng() * 10;
    });
    if (cell) traps.push({ x: cell.x, y: cell.y, sprung: false });
  }

  return {
    levelIndex, level, seed, maze, start, exit, gates, keys, vents,
    currents, traps, solution, distFromStart, exitDist,
  };
}

/** Fresh run state for a chamber: diver at the entrance, tank full. */
export function newRun(chamber) {
  const state = {
    chamber,
    player: {
      x: chamber.start.x + 0.5, y: chamber.start.y + 0.5,
      vx: 0, vy: 0, facing: 1, moving: false, wading: false, stepPhase: 0,
    },
    air: 100,
    time: 0,
    steps: 0,
    lastCell: { ...chamber.start },
    keysHeld: 0,
    floodLevel: -3, // BFS distance the flood front has reached; rises over time
    explored: new Uint8Array(chamber.maze.cols * chamber.maze.rows),
    exploredCount: 0,
    status: 'playing', // playing | won | drowned
    message: '',
    messageUntil: 0,
    shake: 0,
    venting: false,
  };
  revealAround(state, 2.6);
  return state;
}

/** Mark cells near the diver as charted on the minimap. */
export function revealAround(state, radius) {
  const { maze } = state.chamber;
  const cx = Math.floor(state.player.x);
  const cy = Math.floor(state.player.y);
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      if (Math.hypot(x + 0.5 - state.player.x, y + 0.5 - state.player.y) > radius) continue;
      const i = y * maze.cols + x;
      if (!state.explored[i]) {
        state.explored[i] = 1;
        state.exploredCount++;
      }
    }
  }
}

/** Water depth over a cell: 0 dry, ~1 ankle-deep at the front, 3+ swimming. */
export function waterDepthAt(state, x, y) {
  const { maze, distFromStart } = state.chamber;
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return 0;
  const d = distFromStart[y * maze.cols + x];
  if (d < 0) return 0;
  return Math.max(0, Math.min(3.5, state.floodLevel - d));
}

function wallSegmentsNear(state) {
  // Solid edges around the player's cell, as line segments in cell coords.
  // Locked gates are solid too; opened ones vanish.
  const { maze, gates } = state.chamber;
  const cx = Math.floor(state.player.x);
  const cy = Math.floor(state.player.y);
  const segments = [];
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      const walls = maze.walls[y * maze.cols + x];
      if (walls[0]) segments.push({ x1: x, y1: y, x2: x + 1, y2: y });
      if (walls[3]) segments.push({ x1: x, y1: y, x2: x, y2: y + 1 });
      if (y === maze.rows - 1 && walls[2]) segments.push({ x1: x, y1: y + 1, x2: x + 1, y2: y + 1 });
      if (x === maze.cols - 1 && walls[1]) segments.push({ x1: x + 1, y1: y, x2: x + 1, y2: y + 1 });
    }
  }
  for (const gate of gates) {
    if (gate.open) continue;
    const d = DIRS[gate.dir];
    const ex = gate.x + 0.5 + d.dx * 0.5;
    const ey = gate.y + 0.5 + d.dy * 0.5;
    const px = d.dy * 0.5;
    const py = d.dx * 0.5;
    segments.push({ x1: ex - px, y1: ey - py, x2: ex + px, y2: ey + py, gate });
  }
  return segments;
}

function pushOutOfSegment(player, seg) {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const lengthSq = dx * dx + dy * dy || 1;
  let t = ((player.x - seg.x1) * dx + (player.y - seg.y1) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  const nearX = seg.x1 + dx * t;
  const nearY = seg.y1 + dy * t;
  const ox = player.x - nearX;
  const oy = player.y - nearY;
  const dist = Math.hypot(ox, oy);
  if (dist >= PLAYER_RADIUS) return dist;
  if (dist < 1e-6) {
    player.x = nearX + PLAYER_RADIUS;
    return dist;
  }
  player.x = nearX + (ox / dist) * PLAYER_RADIUS;
  player.y = nearY + (oy / dist) * PLAYER_RADIUS;
  return dist;
}

/**
 * Advance the run by dt seconds. `wish` is the desired move direction
 * (unit-ish vector, or {x:0,y:0}); events collects things that happened
 * ({type:'key'|'gate'|'vent'|'current'|'trap'|'win'|'drown'|'step', ...})
 * for sound, particles and messages.
 */
export function updateRun(state, dt, wish, events) {
  if (state.status !== 'playing') return;
  const { chamber } = state;
  const { level } = chamber;
  state.time += dt;
  state.floodLevel += level.floodRate * dt;
  state.shake = Math.max(0, state.shake - dt * 2.2);

  const cellX = Math.floor(state.player.x);
  const cellY = Math.floor(state.player.y);
  const depthHere = waterDepthAt(state, cellX, cellY);
  state.player.wading = depthHere > 0.4;

  // Movement: instant answer, wall sliding via circle-vs-segment push-out.
  // Deep water drags: swimming is slower than running on dry stone.
  const speed = PLAYER_SPEED * (depthHere > 1.6 ? 0.55 : depthHere > 0.4 ? 0.78 : 1);
  const wishLength = Math.hypot(wish.x, wish.y);
  state.player.moving = wishLength > 0.01;
  if (state.player.moving) {
    const scale = (speed * dt) / Math.max(1, wishLength);
    state.player.x += wish.x * scale;
    state.player.y += wish.y * scale;
    if (wish.x !== 0) state.player.facing = wish.x > 0 ? 1 : -1;
    state.player.stepPhase += dt * (state.player.wading ? 7 : 10);
  }
  for (let pass = 0; pass < 2; pass++) {
    for (const seg of wallSegmentsNear(state)) {
      const dist = pushOutOfSegment(state.player, seg);
      if (seg.gate && dist < PLAYER_RADIUS + 0.22 && state.keysHeld > 0 && !seg.gate.open) {
        seg.gate.open = true;
        state.keysHeld--;
        state.message = 'The brass key turns — gate open!';
        state.messageUntil = state.time + 2.6;
        events.push({ type: 'gate', x: state.player.x, y: state.player.y });
      } else if (seg.gate && dist < PLAYER_RADIUS + 0.05 && state.keysHeld === 0) {
        if (state.time > state.messageUntil) {
          state.message = 'Locked. Find the brass key.';
          state.messageUntil = state.time + 2.2;
          events.push({ type: 'locked', x: state.player.x, y: state.player.y });
        }
      }
    }
  }
  state.player.x = Math.max(PLAYER_RADIUS, Math.min(chamber.maze.cols - PLAYER_RADIUS, state.player.x));
  state.player.y = Math.max(PLAYER_RADIUS, Math.min(chamber.maze.rows - PLAYER_RADIUS, state.player.y));

  // Entering a new cell: count the step, chart the surroundings.
  const nowCell = { x: Math.floor(state.player.x), y: Math.floor(state.player.y) };
  if (nowCell.x !== state.lastCell.x || nowCell.y !== state.lastCell.y) {
    state.steps++;
    state.lastCell = nowCell;
    revealAround(state, 2.6);
    events.push({ type: 'step', wading: state.player.wading, x: state.player.x, y: state.player.y });
  }

  // Tools and hazards trigger on proximity to their cell centre.
  for (const key of chamber.keys) {
    if (key.taken) continue;
    if (Math.hypot(state.player.x - (key.x + 0.5), state.player.y - (key.y + 0.5)) < 0.55) {
      key.taken = true;
      state.keysHeld++;
      state.message = 'Brass key! It opens a locked gate.';
      state.messageUntil = state.time + 2.6;
      events.push({ type: 'key', x: key.x + 0.5, y: key.y + 0.5 });
    }
  }

  state.venting = false;
  for (const vent of chamber.vents) {
    if (Math.hypot(state.player.x - (vent.x + 0.5), state.player.y - (vent.y + 0.5)) < 0.6) {
      state.venting = true;
      state.air = Math.min(100, state.air + 30 * dt);
      events.push({ type: 'vent', x: vent.x + 0.5, y: vent.y + 0.5 });
    }
  }

  for (const current of chamber.currents) {
    current.cooldown = Math.max(0, current.cooldown - dt);
    if (current.cooldown > 0) continue;
    const ends = [
      { x: current.ax, y: current.ay, tx: current.bx, ty: current.by },
      { x: current.bx, y: current.by, tx: current.ax, ty: current.ay },
    ];
    for (const end of ends) {
      if (Math.hypot(state.player.x - (end.x + 0.5), state.player.y - (end.y + 0.5)) < 0.34) {
        events.push({ type: 'current', x: state.player.x, y: state.player.y });
        state.player.x = end.tx + 0.5;
        state.player.y = end.ty + 0.5;
        state.lastCell = { x: end.tx, y: end.ty };
        current.cooldown = 2.6;
        state.message = 'The current flings you across the chamber!';
        state.messageUntil = state.time + 2.6;
        revealAround(state, 2.6);
        events.push({ type: 'current', x: state.player.x, y: state.player.y });
        break;
      }
    }
  }

  for (const trap of chamber.traps) {
    if (trap.sprung) continue;
    if (Math.hypot(state.player.x - (trap.x + 0.5), state.player.y - (trap.y + 0.5)) < 0.5) {
      trap.sprung = true;
      state.air = Math.max(0, state.air - 9);
      state.shake = 1;
      state.message = 'Silt trap! The murk chokes your air line.';
      state.messageUntil = state.time + 2.6;
      events.push({ type: 'trap', x: trap.x + 0.5, y: trap.y + 0.5 });
    }
  }

  // Air: the tank always drains; deep floodwater drains it threefold.
  const drain = level.airDrain * (depthHere > 1.6 ? 3.2 : depthHere > 0.4 ? 1.8 : 1);
  if (!state.venting) state.air -= drain * dt;

  // Win and lose.
  const exitCx = chamber.exit.x + 0.5;
  const exitCy = chamber.exit.y + 0.5;
  if (Math.hypot(state.player.x - exitCx, state.player.y - exitCy) < 0.55) {
    state.status = 'won';
    events.push({ type: 'win', x: exitCx, y: exitCy });
  } else if (state.air <= 0) {
    state.air = 0;
    state.status = 'drowned';
    events.push({ type: 'drown', x: state.player.x, y: state.player.y });
  }
}

/** Score for a finished chamber: depth and leftover air pay, time costs. */
export function finishScore(state) {
  const { level } = state.chamber;
  const raw = 600 + level.depth * 14 + Math.round(state.air) * 9
    - Math.round(state.time) * 3 - state.steps;
  return Math.max(100, raw);
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}
