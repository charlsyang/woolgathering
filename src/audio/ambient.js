// Procedural golden-hour meadow ambience:
// - Stereo wind synced to the same gust wave equation driving the grass shader
// - Soft grass-blade rustle shimmer riding on top of gust peaks
// - Occasional distant, reverbed hillside birdsong

import { WIND_DIR } from '../config.js';
import { smooth } from '../utils/random.js';

function fract(x) {
  return x - Math.floor(x);
}

function hash12(x, y) {
  let px = fract(x * 0.1031);
  let py = fract(y * 0.1031);
  let pz = fract(x * 0.1031);
  const d = px * (py + 33.33) + py * (pz + 33.33) + pz * (px + 33.33);
  px += d; py += d; pz += d;
  return fract((px + py) * pz);
}

function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash12(ix, iy);
  const b = hash12(ix + 1, iy);
  const c = hash12(ix, iy + 1);
  const d = hash12(ix + 1, iy + 1);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

// Mirrors gustAt() in src/shaders/common.glsl so audio swells match visual grass waves
function sampleGust(px, pz, t) {
  const wx = WIND_DIR.x, wy = WIND_DIR.y;
  const sx = -wy, sy = wx;
  const along = px * wx + pz * wy;
  const across = px * sx + pz * sy;
  const warp = vnoise(across * 0.035, t * 0.04) * 9.0;
  const ph = (along - t * 3.6 + warp) / 21.0;
  const f = fract(ph);
  const dist = Math.min(f, 1 - f) * 21.0;
  const front = 1 - smooth(0.6, 5.5, dist);
  const region = 0.3 + 0.7 * smooth(0.2, 0.75, vnoise(across * 0.03 + 7.0, along * 0.012 - t * 0.07));
  const dx = wx + sx * 0.45, dy = wy + sy * 0.45;
  const dl = Math.hypot(dx, dy);
  const ph2 = ((px * (dx / dl) + pz * (dy / dl)) - t * 2.7) / 13.0;
  const f2 = fract(ph2 + 0.37);
  const front2 = (1 - smooth(0.4, 3.5, Math.min(f2, 1 - f2) * 13.0)) * 0.45;
  const ripple = vnoise(along * 0.22 - t * 2.4, across * 0.09);
  return Math.max(0, Math.min(1, front * region + front2 * region + ripple * 0.18));
}

export class MeadowAmbient {
  constructor() {
    this.engine = null;
    this.channels = [];
    this.birdTimer = 5.5;
  }

  init(engine) {
    this.engine = engine;
    const ctx = engine.ctx;

    // Two stereo wind voices positioned left & right across the foreground meadow
    const specs = [
      { pan: -0.62, x: -13, z: -18, offset: 0.0 },
      { pan: 0.62, x: 13, z: -18, offset: 1.9 },
    ];

    for (const sp of specs) {
      const src = ctx.createBufferSource();
      src.buffer = engine.noiseBuffer;
      src.loop = true;

      // Warm low-mid air breeze
      const airFilter = ctx.createBiquadFilter();
      airFilter.type = 'bandpass';
      airFilter.frequency.value = 260;
      airFilter.Q.value = 0.75;

      const airGain = ctx.createGain();
      airGain.gain.value = 0.12;

      // Soft high-band grass whisper that shimmers during gusts
      const grassFilter = ctx.createBiquadFilter();
      grassFilter.type = 'bandpass';
      grassFilter.frequency.value = 1450;
      grassFilter.Q.value = 1.15;

      const grassGain = ctx.createGain();
      grassGain.gain.value = 0.025;

      const panner = engine.createPanner(sp.pan);

      src.connect(airFilter);
      airFilter.connect(airGain);
      airGain.connect(panner);

      src.connect(grassFilter);
      grassFilter.connect(grassGain);
      grassGain.connect(panner);

      panner.connect(engine.buses.ambient);
      // Light touch of reverb to blend breeze into open sky
      const rev = ctx.createGain();
      rev.gain.value = 0.15;
      panner.connect(rev);
      rev.connect(engine.buses.ambientReverb);

      src.start(0, sp.offset);
      this.channels.push({ ...sp, airFilter, airGain, grassFilter, grassGain, smoothed: 0.25 });
    }
  }

  update(dt, time) {
    if (!this.engine || !this.channels.length) return;
    const now = this.engine.ctx.currentTime;

    for (const ch of this.channels) {
      const raw = sampleGust(ch.x, ch.z, time);
      ch.smoothed += (raw - ch.smoothed) * Math.min(1, dt * 2.4);
      const g = ch.smoothed;

      // Gentle breathing breeze + silky grass wave
      ch.airFilter.frequency.setTargetAtTime(210 + g * 340, now, 0.16);
      ch.airGain.gain.setTargetAtTime(0.11 + g * 0.19, now, 0.18);

      ch.grassFilter.frequency.setTargetAtTime(1150 + g * 1350, now, 0.14);
      ch.grassGain.gain.setTargetAtTime(0.014 + g * g * 0.095, now, 0.15);
    }

    // Occasional distant hillside birdsong (very gentle, spacious, unhurried)
    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = 9 + Math.random() * 14;
      this.playDistantBird();
    }
  }

  playDistantBird() {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime + 0.05;
    const pan = (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.5);
    const panner = this.engine.createPanner(pan);

    const out = ctx.createGain();
    out.gain.value = 0.26;
    panner.connect(out);
    out.connect(this.engine.buses.ambient);

    const wet = ctx.createGain();
    wet.gain.value = 0.72;
    panner.connect(wet);
    wet.connect(this.engine.buses.ambientReverb);

    // 2 to 3 soft distant chirps in a warm pastoral register (F6-D7 range)
    const motifs = [
      [2793.8, 3135.9, 2637.0], // F6 -> G6 -> E6
      [2349.3, 2793.8],         // D6 -> F6
      [2093.0, 2637.0, 2349.3], // C6 -> E6 -> D6
      [3135.9, 2793.8],         // G6 -> F6
    ];
    const motif = motifs[Math.floor(Math.random() * motifs.length)];
    const pitchDrift = 0.96 + Math.random() * 0.08;

    let t = now;
    for (let i = 0; i < motif.length; i++) {
      const freq = motif[i] * pitchDrift;
      const dur = 0.11 + Math.random() * 0.09;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.94, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.03, t + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.98, t + dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.exponentialRampToValueAtTime(0.045, t + dur * 0.28);
      env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(env);
      env.connect(panner);
      osc.start(t);
      osc.stop(t + dur + 0.03);

      t += dur + 0.08 + Math.random() * 0.09;
    }
  }
}
