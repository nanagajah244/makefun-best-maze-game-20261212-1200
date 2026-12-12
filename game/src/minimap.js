// SPDX-License-Identifier: MIT
// minimap.js — the diver's chart: a map that fills in as you explore.
//
// Unexplored stone stays dark; every cell the diver has come near is inked
// in with its corridors and walls, the flood front is washed blue, charted
// keys/gates/vents/whirlpools get their icons, and the diver is a bright
// dot with a soft halo. The exit only appears once charted — the gold
// beacon in the chamber itself is the long-range guide.

import { waterDepthAt } from './world.js';

/**
 * Draw the chart into rect {x, y, w, h}. Returns the explored percentage so
 * the HUD can label how much of the chamber has been charted.
 */
export function drawMinimap(ctx, state, rect, now) {
  const { chamber } = state;
  const { maze, level } = chamber;
  const cell = Math.min(rect.w / maze.cols, rect.h / maze.rows);
  const mapW = cell * maze.cols;
  const mapH = cell * maze.rows;
  const ox = rect.x + (rect.w - mapW) / 2;
  const oy = rect.y + (rect.h - mapH) / 2;

  // Panel + uncharted darkness with a faint survey grid.
  ctx.fillStyle = '#06121e';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.fillStyle = '#0a1c2a';
  ctx.fillRect(ox, oy, mapW, mapH);
  ctx.strokeStyle = 'rgba(90,160,190,0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= maze.cols; x++) {
    ctx.moveTo(ox + x * cell, oy);
    ctx.lineTo(ox + x * cell, oy + mapH);
  }
  for (let y = 0; y <= maze.rows; y++) {
    ctx.moveTo(ox, oy + y * cell);
    ctx.lineTo(ox + mapW, oy + y * cell);
  }
  ctx.stroke();

  // Charted cells: floor, then flood wash over the drowned ones.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!state.explored[y * maze.cols + x]) continue;
      const px = ox + x * cell;
      const py = oy + y * cell;
      ctx.fillStyle = (x + y) % 2 === 0 ? '#1d6a7d' : '#1a5f70';
      ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
      const depth = waterDepthAt(state, x, y);
      if (depth > 0.05) {
        ctx.fillStyle = `rgba(38,140,220,${Math.min(0.55, 0.18 + depth * 0.16)})`;
        ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
      }
    }
  }

  // Charted walls, drawn only where either side has been explored.
  ctx.strokeStyle = level.palette.wallTop;
  ctx.lineWidth = Math.max(1.4, cell * 0.22);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const here = state.explored[y * maze.cols + x];
      const walls = maze.walls[y * maze.cols + x];
      const px = ox + x * cell;
      const py = oy + y * cell;
      const seen = (nx, ny) => here
        || (nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows
          && state.explored[ny * maze.cols + nx]);
      if (walls[0] && seen(x, y - 1)) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (walls[3] && seen(x - 1, y)) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (y === maze.rows - 1 && walls[2] && here) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      if (x === maze.cols - 1 && walls[1] && here) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();

  const dot = (cx, cy, r, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const charted = (cx, cy) => state.explored[cy * maze.cols + cx];

  // Entrance, charted tools, and the exit once found.
  dot(chamber.start.x, chamber.start.y, Math.max(2.4, cell * 0.24), '#8fd8e8');
  for (const vent of chamber.vents) {
    if (charted(vent.x, vent.y)) dot(vent.x, vent.y, Math.max(2.2, cell * 0.2), '#bdf3ff');
  }
  for (const key of chamber.keys) {
    if (!key.taken && charted(key.x, key.y)) dot(key.x, key.y, Math.max(2.6, cell * 0.26), '#ffd75e');
  }
  for (const current of chamber.currents) {
    if (charted(current.ax, current.ay)) dot(current.ax, current.ay, Math.max(2.4, cell * 0.24), '#4de3ff');
    if (charted(current.bx, current.by)) dot(current.bx, current.by, Math.max(2.4, cell * 0.24), '#4de3ff');
  }
  for (const gate of chamber.gates) {
    if (!gate.open && charted(gate.x, gate.y)) dot(gate.x, gate.y, Math.max(2.4, cell * 0.24), '#ff9d5c');
  }
  if (charted(chamber.exit.x, chamber.exit.y)) {
    const pulse = 0.3 + 0.1 * Math.sin(now * 4);
    dot(chamber.exit.x, chamber.exit.y, Math.max(3, cell * pulse), '#ffd75e');
  }

  // The diver: halo + bright core.
  const px = ox + state.player.x * cell;
  const py = oy + state.player.y * cell;
  const halo = ctx.createRadialGradient(px, py, 0, px, py, cell * 1.5);
  halo.addColorStop(0, 'rgba(255,240,190,0.5)');
  halo.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(px, py, cell * 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff6d8';
  ctx.strokeStyle = '#b8860b';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3, cell * 0.3), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(120,200,220,0.35)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(rect.x + 0.75, rect.y + 0.75, rect.w - 1.5, rect.h - 1.5);

  return Math.round((state.exploredCount / (maze.cols * maze.rows)) * 100);
}
