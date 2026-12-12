// SPDX-License-Identifier: MIT
// render.js — all of TIDEWALL's drawing, in code: no images anywhere.
//
// Layout is a fixed 1280x800 stage: a stat bar across the top (level, time,
// steps, air, keys), the chamber large on the left, and a side panel with
// the filling chart, flood gauge, objective and tool legend. The palette is
// deep-sea teal stone against one unmissable colour — the gold exit beacon,
// visible from anywhere in the chamber. Every tool carries a small label
// pill (KEY, GATE, AIR, CURRENT) so a glance explains the rules.

import { cellHash } from './maze-gen.js';
import { drawMinimap } from './minimap.js';
import { drawParticles } from './particles.js';
import { finishScore, formatTime, waterDepthAt } from './world.js';

export const STAGE = { w: 1280, h: 800 };
export const TOP_BAR_H = 68;
export const MAZE_RECT = { x: 16, y: 84, w: 920, h: 700 };
export const PANEL_RECT = { x: 952, y: 84, w: 312, h: 700 };

const FONT = "'Segoe UI', system-ui, -apple-system, sans-serif";
const MONO = "'Consolas', 'SF Mono', monospace";

/** Pixel layout of a chamber inside MAZE_RECT. */
export function chamberLayout(maze) {
  const cell = Math.min(MAZE_RECT.w / maze.cols, MAZE_RECT.h / maze.rows);
  const w = cell * maze.cols;
  const h = cell * maze.rows;
  return {
    cell,
    ox: MAZE_RECT.x + (MAZE_RECT.w - w) / 2,
    oy: MAZE_RECT.y + (MAZE_RECT.h - h) / 2,
    w,
    h,
  };
}

export function cellToPx(layout, cx, cy) {
  return { x: layout.ox + cx * layout.cell, y: layout.oy + cy * layout.cell, scale: layout.cell };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function labelPill(ctx, x, y, text, colour = '#ffe9a8') {
  ctx.font = `700 11px ${FONT}`;
  const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = 'rgba(4,18,28,0.82)';
  roundRect(ctx, x - w / 2, y - 9, w, 18, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,94,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
}

/** Brass key icon centred at (x, y), size s, tilted for charm. */
export function drawKeyIcon(ctx, x, y, s, angle = -0.6) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = '#ffd75e';
  ctx.fillStyle = '#ffd75e';
  ctx.lineWidth = s * 0.16;
  ctx.beginPath();
  ctx.arc(-s * 0.32, 0, s * 0.26, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-s * 0.08, 0);
  ctx.lineTo(s * 0.52, 0);
  ctx.stroke();
  ctx.fillRect(s * 0.3, 0, s * 0.13, s * 0.3);
  ctx.fillRect(s * 0.48, 0, s * 0.13, s * 0.38);
  ctx.restore();
}

function drawFloorAndWater(ctx, state, layout, now) {
  const { chamber } = state;
  const { maze, level } = chamber;
  const { cell, ox, oy } = layout;

  ctx.fillStyle = '#051019';
  ctx.fillRect(MAZE_RECT.x - 6, MAZE_RECT.y - 6, MAZE_RECT.w + 12, MAZE_RECT.h + 12);

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const px = ox + x * cell;
      const py = oy + y * cell;
      ctx.fillStyle = (x + y) % 2 === 0 ? level.palette.floorA : level.palette.floorB;
      ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
      // Worn temple detail: a faint glyph ring or pebbles, seeded per tile.
      const h = cellHash(x, y, chamber.seed);
      if (h > 0.86) {
        ctx.strokeStyle = 'rgba(140,220,215,0.13)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(px + cell / 2, py + cell / 2, cell * 0.26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(px + cell / 2, py + cell / 2, cell * 0.13, 0, Math.PI * 2);
        ctx.stroke();
      } else if (h < 0.14) {
        ctx.fillStyle = 'rgba(190,225,220,0.10)';
        ctx.beginPath();
        ctx.arc(px + cell * (0.25 + h), py + cell * 0.7, cell * 0.05, 0, Math.PI * 2);
        ctx.arc(px + cell * 0.72, py + cell * (0.3 + h), cell * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Floodwater: blue wash deepening behind the front, shimmer on top,
  // and a bright foam line where the front is about to swallow dry stone.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const depth = waterDepthAt(state, x, y);
      if (depth <= 0.02) continue;
      const px = ox + x * cell;
      const py = oy + y * cell;
      const alpha = Math.min(0.6, 0.24 + depth * 0.16);
      ctx.fillStyle = `rgba(30,130,220,${alpha})`;
      ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
      const shimmer = Math.sin(now * 2.4 + cellHash(x, y, 7) * 9 + x * 0.7);
      if (shimmer > 0.25) {
        ctx.strokeStyle = `rgba(190,240,255,${0.16 + shimmer * 0.14})`;
        ctx.lineWidth = Math.max(1.2, cell * 0.045);
        ctx.beginPath();
        const wy = py + cell * (0.3 + 0.4 * cellHash(x, y, 11));
        ctx.moveTo(px + cell * 0.14, wy);
        ctx.quadraticCurveTo(px + cell * 0.5, wy - cell * 0.09, px + cell * 0.86, wy);
        ctx.stroke();
      }
      if (depth < 1.1) {
        // Foam only where the front touches still-dry stone.
        ctx.strokeStyle = 'rgba(190,245,255,0.9)';
        ctx.lineWidth = Math.max(2, cell * 0.07);
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (waterDepthAt(state, x, y - 1) <= 0.02) { ctx.moveTo(px + 2, py + 2); ctx.lineTo(px + cell - 2, py + 2); }
        if (waterDepthAt(state, x, y + 1) <= 0.02) { ctx.moveTo(px + 2, py + cell - 2); ctx.lineTo(px + cell - 2, py + cell - 2); }
        if (waterDepthAt(state, x - 1, y) <= 0.02) { ctx.moveTo(px + 2, py + 2); ctx.lineTo(px + 2, py + cell - 2); }
        if (waterDepthAt(state, x + 1, y) <= 0.02) { ctx.moveTo(px + cell - 2, py + 2); ctx.lineTo(px + cell - 2, py + cell - 2); }
        ctx.stroke();
      }
    }
  }
}

function drawWalls(ctx, state, layout) {
  const { chamber } = state;
  const { maze, level } = chamber;
  const { cell, ox, oy } = layout;
  const segments = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const walls = maze.walls[y * maze.cols + x];
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (walls[0]) segments.push([px, py, px + cell, py]);
      if (walls[3]) segments.push([px, py, px, py + cell]);
      if (y === maze.rows - 1 && walls[2]) segments.push([px, py + cell, px + cell, py + cell]);
      if (x === maze.cols - 1 && walls[1]) segments.push([px + cell, py, px + cell, py + cell]);
    }
  }
  const strokeAll = (width, colour, dx = 0, dy = 0) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of segments) {
      ctx.moveTo(x1 + dx, y1 + dy);
      ctx.lineTo(x2 + dx, y2 + dy);
    }
    ctx.stroke();
  };
  strokeAll(cell * 0.4, 'rgba(2,10,16,0.9)'); // carved shadow
  strokeAll(cell * 0.32, level.palette.wall); // stone body
  strokeAll(cell * 0.13, level.palette.wallTop, -cell * 0.045, -cell * 0.045); // lit edge
}

function drawExitPortal(ctx, state, layout, now) {
  const { chamber } = state;
  const { cell } = layout;
  const centre = cellToPx(layout, chamber.exit.x + 0.5, chamber.exit.y + 0.5);
  const pulse = 0.5 + 0.5 * Math.sin(now * 3.2);

  // Beacon beam rising from the portal — findable from across the chamber.
  const beam = ctx.createLinearGradient(0, centre.y - cell * 2.6, 0, centre.y);
  beam.addColorStop(0, 'rgba(255,215,94,0)');
  beam.addColorStop(1, `rgba(255,215,94,${0.22 + pulse * 0.14})`);
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(centre.x - cell * 0.34, centre.y);
  ctx.lineTo(centre.x - cell * 0.1, centre.y - cell * 2.6);
  ctx.lineTo(centre.x + cell * 0.1, centre.y - cell * 2.6);
  ctx.lineTo(centre.x + cell * 0.34, centre.y);
  ctx.closePath();
  ctx.fill();

  const glow = ctx.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, cell * 1.15);
  glow.addColorStop(0, `rgba(255,224,130,${0.55 + pulse * 0.2})`);
  glow.addColorStop(1, 'rgba(255,215,94,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, cell * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Stone arch with a swirling gold door.
  const w = cell * 0.78;
  const h = cell * 0.92;
  const x = centre.x - w / 2;
  const y = centre.y - h / 2;
  ctx.fillStyle = '#8a6a1f';
  roundRect(ctx, x - cell * 0.07, y - cell * 0.07, w + cell * 0.14, h + cell * 0.14, cell * 0.3);
  ctx.fill();
  const door = ctx.createLinearGradient(0, y, 0, y + h);
  door.addColorStop(0, '#ffeeb0');
  door.addColorStop(0.55, '#ffd75e');
  door.addColorStop(1, '#f0a832');
  ctx.fillStyle = door;
  roundRect(ctx, x, y, w, h, cell * 0.26);
  ctx.fill();
  ctx.strokeStyle = 'rgba(146,96,10,0.65)';
  ctx.lineWidth = Math.max(1.6, cell * 0.05);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(centre.x, centre.y + cell * 0.05, cell * (0.12 + i * 0.1),
      now * (1.4 + i * 0.5), now * (1.4 + i * 0.5) + Math.PI * 1.35);
    ctx.stroke();
  }
  // Up-arrow: the way out is up, out of the flood.
  ctx.fillStyle = '#7a5205';
  ctx.beginPath();
  ctx.moveTo(centre.x, centre.y - cell * 0.34);
  ctx.lineTo(centre.x - cell * 0.15, centre.y - cell * 0.14);
  ctx.lineTo(centre.x - cell * 0.055, centre.y - cell * 0.14);
  ctx.lineTo(centre.x - cell * 0.055, centre.y + cell * 0.02);
  ctx.lineTo(centre.x + cell * 0.055, centre.y + cell * 0.02);
  ctx.lineTo(centre.x + cell * 0.055, centre.y - cell * 0.14);
  ctx.lineTo(centre.x + cell * 0.15, centre.y - cell * 0.14);
  ctx.closePath();
  ctx.fill();
  const labelY = y - cell * 0.32 < layout.oy + 14 ? centre.y + cell * 0.78 : y - cell * 0.32;
  labelPill(ctx, centre.x, labelY, 'EXIT ▲', '#ffd75e');
}

function drawTools(ctx, state, layout, now) {
  const { chamber } = state;
  const { cell } = layout;

  // Entrance steps.
  const start = cellToPx(layout, chamber.start.x + 0.5, chamber.start.y + 0.5);
  ctx.fillStyle = 'rgba(160,225,235,0.20)';
  roundRect(ctx, start.x - cell * 0.34, start.y - cell * 0.34, cell * 0.68, cell * 0.68, cell * 0.12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,225,235,0.55)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const startLabelY = chamber.start.y >= chamber.maze.rows - 1
    ? start.y - cell * 0.52
    : start.y + cell * 0.52;
  labelPill(ctx, start.x, startLabelY, 'START', '#bdf3ff');

  // Bubble vents: a stone grate breathing air.
  for (const vent of chamber.vents) {
    const c = cellToPx(layout, vent.x + 0.5, vent.y + 0.5);
    const glow = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, cell * 0.62);
    glow.addColorStop(0, 'rgba(160,235,255,0.4)');
    glow.addColorStop(1, 'rgba(160,235,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(c.x, c.y, cell * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#274b5c';
    ctx.beginPath();
    ctx.arc(c.x, c.y, cell * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#9fe8ff';
    ctx.lineWidth = Math.max(1.6, cell * 0.05);
    ctx.stroke();
    ctx.fillStyle = '#dff7ff';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + now * 0.7;
      ctx.beginPath();
      ctx.arc(c.x + Math.cos(a) * cell * 0.16, c.y + Math.sin(a) * cell * 0.16,
        cell * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
    labelPill(ctx, c.x, c.y - cell * 0.5, 'AIR', '#bdf3ff');
  }

  // Whirlpool currents: spinning cyan spirals, paired by colour of ring.
  for (const current of chamber.currents) {
    for (const end of [{ x: current.ax, y: current.ay }, { x: current.bx, y: current.by }]) {
      const c = cellToPx(layout, end.x + 0.5, end.y + 0.5);
      ctx.fillStyle = 'rgba(20,90,140,0.55)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, cell * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4de3ff';
      ctx.lineWidth = Math.max(1.8, cell * 0.055);
      for (let arm = 0; arm < 3; arm++) {
        ctx.beginPath();
        for (let t = 0; t <= 1.001; t += 0.12) {
          const angle = arm * ((Math.PI * 2) / 3) + now * 2.6 + t * 2.4;
          const r = cell * 0.38 * t;
          const px = c.x + Math.cos(angle) * r;
          const py = c.y + Math.sin(angle) * r;
          if (t === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      labelPill(ctx, c.x, c.y - cell * 0.56, 'CURRENT', '#8ff0ff');
    }
  }

  // Silt traps: cracked dark pits (sprung ones gape open).
  for (const trap of chamber.traps) {
    const c = cellToPx(layout, trap.x + 0.5, trap.y + 0.5);
    ctx.fillStyle = trap.sprung ? '#171006' : '#2b2113';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, cell * 0.36, cell * 0.27, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(214,178,106,0.7)';
    ctx.lineWidth = Math.max(1.4, cell * 0.04);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(214,178,106,0.45)';
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + cellHash(trap.x, trap.y, 3) * 2;
      ctx.beginPath();
      ctx.moveTo(c.x + Math.cos(a) * cell * 0.3, c.y + Math.sin(a) * cell * 0.22);
      ctx.lineTo(c.x + Math.cos(a) * cell * 0.46, c.y + Math.sin(a) * cell * 0.36);
      ctx.stroke();
    }
    if (!trap.sprung) labelPill(ctx, c.x, c.y - cell * 0.5, 'SILT', '#e8cf9a');
  }

  // Brass keys, bobbing over a gold halo.
  for (const key of chamber.keys) {
    if (key.taken) continue;
    const c = cellToPx(layout, key.x + 0.5, key.y + 0.5);
    const bob = Math.sin(now * 3 + key.id * 2) * cell * 0.05;
    const glow = ctx.createRadialGradient(c.x, c.y + bob, 0, c.x, c.y + bob, cell * 0.58);
    glow.addColorStop(0, 'rgba(255,215,94,0.5)');
    glow.addColorStop(1, 'rgba(255,215,94,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(c.x, c.y + bob, cell * 0.58, 0, Math.PI * 2);
    ctx.fill();
    drawKeyIcon(ctx, c.x, c.y + bob, cell * 0.72);
    labelPill(ctx, c.x, c.y - cell * 0.52, 'KEY', '#ffd75e');
  }

  // Locked gates barring a corridor edge: gold frame, iron bars, padlock.
  for (const gate of chamber.gates) {
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const [dx, dy] = dirs[gate.dir];
    const c = cellToPx(layout, gate.x + 0.5 + dx * 0.5, gate.y + 0.5 + dy * 0.5);
    const vertical = dx !== 0; // gate across a horizontal passage stands vertical
    const along = cell * 0.96;
    const thick = cell * 0.3;
    const gx = vertical ? c.x - thick / 2 : c.x - along / 2;
    const gy = vertical ? c.y - along / 2 : c.y - thick / 2;
    const gw = vertical ? thick : along;
    const gh = vertical ? along : thick;
    if (gate.open) {
      ctx.fillStyle = 'rgba(120,230,170,0.16)';
      roundRect(ctx, gx, gy, gw, gh, 6);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,230,170,0.6)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      labelPill(ctx, c.x, c.y - cell * 0.62, 'OPEN', '#9ff0c0');
      continue;
    }
    ctx.fillStyle = '#3a2c10';
    roundRect(ctx, gx - 2, gy - 2, gw + 4, gh + 4, 6);
    ctx.fill();
    ctx.strokeStyle = '#ffd75e';
    ctx.lineWidth = Math.max(2, cell * 0.06);
    ctx.stroke();
    ctx.strokeStyle = '#c8d4dc';
    ctx.lineWidth = Math.max(2.2, cell * 0.07);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const t = (i + 0.5) / 5;
      if (vertical) {
        ctx.moveTo(gx + thick * 0.18, gy + along * t);
        ctx.lineTo(gx + thick * 0.82, gy + along * t);
      } else {
        ctx.moveTo(gx + along * t, gy + thick * 0.18);
        ctx.lineTo(gx + along * t, gy + thick * 0.82);
      }
    }
    ctx.stroke();
    // Padlock.
    ctx.fillStyle = '#ffd75e';
    roundRect(ctx, c.x - cell * 0.13, c.y - cell * 0.05, cell * 0.26, cell * 0.24, cell * 0.05);
    ctx.fill();
    ctx.strokeStyle = '#ffd75e';
    ctx.lineWidth = Math.max(2, cell * 0.055);
    ctx.beginPath();
    ctx.arc(c.x, c.y - cell * 0.05, cell * 0.1, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#5c4305';
    ctx.beginPath();
    ctx.arc(c.x, c.y + cell * 0.06, cell * 0.045, 0, Math.PI * 2);
    ctx.fill();
    labelPill(ctx, c.x, c.y - cell * 0.66, 'GATE 🔒', '#ffd75e');
  }
}

function drawPathLine(ctx, layout, path, colour, now, dashed) {
  if (!path || path.length < 2) return;
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(3, layout.cell * 0.11);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (dashed) ctx.setLineDash([layout.cell * 0.22, layout.cell * 0.18]);
  ctx.lineDashOffset = -now * layout.cell * 1.6;
  ctx.beginPath();
  path.forEach((cellPos, i) => {
    const p = cellToPx(layout, cellPos.x + 0.5, cellPos.y + 0.5);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);
  const end = cellToPx(layout, path[path.length - 1].x + 0.5, path[path.length - 1].y + 0.5);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(end.x, end.y, layout.cell * 0.24, 0, Math.PI * 2);
  ctx.stroke();
}

/** The diver: brass helmet, glass visor, tank, kicking flippers. */
function drawDiver(ctx, state, layout, now) {
  const { player } = state;
  const { cell } = layout;
  const c = cellToPx(layout, player.x, player.y);
  const bob = player.moving ? Math.sin(player.stepPhase) * cell * 0.03 : Math.sin(now * 2) * cell * 0.02;
  const s = cell; // sprite scale: roughly one cell tall

  // Locator ring + soft shadow, so the diver is never lost in the stone.
  ctx.strokeStyle = 'rgba(255,240,190,0.75)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + s * 0.34, s * 0.34, s * 0.13, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + s * 0.36, s * 0.27, s * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(c.x, c.y + bob);
  ctx.scale(player.facing, 1);

  // Flippers kicking behind/below.
  const kick = player.moving ? Math.sin(player.stepPhase * 1.6) * s * 0.09 : 0;
  ctx.fillStyle = '#f2b63c';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * s * 0.13, s * 0.3 + (side < 0 ? kick : -kick));
    ctx.rotate(side * 0.35);
    ctx.beginPath();
    ctx.ellipse(0, s * 0.1, s * 0.09, s * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Suit body.
  ctx.fillStyle = '#14606e';
  ctx.beginPath();
  ctx.ellipse(0, s * 0.1, s * 0.24, s * 0.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b7d8f';
  ctx.beginPath();
  ctx.ellipse(-s * 0.05, s * 0.04, s * 0.17, s * 0.23, 0, 0, Math.PI * 2);
  ctx.fill();
  // Belt + chest lamp.
  ctx.fillStyle = '#8a6a1f';
  ctx.fillRect(-s * 0.2, s * 0.22, s * 0.4, s * 0.07);
  ctx.fillStyle = '#ffeeb0';
  ctx.beginPath();
  ctx.arc(s * 0.1, s * 0.08, s * 0.055, 0, Math.PI * 2);
  ctx.fill();

  // Arms paddling.
  const paddle = player.moving ? Math.sin(player.stepPhase * 1.6) * 0.5 : Math.sin(now * 2) * 0.12;
  ctx.strokeStyle = '#14606e';
  ctx.lineWidth = s * 0.11;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * s * 0.2, s * 0.02);
    ctx.lineTo(side * s * 0.34, s * 0.16 + (side < 0 ? paddle : -paddle) * s * 0.12);
    ctx.stroke();
  }

  // Air tank on the back.
  ctx.fillStyle = '#c8d4dc';
  roundRect(ctx, -s * 0.34, -s * 0.18, s * 0.14, s * 0.42, s * 0.06);
  ctx.fill();
  ctx.fillStyle = '#7e97a5';
  ctx.fillRect(-s * 0.34, -s * 0.02, s * 0.14, s * 0.06);

  // Brass helmet with a glass visor.
  const helmetY = -s * 0.3;
  const brass = ctx.createRadialGradient(-s * 0.08, helmetY - s * 0.1, s * 0.05, 0, helmetY, s * 0.34);
  brass.addColorStop(0, '#ffe9a8');
  brass.addColorStop(0.6, '#e8b84b');
  brass.addColorStop(1, '#a87c1e');
  ctx.fillStyle = brass;
  ctx.beginPath();
  ctx.arc(0, helmetY, s * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7a5a10';
  ctx.lineWidth = Math.max(1.6, s * 0.035);
  ctx.stroke();
  // Visor glass with a face behind it.
  ctx.fillStyle = '#bfeaf5';
  ctx.beginPath();
  ctx.arc(s * 0.07, helmetY, s * 0.185, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c49b';
  ctx.beginPath();
  ctx.arc(s * 0.07, helmetY + s * 0.02, s * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#20303a';
  ctx.beginPath();
  ctx.arc(s * 0.12, helmetY - s * 0.02, s * 0.028, 0, Math.PI * 2);
  ctx.arc(s * 0.03, helmetY - s * 0.02, s * 0.028, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#20303a';
  ctx.lineWidth = Math.max(1.4, s * 0.025);
  ctx.beginPath();
  ctx.arc(s * 0.075, helmetY + s * 0.05, s * 0.055, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.strokeStyle = '#7a5a10';
  ctx.lineWidth = Math.max(2, s * 0.045);
  ctx.beginPath();
  ctx.arc(s * 0.07, helmetY, s * 0.185, 0, Math.PI * 2);
  ctx.stroke();
  // Glass shine.
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = Math.max(1.6, s * 0.04);
  ctx.beginPath();
  ctx.arc(s * 0.07, helmetY, s * 0.14, Math.PI * 1.05, Math.PI * 1.45);
  ctx.stroke();
  // Helmet bolts + top handle.
  ctx.fillStyle = '#7a5a10';
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * s * 0.27, helmetY + Math.sin(a) * s * 0.27, s * 0.028, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const youY = c.y - s * 0.78 < layout.oy + 14 ? c.y + s * 0.72 : c.y - s * 0.78;
  labelPill(ctx, c.x, youY, 'YOU', '#fff6d8');
}

/** Draw the whole chamber: floor, flood, tools, walls, exit, diver. */
export function drawChamber(ctx, state, view) {
  const layout = chamberLayout(state.chamber.maze);
  ctx.save();
  if (state.shake > 0) {
    const mag = state.shake * 5;
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
  }
  drawFloorAndWater(ctx, state, layout, view.now);
  drawWalls(ctx, state, layout);
  drawExitPortal(ctx, state, layout, view.now);
  drawTools(ctx, state, layout, view.now);
  if (view.followPath) drawPathLine(ctx, layout, view.followPath, 'rgba(120,240,220,0.85)', view.now, false);
  if (view.previewPath) drawPathLine(ctx, layout, view.previewPath, 'rgba(255,240,190,0.9)', view.now, true);
  drawParticles(ctx, view.particles, (x, y) => cellToPx(layout, x, y));
  drawDiver(ctx, state, layout, view.now);
  ctx.restore();
  return layout;
}

/** Deep-sea backdrop behind everything. */
export function drawBackground(ctx, now) {
  const grad = ctx.createLinearGradient(0, 0, 0, STAGE.h);
  grad.addColorStop(0, '#0a2e42');
  grad.addColorStop(0.55, '#072233');
  grad.addColorStop(1, '#04141f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);
  // Drifting motes of plankton-light.
  ctx.fillStyle = 'rgba(150,225,240,0.35)';
  for (let i = 0; i < 46; i++) {
    const x = (cellHash(i, 3, 21) * STAGE.w + now * (4 + (i % 5))) % STAGE.w;
    const y = (cellHash(i, 8, 22) * STAGE.h + Math.sin(now * 0.7 + i) * 9 + STAGE.h) % STAGE.h;
    ctx.beginPath();
    ctx.arc(x, y, 1 + (i % 3) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function statBox(ctx, x, label, value, colour = '#eaf7fb') {
  ctx.fillStyle = 'rgba(10,38,54,0.9)';
  roundRect(ctx, x, 10, 128, 48, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,190,215,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8fc6d8';
  ctx.font = `700 11px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 64, 22);
  ctx.fillStyle = colour;
  ctx.font = `800 24px ${MONO}`;
  ctx.fillText(value, x + 64, 44);
  return x + 128 + 10;
}

/** Top stat bar: title, level/depth, timer, steps, air bar, keys, sound. */
export function drawTopBar(ctx, state, muted) {
  ctx.fillStyle = 'rgba(4,20,32,0.92)';
  ctx.fillRect(0, 0, STAGE.w, TOP_BAR_H);
  ctx.fillStyle = 'rgba(55,213,196,0.5)';
  ctx.fillRect(0, TOP_BAR_H - 2, STAGE.w, 2);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `900 30px ${FONT}`;
  ctx.fillStyle = '#37d5c4';
  ctx.fillText('🌊 TIDEWALL', 18, 30);
  ctx.font = `600 12.5px ${FONT}`;
  ctx.fillStyle = '#9fd3e2';
  ctx.fillText('outrun the flood · 5 sinking mazes', 20, 53);

  const { level, levelIndex } = state.chamber;
  let x = 300;
  x = statBox(ctx, x, 'LEVEL · DEPTH', `${levelIndex + 1}/5 −${level.depth}m`, '#bdf3ff');
  x = statBox(ctx, x, 'TIME', formatTime(state.time));
  x = statBox(ctx, x, 'STEPS', String(state.steps));

  // Air bar — the health bar, wide and impossible to miss.
  const airW = 252;
  ctx.fillStyle = 'rgba(10,38,54,0.9)';
  roundRect(ctx, x, 10, airW, 48, 10);
  ctx.fill();
  ctx.strokeStyle = state.air < 28 ? 'rgba(255,110,90,0.9)' : 'rgba(110,190,215,0.35)';
  ctx.lineWidth = state.air < 28 ? 2 : 1.2;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fc6d8';
  ctx.font = `700 11px ${FONT}`;
  ctx.fillText('AIR', x + 12, 22);
  ctx.textAlign = 'right';
  ctx.fillStyle = state.air < 28 ? '#ff9d8a' : '#eaf7fb';
  ctx.font = `800 15px ${MONO}`;
  ctx.fillText(`${Math.ceil(state.air)}%`, x + airW - 12, 22);
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  roundRect(ctx, x + 12, 34, airW - 24, 14, 7);
  ctx.fill();
  const airFrac = Math.max(0, Math.min(1, state.air / 100));
  const airGrad = ctx.createLinearGradient(x + 12, 0, x + airW - 12, 0);
  if (state.air < 28) {
    airGrad.addColorStop(0, '#ff7a5c');
    airGrad.addColorStop(1, '#ffb35c');
  } else {
    airGrad.addColorStop(0, '#2fb9d8');
    airGrad.addColorStop(1, '#7df0d4');
  }
  ctx.fillStyle = airGrad;
  if (airFrac > 0.01) {
    roundRect(ctx, x + 12, 34, (airW - 24) * airFrac, 14, 7);
    ctx.fill();
  }
  x += airW + 10;

  // Keys held + sound toggle.
  ctx.fillStyle = 'rgba(10,38,54,0.9)';
  roundRect(ctx, x, 10, 92, 48, 10);
  ctx.fill();
  ctx.strokeStyle = state.keysHeld > 0 ? 'rgba(255,215,94,0.9)' : 'rgba(110,190,215,0.35)';
  ctx.lineWidth = state.keysHeld > 0 ? 2 : 1.2;
  ctx.stroke();
  drawKeyIcon(ctx, x + 26, 34, 30);
  ctx.textAlign = 'left';
  ctx.fillStyle = state.keysHeld > 0 ? '#ffd75e' : '#7fa5b5';
  ctx.font = `800 22px ${MONO}`;
  ctx.fillText(`×${state.keysHeld}`, x + 46, 36);
  x += 92 + 10;

  ctx.fillStyle = 'rgba(10,38,54,0.9)';
  roundRect(ctx, x, 10, STAGE.w - x - 14, 48, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,190,215,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#bdf3ff';
  ctx.font = `700 14px ${FONT}`;
  ctx.fillText(muted ? '🔇 MUTED' : '🔊 SOUND', x + (STAGE.w - x - 14) / 2, 27);
  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = '#8fc6d8';
  ctx.fillText('press M', x + (STAGE.w - x - 14) / 2, 46);
}

export const SOUND_BUTTON = { x: 1078, y: 10, w: 188, h: 48 };

function legendRow(ctx, x, y, drawIcon, title, detail) {
  drawIcon(x + 16, y + 13);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#eaf7fb';
  ctx.font = `700 14.5px ${FONT}`;
  ctx.fillText(title, x + 40, y + 8);
  ctx.fillStyle = '#93bfd0';
  ctx.font = `500 12px ${FONT}`;
  ctx.fillText(detail, x + 40, y + 25);
}

/** Side panel: filling chart, flood gauge, objective, tools, controls. */
export function drawSidePanel(ctx, state, now, totalScore = 0) {
  const { chamber } = state;
  const { level, levelIndex } = chamber;
  const p = PANEL_RECT;
  ctx.fillStyle = 'rgba(5,24,38,0.94)';
  roundRect(ctx, p.x, p.y, p.w, p.h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,190,215,0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#37d5c4';
  ctx.font = `800 15.5px ${FONT}`;
  ctx.fillText(`CHAMBER ${levelIndex + 1} — ${level.name.toUpperCase()}`, p.x + 16, p.y + 24);
  ctx.fillStyle = '#93bfd0';
  ctx.font = `600 12.5px ${FONT}`;
  ctx.fillText(`depth −${level.depth}m · flood rising · air draining`, p.x + 16, p.y + 45);

  // The chart that fills as you explore.
  const chartRect = { x: p.x + 16, y: p.y + 84, w: p.w - 32, h: 228 };
  ctx.fillStyle = '#eaf7fb';
  ctx.font = `800 14px ${FONT}`;
  ctx.fillText('CHART — fills as you explore', p.x + 16, p.y + 68);
  const charted = drawMinimap(ctx, state, chartRect, now);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd75e';
  ctx.font = `800 14px ${MONO}`;
  ctx.fillText(`${charted}%`, p.x + p.w - 16, p.y + 68);
  ctx.textAlign = 'left';

  // Flood gauge: how far the front has crept toward the exit.
  const gaugeY = chartRect.y + chartRect.h + 16;
  const floodFrac = Math.max(0, Math.min(1, state.floodLevel / Math.max(1, chamber.exitDist)));
  const depthHere = waterDepthAt(state, Math.floor(state.player.x), Math.floor(state.player.y));
  const footing = depthHere > 1.6 ? 'SWIMMING — air ×3!' : depthHere > 0.4 ? 'WADING — air ×2' : 'DRY STONE';
  ctx.fillStyle = '#eaf7fb';
  ctx.font = `800 14px ${FONT}`;
  ctx.fillText('FLOOD FRONT', p.x + 16, gaugeY);
  ctx.textAlign = 'right';
  ctx.fillStyle = depthHere > 0.4 ? '#8fd8ff' : '#9ff0c0';
  ctx.font = `800 12.5px ${FONT}`;
  ctx.fillText(footing, p.x + p.w - 16, gaugeY);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  roundRect(ctx, p.x + 16, gaugeY + 12, p.w - 32, 14, 7);
  ctx.fill();
  const floodGrad = ctx.createLinearGradient(p.x + 16, 0, p.x + p.w - 16, 0);
  floodGrad.addColorStop(0, '#1e82dc');
  floodGrad.addColorStop(1, '#4de3ff');
  ctx.fillStyle = floodGrad;
  if (floodFrac > 0.01) {
    roundRect(ctx, p.x + 16, gaugeY + 12, (p.w - 32) * floodFrac, 14, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#93bfd0';
  ctx.font = `500 12px ${FONT}`;
  ctx.fillText('Wrong turns cost air — deep water burns it 3× faster.', p.x + 16, gaugeY + 42);

  // Objective + tool legend.
  let y = gaugeY + 66;
  ctx.fillStyle = '#ffd75e';
  ctx.font = `800 14px ${FONT}`;
  ctx.fillText('Reach the gold EXIT before air runs out!', p.x + 16, y);
  y += 14;
  const rows = [
    [(ix, iy) => drawKeyIcon(ctx, ix, iy, 26), 'Brass KEY → locked GATE', 'the gate bars the only route onward'],
    [(ix, iy) => {
      ctx.strokeStyle = '#9fe8ff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ix, iy, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#dff7ff';
      ctx.beginPath();
      ctx.arc(ix - 4, iy + 3, 2.6, 0, Math.PI * 2);
      ctx.arc(ix + 4, iy - 3, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }, 'AIR vent', 'stand in the bubbles to refill your tank'],
    [(ix, iy) => {
      ctx.strokeStyle = '#4de3ff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(ix, iy, 11, now * 2.6, now * 2.6 + Math.PI * 1.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ix, iy, 5.5, -now * 3.4, -now * 3.4 + Math.PI * 1.5);
      ctx.stroke();
    }, 'CURRENT whirlpool', 'step in — it flings you to its twin'],
    [(ix, iy) => {
      ctx.fillStyle = '#2b2113';
      ctx.beginPath();
      ctx.ellipse(ix, iy, 13, 9, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(214,178,106,0.8)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }, 'SILT trap', 'dead-end pit: −9 air when it springs'],
  ];
  for (const [icon, title, detail] of rows) {
    legendRow(ctx, p.x + 8, y, icon, title, detail);
    y += 40;
  }

  // Expedition progress: score so far and gates still barring the way.
  const gatesLeft = chamber.gates.filter((g) => !g.open).length;
  ctx.fillStyle = 'rgba(10,38,54,0.9)';
  roundRect(ctx, p.x + 16, y + 2, p.w - 32, 44, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,94,0.4)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = '#8fc6d8';
  ctx.font = `700 11px ${FONT}`;
  ctx.fillText('EXPEDITION SCORE', p.x + 28, y + 16);
  ctx.fillStyle = '#ffe9a8';
  ctx.font = `900 21px ${MONO}`;
  ctx.fillText(String(totalScore), p.x + 28, y + 36);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8fc6d8';
  ctx.font = `700 11px ${FONT}`;
  ctx.fillText('GATES LOCKED', p.x + p.w - 28, y + 16);
  ctx.fillStyle = gatesLeft > 0 ? '#ffb35c' : '#9ff0c0';
  ctx.font = `900 21px ${MONO}`;
  ctx.fillText(`${gatesLeft} / ${chamber.gates.length}`, p.x + p.w - 28, y + 36);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#8fc6d8';
  ctx.font = `600 12.5px ${FONT}`;
  ctx.fillText('WASD / arrows — swim · click — chart route', p.x + 16, p.y + p.h - 38);
  ctx.fillText('R restart chamber · P pause · M mute', p.x + 16, p.y + p.h - 18);
}

/** Toast message centred under the chamber. */
export function drawMessage(ctx, state) {
  if (!state.message || state.time > state.messageUntil) return;
  ctx.font = `700 17px ${FONT}`;
  const w = ctx.measureText(state.message).width + 36;
  const x = MAZE_RECT.x + MAZE_RECT.w / 2 - w / 2;
  const y = MAZE_RECT.y + MAZE_RECT.h - 46;
  ctx.fillStyle = 'rgba(4,22,34,0.92)';
  roundRect(ctx, x, y, w, 36, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,215,94,0.65)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = '#ffe9a8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(state.message, MAZE_RECT.x + MAZE_RECT.w / 2, y + 19);
}

/** Pulsing red-edge vignette as the tank empties. */
export function drawLowAirVignette(ctx, state, now) {
  if (state.air >= 30 || state.status !== 'playing') return;
  const strength = (1 - state.air / 30) * (0.55 + 0.3 * Math.sin(now * 5));
  const grad = ctx.createRadialGradient(
    STAGE.w / 2, STAGE.h / 2, STAGE.h * 0.34,
    STAGE.w / 2, STAGE.h / 2, STAGE.h * 0.78,
  );
  grad.addColorStop(0, 'rgba(200,40,30,0)');
  grad.addColorStop(1, `rgba(200,40,30,${Math.max(0, strength)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);
  ctx.fillStyle = '#ffb0a0';
  ctx.font = `900 21px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('⚠ LOW AIR — find a bubble vent!', STAGE.w / 2, TOP_BAR_H + 22);
}

function bigButton(ctx, rect, label, sub, primary = true) {
  ctx.fillStyle = primary ? '#e8b84b' : 'rgba(16,58,78,0.95)';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fill();
  ctx.strokeStyle = primary ? '#ffe9a8' : 'rgba(110,190,215,0.5)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = primary ? '#4a3403' : '#dff3fa';
  const labelSize = sub ? (label.length > 15 ? 16 : 19) : 17;
  ctx.font = `900 ${labelSize}px ${FONT}`;
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 - (sub ? 11 : 0));
  if (sub) {
    ctx.font = `600 12.5px ${FONT}`;
    ctx.fillStyle = primary ? '#6b4d08' : '#93bfd0';
    ctx.fillText(sub, rect.x + rect.w / 2, rect.y + rect.h / 2 + 15);
  }
}

export function startLevelButtons() {
  const buttons = [];
  for (let i = 0; i < 5; i++) {
    buttons.push({ id: `level-${i}`, x: 190 + i * 182, y: 618, w: 166, h: 64 });
  }
  return buttons;
}

/** Title screen: name, the rule of the game, how to play, level select. */
export function drawStartScreen(ctx, now, unlockedLevel) {
  ctx.fillStyle = 'rgba(3,16,26,0.78)';
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 92px ${FONT}`;
  const titleGrad = ctx.createLinearGradient(0, 60, 0, 160);
  titleGrad.addColorStop(0, '#a8f4e4');
  titleGrad.addColorStop(0.55, '#37d5c4');
  titleGrad.addColorStop(1, '#1e82dc');
  ctx.fillStyle = titleGrad;
  ctx.fillText('🌊 TIDEWALL', STAGE.w / 2, 118);
  ctx.font = `700 24px ${FONT}`;
  ctx.fillStyle = '#ffe9a8';
  ctx.fillText('Outrun the flood through 5 sinking mazes — 3 tools, 1 exit, every wrong turn costs air', STAGE.w / 2, 178);

  // How-to-play card.
  const card = { x: 240, y: 214, w: 800, h: 300 };
  ctx.fillStyle = 'rgba(6,30,46,0.95)';
  roundRect(ctx, card.x, card.y, card.w, card.h, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(110,190,215,0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  const lines = [
    ['🏊', 'You are the diver. Reach the gold EXIT portal in each chamber.'],
    ['🌊', 'The flood creeps in behind you — wading burns air 2×, swimming 3×.'],
    ['🫧', 'Air is health. Refill at bubble vents; an empty tank ends the run.'],
    ['🗝', 'Brass keys open the locked gates barring the only route onward.'],
    ['🌀', 'Current whirlpools fling you to their twin. Silt traps bite −9 air.'],
    ['🗺', 'Your chart fills as you explore. Timer and steps always count.'],
  ];
  ctx.textAlign = 'left';
  lines.forEach(([icon, text], i) => {
    const y = card.y + 42 + i * 42;
    ctx.font = `24px ${FONT}`;
    ctx.fillText(icon, card.x + 36, y);
    ctx.font = `600 19px ${FONT}`;
    ctx.fillStyle = '#eaf7fb';
    ctx.fillText(text, card.x + 84, y);
  });

  ctx.textAlign = 'center';
  ctx.font = `800 19px ${FONT}`;
  ctx.fillStyle = '#bdf3ff';
  ctx.fillText('CHOOSE YOUR CHAMBER — deeper is bigger, denser, faster-flooding', STAGE.w / 2, 556);
  const names = ['Drowned Steps', 'Hall of Currents', 'Silt Galleries', 'Tide King Vault', 'Sunken Heart'];
  const depths = ['−12m', '−24m', '−38m', '−55m', '−74m'];
  startLevelButtons().forEach((rect, i) => {
    const locked = i > unlockedLevel;
    ctx.globalAlpha = locked ? 0.45 : 1;
    bigButton(ctx, rect, `${i + 1}. ${names[i]}`, locked ? 'locked — clear previous' : `${depths[i]} · ${['17×13', '21×15', '25×17', '29×19', '33×21'][i]} maze`, i === 0);
    ctx.globalAlpha = 1;
  });
  ctx.font = `600 15px ${FONT}`;
  ctx.fillStyle = '#93bfd0';
  ctx.fillText('⌨ WASD / arrow keys to swim · 🖱 hover to preview a route, click to follow it · Enter = chamber 1', STAGE.w / 2, 724);
  ctx.fillText('Every chamber is generated fresh from its seed — no two descents alike.', STAGE.w / 2, 752);
  void now;
}

export function finishButtons(isFinal) {
  return isFinal
    ? [{ id: 'again', x: STAGE.w / 2 - 170, y: 596, w: 340, h: 60 }]
    : [
      { id: 'next', x: STAGE.w / 2 - 350, y: 596, w: 340, h: 60 },
      { id: 'replay', x: STAGE.w / 2 + 10, y: 596, w: 340, h: 60 },
    ];
}

function statsGrid(ctx, state, totalScore) {
  const charted = Math.round(
    (state.exploredCount / (state.chamber.maze.cols * state.chamber.maze.rows)) * 100,
  );
  const stats = [
    ['⏱ TIME', formatTime(state.time)],
    ['👣 STEPS', String(state.steps)],
    ['🫧 AIR LEFT', `${Math.ceil(state.air)}%`],
    ['🗺 CHARTED', `${charted}%`],
    ['⭐ CHAMBER SCORE', String(finishScore(state))],
    ['🏆 TOTAL SCORE', String(totalScore)],
  ];
  stats.forEach(([label, value], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = STAGE.w / 2 - 330 + col * 224;
    const y = 392 + row * 96;
    ctx.fillStyle = 'rgba(10,38,54,0.92)';
    roundRect(ctx, x, y, 212, 84, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,215,94,0.4)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8fc6d8';
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText(label, x + 106, y + 24);
    ctx.fillStyle = '#ffe9a8';
    ctx.font = `900 34px ${MONO}`;
    ctx.fillText(value, x + 106, y + 58);
  });
}

/** Chamber-cleared / final-victory screen with the run's numbers. */
export function drawFinishScreen(ctx, state, totalScore, now) {
  const isFinal = state.chamber.levelIndex === 4;
  ctx.fillStyle = 'rgba(3,16,26,0.72)';
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 64px ${FONT}`;
  ctx.fillStyle = '#ffd75e';
  ctx.fillText(isFinal ? '🏆 YOU OUTRAN THE TIDE!' : '✨ CHAMBER CLEARED!', STAGE.w / 2, 210);
  ctx.font = `700 22px ${FONT}`;
  ctx.fillStyle = '#bdf3ff';
  ctx.fillText(
    isFinal
      ? 'All 5 sinking mazes escaped — the Sunken Heart is behind you.'
      : `${state.chamber.level.name} escaped with air to spare. The next chamber sinks deeper…`,
    STAGE.w / 2, 262,
  );
  const stars = state.air > 55 ? '★★★' : state.air > 28 ? '★★☆' : '★☆☆';
  ctx.font = `900 44px ${FONT}`;
  ctx.fillStyle = '#ffd75e';
  ctx.fillText(stars, STAGE.w / 2, 322);
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = '#93bfd0';
  ctx.fillText('stars by air remaining', STAGE.w / 2, 356);
  statsGrid(ctx, state, totalScore);
  const buttons = finishButtons(isFinal);
  if (isFinal) {
    bigButton(ctx, buttons[0], '↻ DESCEND AGAIN', 'back to chamber 1, fresh seeds');
  } else {
    bigButton(ctx, buttons[0], `▶ CHAMBER ${state.chamber.levelIndex + 2}`, 'deeper · bigger · faster flood');
    bigButton(ctx, buttons[1], '↻ REPLAY CHAMBER', 'same depth, new seed', false);
  }
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = '#93bfd0';
  ctx.fillText(isFinal ? 'Press Enter to descend again' : 'Press Enter for the next chamber · R to replay', STAGE.w / 2, 692);
  void now;
}

export function drownedButtons() {
  return [
    { id: 'retry', x: STAGE.w / 2 - 350, y: 596, w: 340, h: 60 },
    { id: 'menu', x: STAGE.w / 2 + 10, y: 596, w: 340, h: 60 },
  ];
}

/** Out-of-air screen: what the tide took, and the way back in. */
export function drawDrownedScreen(ctx, state, totalScore) {
  ctx.fillStyle = 'rgba(10,8,20,0.78)';
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 64px ${FONT}`;
  ctx.fillStyle = '#8fd8ff';
  ctx.fillText('🌊 THE TIDE TOOK YOU', STAGE.w / 2, 210);
  ctx.font = `700 22px ${FONT}`;
  ctx.fillStyle = '#cfe9f5';
  ctx.fillText(
    `Your tank ran dry in ${state.chamber.level.name}, −${state.chamber.level.depth}m down.`,
    STAGE.w / 2, 262,
  );
  ctx.font = `600 17px ${FONT}`;
  ctx.fillStyle = '#93bfd0';
  ctx.fillText('Tip: top up at every AIR vent, and never swim a corridor you can run dry.', STAGE.w / 2, 322);
  statsGrid(ctx, state, totalScore);
  const buttons = drownedButtons();
  bigButton(ctx, buttons[0], '↻ TRY AGAIN', 'same chamber, fresh seed');
  bigButton(ctx, buttons[1], '☰ CHAMBER SELECT', 'choose a shallower descent', false);
  ctx.font = `600 14px ${FONT}`;
  ctx.fillStyle = '#93bfd0';
  ctx.fillText('Press Enter to try again · Esc for chamber select', STAGE.w / 2, 692);
}

/** Paused overlay. */
export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(3,16,26,0.66)';
  ctx.fillRect(0, 0, STAGE.w, STAGE.h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 58px ${FONT}`;
  ctx.fillStyle = '#bdf3ff';
  ctx.fillText('⏸ PAUSED', STAGE.w / 2, STAGE.h / 2 - 24);
  ctx.font = `600 18px ${FONT}`;
  ctx.fillStyle = '#93bfd0';
  ctx.fillText('The flood waits for no one — except now. Press P to swim on.', STAGE.w / 2, STAGE.h / 2 + 30);
}
