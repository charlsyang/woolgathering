// Core Web Audio engine: lazy browser unlock, master/music/ambient/sfx buses,
// warm open-air stereo reverb, stereo panning helpers, and optional external
// sample override support.

function createNoiseBuffer(ctx, seconds = 4) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    // Paul Kellet's pink noise filter for warm, organic wind & fluff textures
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
    }
    // Crossfade tail into head for a seamless click-free loop
    const fade = Math.min(4096, Math.floor(length * 0.05));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      out[length - fade + i] = out[length - fade + i] * (1 - t) + out[i] * t;
    }
  }
  return buffer;
}

function createMeadowImpulse(ctx, seconds = 2.6) {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Soft pre-swell + smooth exponential outdoor tail with gentle HF damping
      const attack = Math.min(1, i / (rate * 0.03));
      const decay = Math.pow(1 - t, 2.75);
      const n = Math.random() * 2 - 1;
      const alpha = 0.14 + 0.35 * (1 - t);
      lp += alpha * (n - lp);
      data[i] = lp * attack * decay * 0.42;
    }
  }
  return impulse;
}

// Minimal 1-sample silent WAV used as a fallback on iOS < 17 (which lacks
// navigator.audioSession) to switch the hardware audio session to Playback so
// Web Audio remains audible even when the physical silent switch is on.
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let iosSessionPrimed = false;

function activatePlaybackAudioSession() {
  if (typeof navigator !== 'undefined' && 'audioSession' in navigator) {
    try {
      if (navigator.audioSession.type !== 'playback') {
        navigator.audioSession.type = 'playback';
      }
      iosSessionPrimed = true;
      return;
    } catch { /* ignore */ }
  }
  if (iosSessionPrimed || typeof Audio === 'undefined') return;
  iosSessionPrimed = true;
  try {
    const el = new Audio(SILENT_WAV_DATA_URI);
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.play().catch(() => { iosSessionPrimed = false; });
  } catch {
    iosSessionPrimed = false;
  }
}

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.muted = false;
    this.started = false;
    this._needsGainRamp = true;
    this.volumes = {
      master: 0.78,
      music: 0.12,
      ambient: 0.30,
      cloud: 0.75,
      grass: 0.60,
      sheep: 0.30,
    };
    this.buses = null;
    this.noiseBuffer = null;
    this.listeners = new Set();
    this.modules = [];
  }

  onStateChange(fn) {
    this.listeners.add(fn);
    fn(this.getState());
    return () => this.listeners.delete(fn);
  }

  emitState() {
    const state = this.getState();
    for (const fn of this.listeners) fn(state);
  }

  getState() {
    return {
      ready: this.ready,
      muted: this.muted,
      active: this.ready && !this.muted && this.ctx?.state === 'running',
    };
  }

  registerModule(mod) {
    this.modules.push(mod);
    if (this.ready) mod.init(this);
    return mod;
  }

  isRunning() {
    return this.ready && this.ctx?.state === 'running';
  }

  _kickSilentBuffer() {
    if (!this.ctx) return;
    try {
      const buf = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch { /* ignore */ }
  }

  _onContextRunning() {
    if (!this.started) {
      this.started = true;
      this._needsGainRamp = false;
      this.applyMasterGain(0.65);
    } else if (this._needsGainRamp && !this.muted) {
      this._needsGainRamp = false;
      this.applyMasterGain(0.25);
    }
    for (const mod of this.modules) mod.onResume?.();
  }

  unlock() {
    // Must stay synchronous up through AudioContext creation, silent-buffer
    // kick, and ctx.resume() so iOS Safari honors the user gesture activation.
    activatePlaybackAudioSession();

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return Promise.resolve(false);
      this.ctx = new AudioCtx();
      this.buildGraph();
      this.ready = true;
      this.ctx.addEventListener?.('statechange', () => {
        if (this.ctx.state === 'running') {
          this._onContextRunning();
        } else {
          this._needsGainRamp = true;
        }
        this.emitState();
      });
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && this.started && !this.muted && this.ctx && this.ctx.state !== 'running') {
          this.ctx.resume().catch(() => { /* waits for next tap if blocked */ });
        }
      });
      for (const mod of this.modules) mod.init(this);
    }

    this._kickSilentBuffer();

    // Handle both 'suspended' and iOS Safari's 'interrupted' state.
    const needsResume = this.ctx.state !== 'running';
    const resumePromise = needsResume ? this.ctx.resume() : null;

    if (this.ctx.state === 'running') {
      this._onContextRunning();
      this.emitState();
      return Promise.resolve(true);
    }

    return resumePromise
      .then(() => {
        const running = this.ctx.state === 'running';
        if (running) this._onContextRunning();
        this.emitState();
        return running;
      })
      .catch(() => {
        this.emitState();
        return false;
      });
  }

  buildGraph() {
    const ctx = this.ctx;
    this.noiseBuffer = createNoiseBuffer(ctx, 5);

    const master = ctx.createGain();
    master.gain.value = 0.0001;

    // Warm golden-hour tonal polish + soft safety limiter
    const warmShelf = ctx.createBiquadFilter();
    warmShelf.type = 'highshelf';
    warmShelf.frequency.value = 4200;
    warmShelf.gain.value = -2.5;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 3.5;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.22;

    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.48;

    const convolver = ctx.createConvolver();
    convolver.buffer = createMeadowImpulse(ctx, 2.7);

    const reverbFilter = ctx.createBiquadFilter();
    reverbFilter.type = 'lowpass';
    reverbFilter.frequency.value = 2600;

    // Post-fader bus pairs: each channel scales both its dry & wet signal
    // together, so turning any individual slider to 0 completely silences it.
    const buses = { master, reverbSend };
    for (const name of ['music', 'ambient', 'cloud', 'grass', 'sheep']) {
      const dry = ctx.createGain();
      dry.gain.value = this.volumes[name];
      dry.connect(master);

      const wet = ctx.createGain();
      wet.gain.value = this.volumes[name];
      wet.connect(reverbSend);

      buses[name] = dry;
      buses[`${name}Reverb`] = wet;
    }

    reverbSend.connect(convolver);
    convolver.connect(reverbFilter);
    reverbFilter.connect(master);

    master.connect(warmShelf);
    warmShelf.connect(compressor);
    compressor.connect(ctx.destination);

    this.buses = buses;
  }

  applyMasterGain(ramp = 0.14) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const target = this.muted ? 0 : Math.max(0, this.volumes.master);
    const g = this.buses.master.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(target, now, Math.max(0.015, ramp * 0.35));
  }

  setVolume(bus, value) {
    const v = Math.max(0, Math.min(1.2, value));
    this.volumes[bus] = v;
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    if (bus === 'master') {
      this.applyMasterGain(0.08);
    } else if (this.buses[bus]) {
      this.buses[bus].gain.setTargetAtTime(v, now, 0.03);
      const revBus = this.buses[`${bus}Reverb`];
      if (revBus) revBus.gain.setTargetAtTime(v, now, 0.03);
    }
  }

  getVolume(bus) {
    return this.volumes[bus] ?? 0;
  }

  async toggleMute() {
    if (!this.isRunning()) {
      this.muted = false;
      await this.unlock();
      return;
    }
    this.muted = !this.muted;
    this.applyMasterGain(0.18);
    this.emitState();
  }

  setMuted(muted) {
    if (this.muted === muted) return;
    this.muted = muted;
    this.applyMasterGain(0.18);
    this.emitState();
  }

  createPanner(pan = 0) {
    const safe = Number.isFinite(pan) ? pan : 0;
    const clamped = Math.max(-0.9, Math.min(0.9, safe));
    if (typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamped;
      return p;
    }
    const g = this.ctx.createGain();
    return g;
  }

  // Helper to fetch & decode an optional external audio file cleanly later.
  async loadSample(url) {
    if (!this.ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await new Promise((resolve, reject) => {
        const p = this.ctx.decodeAudioData(arr, resolve, reject);
        if (p && typeof p.then === 'function') p.then(resolve, reject);
      });
    } catch {
      return null;
    }
  }

  update(dt, time) {
    if (!this.ready || this.ctx.state !== 'running') return;
    for (const mod of this.modules) {
      mod.update?.(dt, time);
    }
  }
}
