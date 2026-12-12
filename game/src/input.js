// SPDX-License-Identifier: MIT
// input.js — keyboard and mouse for TIDEWALL.
//
// Arrows/WASD move directly (diagonals allowed, buffered by simply reading
// the held-key set every frame, so turns answer the instant a key lands).
// The mouse plans a route: hovering shows a dotted path preview through the
// corridors, clicking sends the diver along it, and any movement key takes
// back manual control immediately. Pathfinding respects locked gates —
// unless the diver carries a key, in which case the route may pass through
// and the gate swings open on arrival.

import { edgeKey, findPath } from './maze-gen.js';

const KEY_VECTORS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export class InputController {
  /**
   * callbacks: onGesture() any click/key (unlock audio), onClick(x, y)
   * canvas-pixel click, onAction(code) for non-movement keys (Enter, M,
   * digits, R, P, Escape...).
   */
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.held = new Set();
    this.mouse = { x: -1, y: -1, inside: false };

    window.addEventListener('keydown', (event) => {
      callbacks.onGesture();
      if (KEY_VECTORS[event.code]) {
        this.held.add(event.code);
        event.preventDefault();
      } else if (!event.repeat) {
        callbacks.onAction(event.code);
      }
    });
    window.addEventListener('keyup', (event) => {
      this.held.delete(event.code);
    });
    window.addEventListener('blur', () => this.held.clear());

    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouse.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
      this.mouse.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
      this.mouse.inside = true;
    });
    canvas.addEventListener('mouseleave', () => {
      this.mouse.inside = false;
    });
    canvas.addEventListener('click', (event) => {
      callbacks.onGesture();
      const rect = canvas.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
      const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
      callbacks.onClick(x, y);
    });
  }

  /** Desired move direction from held keys, normalised-ish, or zero. */
  wishVector() {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const vector = KEY_VECTORS[code];
      if (vector) {
        x += vector[0];
        y += vector[1];
      }
    }
    const length = Math.hypot(x, y);
    if (length === 0) return { x: 0, y: 0 };
    return { x: x / length, y: y / length };
  }

  get anyMoveKeyHeld() {
    return this.held.size > 0;
  }
}

/**
 * Plan a corridor route from the diver to cell (tx, ty). Locked gates block
 * the plan unless the diver holds a key to open them on the way.
 * Returns a list of cells (starting at the diver's cell) or null.
 */
export function planPath(state, tx, ty) {
  const { chamber } = state;
  const sx = Math.floor(state.player.x);
  const sy = Math.floor(state.player.y);
  if (tx < 0 || ty < 0 || tx >= chamber.maze.cols || ty >= chamber.maze.rows) return null;
  const locked = chamber.gates.filter((g) => !g.open);
  const blocked = new Set(locked.map((g) => edgeKey(g.x, g.y, g.dir)));
  const direct = findPath(chamber.maze, sx, sy, tx, ty, blocked);
  if (direct) return direct;
  if (state.keysHeld > 0 && locked.length > 0) {
    return findPath(chamber.maze, sx, sy, tx, ty, null);
  }
  return null;
}

/**
 * A click-to-move follower: walks the planned cells centre to centre.
 * wishFor(state) returns the move direction for this frame, or null when
 * the route is finished (or was never set).
 */
export class PathFollower {
  constructor() {
    this.path = null;
    this.index = 0;
  }

  follow(path) {
    this.path = path;
    this.index = path && path.length > 1 ? 1 : 0;
    this.target = path && path.length > 0 ? path[path.length - 1] : null;
  }

  cancel() {
    this.path = null;
    this.index = 0;
  }

  get active() {
    return this.path !== null && this.index < this.path.length;
  }

  wishFor(state) {
    if (!this.active) return null;
    let target = this.path[this.index];
    let dx = target.x + 0.5 - state.player.x;
    let dy = target.y + 0.5 - state.player.y;
    if (Math.hypot(dx, dy) < 0.16) {
      this.index++;
      if (!this.active) {
        this.path = null;
        return null;
      }
      target = this.path[this.index];
      dx = target.x + 0.5 - state.player.x;
      dy = target.y + 0.5 - state.player.y;
    }
    const length = Math.hypot(dx, dy) || 1;
    return { x: dx / length, y: dy / length };
  }

  /** Remaining cells, for drawing the route line. */
  remaining() {
    if (!this.path) return null;
    return this.path.slice(Math.max(0, this.index - 1));
  }
}
