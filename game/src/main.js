// SPDX-License-Identifier: MIT
// main.js — TIDEWALL's boot, game loop and screen flow.
//
// Screens: start (title + chamber select) → playing ⇄ paused → finish /
// drowned → next chamber, replay or menu. The loop feeds held keys or the
// click-to-move follower into the world simulation, turns world events into
// sound and particles, and draws chamber + HUD every frame.
//
// URL parameters (used for the entry screenshots, harmless in normal play):
//   ?shot=cover|gate|current|finish&seed=N
// puts the game into a genuine mid-run state — player part-way along the
// real solution route, chart partially filled, flood creeping, timer and
// counters set — and freezes the simulation so the render is reproducible.
// Without parameters the game plays normally from the title screen.

import { TideAudio } from './audio.js';
import { findPath } from './maze-gen.js';
import { InputController, PathFollower, planPath } from './input.js';
import {
  burstSparks, makeParticlePool, siltPuff, splash, streamBubbles, updateParticles,
} from './particles.js';
import {
  SOUND_BUTTON, chamberLayout, drawBackground, drawChamber, drawDrownedScreen,
  drawFinishScreen, drawLowAirVignette, drawMessage, drawPaused, drawSidePanel,
  drawStartScreen, drawTopBar, drownedButtons, finishButtons, startLevelButtons,
} from './render.js';
import { buildChamber, finishScore, newRun, updateRun } from './world.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const audio = new TideAudio();
const particles = makeParticlePool();
const follower = new PathFollower();

const params = new URLSearchParams(window.location.search);
const shotMode = params.get('shot');
const shotSeed = Number.parseInt(params.get('seed') || '7', 10) || 7;

let screen = 'start'; // start | playing | paused | finish | drowned
let state = null; // current run (world.js state)
let demoState = newRun(buildChamber(0, 7)); // backdrop behind the title
let unlockedLevel = 0;
let totalScore = 0;
let previewPath = null;
let lastLayout = chamberLayout(demoState.chamber.maze);
let pendingScreen = null; // { screen, at } — brief pause to savour win/lose
let lowAirBeepAt = 0;
let helmetBubbleAt = 0;

function startChamber(levelIndex, seed) {
  state = newRun(buildChamber(levelIndex, seed));
  follower.cancel();
  previewPath = null;
  pendingScreen = null;
  screen = 'playing';
}

function randomSeed() {
  return Math.floor(Math.random() * 100000) + 1;
}

function inside(rect, x, y) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function hoverCell() {
  if (!input.mouse.inside || !state) return null;
  const cx = Math.floor((input.mouse.x - lastLayout.ox) / lastLayout.cell);
  const cy = Math.floor((input.mouse.y - lastLayout.oy) / lastLayout.cell);
  if (cx < 0 || cy < 0 || cx >= state.chamber.maze.cols || cy >= state.chamber.maze.rows) return null;
  return { x: cx, y: cy };
}

const input = new InputController(canvas, {
  onGesture: () => audio.ensure(),
  onClick: (x, y) => {
    if (inside(SOUND_BUTTON, x, y) && screen !== 'start') {
      audio.toggleMute();
      return;
    }
    if (screen === 'start') {
      for (const [i, rect] of startLevelButtons().entries()) {
        if (inside(rect, x, y) && i <= unlockedLevel) {
          audio.uiClick();
          totalScore = 0;
          startChamber(i, randomSeed());
          return;
        }
      }
      return;
    }
    if (screen === 'finish') {
      const isFinal = state.chamber.levelIndex === 4;
      for (const rect of finishButtons(isFinal)) {
        if (!inside(rect, x, y)) continue;
        audio.uiClick();
        if (rect.id === 'next') startChamber(state.chamber.levelIndex + 1, randomSeed());
        else if (rect.id === 'replay') startChamber(state.chamber.levelIndex, randomSeed());
        else if (rect.id === 'again') { totalScore = 0; startChamber(0, randomSeed()); }
        return;
      }
      return;
    }
    if (screen === 'drowned') {
      for (const rect of drownedButtons()) {
        if (!inside(rect, x, y)) continue;
        audio.uiClick();
        if (rect.id === 'retry') startChamber(state.chamber.levelIndex, randomSeed());
        else screen = 'start';
        return;
      }
      return;
    }
    if (screen === 'playing') {
      const cell = hoverCell();
      if (cell) {
        const path = planPath(state, cell.x, cell.y);
        if (path && path.length > 1) {
          follower.follow(path);
          audio.uiClick();
        }
      }
    }
  },
  onAction: (code) => {
    if (code === 'KeyM') {
      audio.ensure();
      audio.toggleMute();
      return;
    }
    if (screen === 'start') {
      if (code === 'Enter' || code === 'Space') {
        totalScore = 0;
        startChamber(0, randomSeed());
      } else if (/^Digit[1-5]$/.test(code)) {
        const level = Number(code.slice(5)) - 1;
        if (level <= unlockedLevel) {
          totalScore = 0;
          startChamber(level, randomSeed());
        }
      }
      return;
    }
    if (screen === 'playing' || screen === 'paused') {
      if (code === 'KeyP' || code === 'Escape') {
        screen = screen === 'paused' ? 'playing' : 'paused';
      } else if (code === 'KeyR') {
        startChamber(state.chamber.levelIndex, randomSeed());
      }
      return;
    }
    if (screen === 'finish') {
      const isFinal = state.chamber.levelIndex === 4;
      if (code === 'Enter' || code === 'Space') {
        if (isFinal) { totalScore = 0; startChamber(0, randomSeed()); }
        else startChamber(state.chamber.levelIndex + 1, randomSeed());
      } else if (code === 'KeyR' && !isFinal) {
        startChamber(state.chamber.levelIndex, randomSeed());
      } else if (code === 'Escape') screen = 'start';
      return;
    }
    if (screen === 'drowned') {
      if (code === 'Enter' || code === 'Space' || code === 'KeyR') {
        startChamber(state.chamber.levelIndex, randomSeed());
      } else if (code === 'Escape') screen = 'start';
    }
  },
});

function handleEvents(events, now) {
  for (const event of events) {
    switch (event.type) {
      case 'step':
        audio.step(event.wading);
        if (event.wading) splash(particles, event.x, event.y + 0.25, 5);
        break;
      case 'key':
        audio.keyPickup();
        burstSparks(particles, event.x, event.y, 30);
        break;
      case 'gate':
        audio.gateOpen();
        burstSparks(particles, event.x, event.y, 22, '#9ff0c0');
        break;
      case 'locked':
        audio.lockedRattle();
        break;
      case 'vent':
        audio.ventBubbles();
        streamBubbles(particles, event.x, event.y, 2);
        break;
      case 'current':
        audio.currentWhoosh();
        streamBubbles(particles, event.x, event.y, 16, 0.3);
        break;
      case 'trap':
        audio.trapChoke();
        siltPuff(particles, event.x, event.y);
        break;
      case 'win':
        audio.winFanfare();
        burstSparks(particles, event.x, event.y, 70);
        streamBubbles(particles, event.x, event.y, 24, 0.4);
        totalScore += finishScore(state);
        unlockedLevel = Math.max(unlockedLevel, Math.min(4, state.chamber.levelIndex + 1));
        pendingScreen = { screen: 'finish', at: now + 1.1 };
        break;
      case 'drown':
        audio.drownSink();
        streamBubbles(particles, event.x, event.y, 30, 0.3);
        pendingScreen = { screen: 'drowned', at: now + 1.1 };
        break;
      default:
        break;
    }
  }
}

function update(dt, now) {
  if (screen !== 'playing' || !state) return;
  if (pendingScreen && now >= pendingScreen.at) {
    screen = pendingScreen.screen;
    pendingScreen = null;
    return;
  }
  if (input.anyMoveKeyHeld) follower.cancel();
  // A whirlpool may have flung the diver far from the planned route:
  // replan from wherever they surfaced instead of pushing into a wall.
  if (follower.active && follower.target) {
    const waypoint = follower.path[follower.index];
    const drift = Math.hypot(
      state.player.x - (waypoint.x + 0.5), state.player.y - (waypoint.y + 0.5),
    );
    if (drift > 2.5) {
      const replanned = planPath(state, follower.target.x, follower.target.y);
      if (replanned && replanned.length > 1) follower.follow(replanned);
      else follower.cancel();
    }
  }
  const wish = input.anyMoveKeyHeld
    ? input.wishVector()
    : follower.wishFor(state) || { x: 0, y: 0 };
  const events = [];
  updateRun(state, dt, wish, events);
  handleEvents(events, now);

  // Ambient life: helmet bubbles, vent streams, low-air warning.
  if (now > helmetBubbleAt) {
    helmetBubbleAt = now + 0.55;
    streamBubbles(particles, state.player.x + 0.18, state.player.y - 0.3, 1, 0.05);
  }
  for (const vent of state.chamber.vents) {
    if (Math.random() < dt * 6) streamBubbles(particles, vent.x + 0.5, vent.y + 0.5, 1);
  }
  if (state.air < 25 && state.status === 'playing' && now > lowAirBeepAt) {
    lowAirBeepAt = now + 4;
    audio.lowAirWarning();
  }

  // Mouse route preview.
  const cell = hoverCell();
  previewPath = cell ? planPath(state, cell.x, cell.y) : null;
  if (previewPath && previewPath.length < 2) previewPath = null;
}

function draw(now) {
  drawBackground(ctx, now);
  const view = {
    now,
    particles,
    previewPath: screen === 'playing' ? previewPath : null,
    followPath: screen === 'playing' ? follower.remaining() : null,
  };
  if (screen === 'start') {
    lastLayout = drawChamber(ctx, demoState, { now, particles: [] });
    drawStartScreen(ctx, now, unlockedLevel);
    return;
  }
  lastLayout = drawChamber(ctx, state, view);
  drawTopBar(ctx, state, audio.muted);
  drawSidePanel(ctx, state, now, totalScore);
  drawMessage(ctx, state);
  drawLowAirVignette(ctx, state, now);
  if (screen === 'paused') drawPaused(ctx);
  if (screen === 'finish') drawFinishScreen(ctx, state, totalScore, now);
  if (screen === 'drowned') drawDrownedScreen(ctx, state, totalScore);
}

// ---- Screenshot demo states -------------------------------------------------
// Each preset walks the diver along the chamber's real solution route (and
// the real detour to the key), charting as it goes, then sets the counters
// a genuine run would have. The simulation is frozen; only the water
// shimmer and sprite bob animate, so renders are reproducible.

function revealAt(runState, cx, cy, radius) {
  const { maze } = runState.chamber;
  const r = Math.ceil(radius);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      if (Math.hypot(x - cx, y - cy) > radius) continue;
      const i = y * maze.cols + x;
      if (!runState.explored[i]) {
        runState.explored[i] = 1;
        runState.exploredCount++;
      }
    }
  }
}

function chartRoute(runState, cells) {
  for (const cell of cells) revealAt(runState, cell.x, cell.y, 2.6);
}

function placeOnSolution(runState, fraction) {
  const { solution } = runState.chamber;
  const index = Math.min(solution.length - 1, Math.floor(solution.length * fraction));
  const cell = solution[index];
  runState.player.x = cell.x + 0.5;
  runState.player.y = cell.y + 0.5;
  runState.lastCell = { ...cell };
  chartRoute(runState, solution.slice(0, index + 1));
  return { cell, index };
}

function takeKey(runState, keyId) {
  const key = runState.chamber.keys[keyId];
  if (!key) return;
  const detour = findPath(
    runState.chamber.maze, runState.chamber.start.x, runState.chamber.start.y, key.x, key.y,
  );
  if (detour) chartRoute(runState, detour);
  key.taken = true;
  runState.keysHeld++;
}

function ageParticles() {
  for (const p of particles) p.age = Math.random() * p.life * 0.65;
}

function setupShot(name, seed) {
  if (name === 'cover') {
    startChamber(0, seed);
    takeKey(state, 0);
    const { cell, index } = placeOnSolution(state, 0.42);
    state.time = 83;
    state.steps = 148;
    state.air = 72;
    state.floodLevel = state.chamber.distFromStart[cell.y * state.chamber.maze.cols + cell.x] - 19;
    state.message = 'Brass key in hand — the locked gate is ahead!';
    state.messageUntil = 9999;
    const ahead = state.chamber.solution[Math.min(state.chamber.solution.length - 1, index + 11)];
    previewPath = planPath(state, ahead.x, ahead.y);
    streamBubbles(particles, state.player.x + 0.2, state.player.y - 0.3, 7, 0.12);
    for (const vent of state.chamber.vents) streamBubbles(particles, vent.x + 0.5, vent.y + 0.5, 8);
    ageParticles();
  } else if (name === 'gate') {
    startChamber(3, seed);
    takeKey(state, 0);
    const gate = state.chamber.gates[0];
    const approach = state.chamber.solution[Math.max(0, gate.pathIndex - 2)];
    state.player.x = approach.x + 0.5;
    state.player.y = approach.y + 0.5;
    state.lastCell = { ...approach };
    chartRoute(state, state.chamber.solution.slice(0, gate.pathIndex));
    state.time = 167;
    state.steps = 312;
    state.air = 41;
    state.floodLevel = state.chamber.distFromStart[approach.y * state.chamber.maze.cols + approach.x] - 6;
    state.message = 'Locked gate ahead — brass key ready. The flood is close!';
    state.messageUntil = 9999;
    streamBubbles(particles, state.player.x + 0.2, state.player.y - 0.3, 7, 0.12);
    ageParticles();
  } else if (name === 'current') {
    startChamber(2, seed);
    takeKey(state, 0);
    placeOnSolution(state, 0.55);
    const vent = state.chamber.vents[1] || state.chamber.vents[0];
    state.player.x = vent.x + 0.5;
    state.player.y = vent.y + 0.5;
    state.lastCell = { x: vent.x, y: vent.y };
    revealAt(state, vent.x, vent.y, 2.6);
    state.venting = true;
    state.time = 124;
    state.steps = 205;
    state.air = 58;
    state.floodLevel = state.chamber.exitDist * 0.34;
    state.message = 'Air vent — tank refilling. Route to the exit charted!';
    state.messageUntil = 9999;
    previewPath = planPath(state, state.chamber.exit.x, state.chamber.exit.y);
    streamBubbles(particles, vent.x + 0.5, vent.y + 0.5, 26, 0.24);
    ageParticles();
  } else if (name === 'finish') {
    startChamber(1, seed);
    takeKey(state, 0);
    chartRoute(state, state.chamber.solution);
    for (const key of state.chamber.keys) {
      const detour = findPath(
        state.chamber.maze, state.chamber.start.x, state.chamber.start.y, key.x, key.y,
      );
      if (detour) chartRoute(state, detour);
    }
    state.chamber.gates.forEach((gate) => { gate.open = true; });
    state.keysHeld = 0;
    state.player.x = state.chamber.exit.x + 0.5;
    state.player.y = state.chamber.exit.y + 0.5;
    state.time = 96;
    state.steps = 187;
    state.air = 63;
    state.floodLevel = state.chamber.exitDist * 0.62;
    state.status = 'won';
    totalScore = 1480 + finishScore(state);
    unlockedLevel = 2;
    burstSparks(particles, state.chamber.exit.x + 0.5, state.chamber.exit.y + 0.5, 60);
    streamBubbles(particles, state.chamber.exit.x + 0.5, state.chamber.exit.y + 0.5, 20, 0.4);
    ageParticles();
    screen = 'finish';
  }
}

if (shotMode) setupShot(shotMode, shotSeed);

let lastTimestamp = performance.now();
function frame(timestamp) {
  const now = timestamp / 1000;
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  if (!shotMode) {
    update(dt, now);
    updateParticles(particles, dt);
  }
  draw(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
