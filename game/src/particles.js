// SPDX-License-Identifier: MIT
// particles.js — bubbles, splashes and gold sparks for TIDEWALL.
//
// One tiny pool of particles in cell coordinates. Spawners describe the
// moments that matter (a key taken, a gate swinging, the exit bursting,
// bubbles streaming from a vent or the diver's helmet); update integrates
// them, render draws them. No images, just circles with gravity or buoyancy.

export function makeParticlePool() {
  return [];
}

function spawn(pool, particle) {
  if (pool.length < 420) pool.push(particle);
}

/** Gold sparks bursting outward — key pickup, gate opening, exit win. */
export function burstSparks(pool, x, y, count = 26, colour = '#ffd75e') {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.8 + Math.random() * 2.4;
    spawn(pool, {
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.7,
      life: 0.55 + Math.random() * 0.6,
      age: 0,
      size: 0.035 + Math.random() * 0.05,
      colour,
      buoyancy: -2.6, // sparks fall
      drag: 1.6,
    });
  }
}

/** Pale bubbles drifting up — vents, the diver's helmet, whirlpools. */
export function streamBubbles(pool, x, y, count = 3, spread = 0.16) {
  for (let i = 0; i < count; i++) {
    spawn(pool, {
      x: x + (Math.random() - 0.5) * spread * 2,
      y: y + (Math.random() - 0.5) * spread,
      vx: (Math.random() - 0.5) * 0.35,
      vy: -0.5 - Math.random() * 0.8,
      life: 0.7 + Math.random() * 0.9,
      age: 0,
      size: 0.03 + Math.random() * 0.055,
      colour: 'rgba(190,240,255,0.85)',
      buoyancy: 1.4, // bubbles rise
      drag: 0.6,
      ring: true,
    });
  }
}

/** Blue-white splash droplets where feet hit floodwater. */
export function splash(pool, x, y, count = 7) {
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.7;
    const speed = 0.7 + Math.random() * 1.3;
    spawn(pool, {
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.32 + Math.random() * 0.3,
      age: 0,
      size: 0.03 + Math.random() * 0.04,
      colour: 'rgba(150,225,250,0.9)',
      buoyancy: -4.2,
      drag: 0.4,
    });
  }
}

/** Murky silt puff when a trap springs. */
export function siltPuff(pool, x, y, count = 18) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.3 + Math.random() * 0.9;
    spawn(pool, {
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.25,
      life: 0.7 + Math.random() * 0.7,
      age: 0,
      size: 0.06 + Math.random() * 0.09,
      colour: 'rgba(120,105,70,0.55)',
      buoyancy: 0.25,
      drag: 2.2,
    });
  }
}

export function updateParticles(pool, dt) {
  for (let i = pool.length - 1; i >= 0; i--) {
    const p = pool[i];
    p.age += dt;
    if (p.age >= p.life) {
      pool.splice(i, 1);
      continue;
    }
    p.vy -= p.buoyancy * dt;
    const drag = Math.max(0, 1 - p.drag * dt);
    p.vx *= drag;
    p.vy *= drag;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

export function drawParticles(ctx, pool, toPx) {
  for (const p of pool) {
    const fade = 1 - p.age / p.life;
    const { x, y, scale } = toPx(p.x, p.y);
    const r = Math.max(1, p.size * scale);
    ctx.globalAlpha = Math.min(1, fade * 1.4);
    if (p.ring) {
      ctx.strokeStyle = p.colour;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
