// SPDX-License-Identifier: MIT
// audio.js — every TIDEWALL sound is generated with WebAudio; no audio files.
//
// Splashing steps, the brass key's chime, a gate's iron clunk, bubble-vent
// fizz, the whirlpool whoosh, an exit fanfare and a looping wash of water
// (filtered noise under a slow swell) for ambience. The context is created
// lazily on the first user gesture, as browsers require, and M or the
// on-screen button mutes everything.

export class TideAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.ambientNodes = null;
    this.lastVentAt = 0;
  }

  /** Create/resume the context; call from any click or key press. */
  ensure() {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(this.ctx.destination);
      this.startAmbient();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  startAmbient() {
    // Looping brown-ish noise through a lowpass whose cutoff breathes on a
    // slow LFO: the sound of water moving through stone halls.
    const ctx = this.ctx;
    const seconds = 4;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    lfo.start();
    this.ambientNodes = { source, lfo };
  }

  tone(freq, { type = 'sine', at = 0, dur = 0.18, vol = 0.2, slideTo = null } = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  noiseBurst({ at = 0, dur = 0.15, vol = 0.15, freq = 900, q = 0.8 } = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + at;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(start);
  }

  step(wading) {
    // Dry stone: a soft tap. Floodwater: a splash.
    if (wading) this.noiseBurst({ dur: 0.16, vol: 0.1, freq: 700 + Math.random() * 300 });
    else this.noiseBurst({ dur: 0.05, vol: 0.035, freq: 1800, q: 2 });
  }

  keyPickup() {
    this.tone(1318, { type: 'triangle', dur: 0.22, vol: 0.18 });
    this.tone(1975, { type: 'triangle', at: 0.07, dur: 0.3, vol: 0.16 });
  }

  gateOpen() {
    this.noiseBurst({ dur: 0.3, vol: 0.2, freq: 240, q: 1.4 });
    this.tone(196, { type: 'square', dur: 0.35, vol: 0.08, slideTo: 98 });
    this.tone(784, { type: 'triangle', at: 0.16, dur: 0.25, vol: 0.14 });
  }

  lockedRattle() {
    this.noiseBurst({ dur: 0.08, vol: 0.12, freq: 1400, q: 4 });
    this.noiseBurst({ at: 0.09, dur: 0.08, vol: 0.1, freq: 1100, q: 4 });
  }

  ventBubbles() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastVentAt < 0.22) return;
    this.lastVentAt = now;
    for (let i = 0; i < 3; i++) {
      this.tone(500 + Math.random() * 700, {
        at: i * 0.06, dur: 0.09, vol: 0.05, slideTo: 1100 + Math.random() * 600,
      });
    }
  }

  currentWhoosh() {
    this.noiseBurst({ dur: 0.55, vol: 0.22, freq: 500, q: 0.6 });
    this.tone(220, { type: 'sine', dur: 0.55, vol: 0.12, slideTo: 880 });
  }

  trapChoke() {
    this.noiseBurst({ dur: 0.35, vol: 0.2, freq: 350, q: 0.7 });
    this.tone(140, { type: 'sawtooth', dur: 0.3, vol: 0.07, slideTo: 70 });
  }

  lowAirWarning() {
    this.tone(880, { type: 'sine', dur: 0.14, vol: 0.1 });
    this.tone(880, { type: 'sine', at: 0.18, dur: 0.14, vol: 0.1 });
  }

  winFanfare() {
    const notes = [523, 659, 784, 1046, 1318];
    notes.forEach((freq, i) => {
      this.tone(freq, { type: 'triangle', at: i * 0.11, dur: 0.42, vol: 0.2 });
    });
    this.noiseBurst({ at: 0.1, dur: 0.7, vol: 0.06, freq: 2400, q: 0.5 });
  }

  drownSink() {
    this.tone(392, { type: 'sine', dur: 0.9, vol: 0.16, slideTo: 98 });
    this.noiseBurst({ dur: 0.8, vol: 0.1, freq: 400, q: 0.6 });
  }

  uiClick() {
    this.tone(660, { type: 'triangle', dur: 0.07, vol: 0.08 });
  }
}
