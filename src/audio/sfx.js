// Procedural tactile SFX for clouds & sheep, designed to blend into a healing
// golden-hour soundscape:
// - Soft cotton grab, continuous elastic stretch tension, bubbly recoil tear
// - Airy release sigh, cushioned meadow landing, in-key hatch sparkle + lamb baa
// - Occasional distant flock bleats (with optional real sample override support)

// Smooth perceptual distance attenuation tuned for the meadow (foreground ~10m .. upper hill ~55m+)
function distanceProfile(distance = 24) {
  const d = Number.isFinite(distance) ? Math.max(4, distance) : 24;
  // Always keep base >= 0 before Math.pow so close foreground drops (<12m) never produce NaN.
  // <=12m -> ~1.0..1.12; ~28m -> ~0.61; ~52m -> ~0.31; ~80m -> ~0.18
  const excess = Math.max(0, d - 12);
  const gain = d < 12
    ? 1 + (12 - d) * 0.015
    : 1 / (1 + Math.pow(excess / 22, 1.35));
  const far = Math.max(0, Math.min(1, excess / 48));
  const cutoff = 6200 - far * 4600; // air absorption softens highs with distance
  const wetMix = 0.18 + far * 0.55; // farther sounds sit deeper in open-air reverb
  return { gain, far, cutoff, wetMix };
}

export class WoolSfx {
  constructor(music) {
    this.engine = null;
    this.music = music;
    this.stretch = null;
    this.inflate = null;
    this.bleatSamples = [];
    this.grassStepSample = null;
    this.distantBleatTimer = 8.0;
  }

  init(engine) {
    this.engine = engine;
    this.buildStretchLoop();
    this.buildInflateLoop();
    // Preload bundled real recordings (gracefully falls back to procedural if unavailable)
    this.loadBleatSamples(['/audio/sheep-bleat.wav']);
    this.loadGrassStepSample('/audio/grass-step.wav');
  }

  async loadGrassStepSample(url) {
    if (!this.engine) return false;
    const buf = await this.engine.loadSample(url);
    if (buf) {
      this.grassStepSample = buf;
      return true;
    }
    return false;
  }

  // Optional: load recorded sheep bleat samples later without changing call sites
  async loadBleatSamples(urls) {
    if (!this.engine) return 0;
    const loaded = [];
    for (const url of urls) {
      const buf = await this.engine.loadSample(url);
      if (buf) loaded.push(buf);
    }
    this.bleatSamples = loaded;
    return loaded.length;
  }

  buildStretchLoop() {
    const ctx = this.engine.ctx;

    // Cottony air-pull noise layer
    const noise = ctx.createBufferSource();
    noise.buffer = this.engine.noiseBuffer;
    noise.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 520;
    noiseFilter.Q.value = 2.0;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.0001;

    // Subtle soft jelly/elastic tension tone
    const tone = ctx.createOscillator();
    tone.type = 'sine';
    tone.frequency.value = 185;

    const toneGain = ctx.createGain();
    toneGain.gain.value = 0.0001;

    const panner = this.engine.createPanner(0);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(panner);

    tone.connect(toneGain);
    toneGain.connect(panner);

    panner.connect(this.engine.buses.cloud);

    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    panner.connect(wet);
    wet.connect(this.engine.buses.cloudReverb);

    noise.start(0, 0.7);
    tone.start();

    this.stretch = { noiseFilter, noiseGain, tone, toneGain, panner };
  }

  buildInflateLoop() {
    const ctx = this.engine.ctx;

    const noise = ctx.createBufferSource();
    noise.buffer = this.engine.noiseBuffer;
    noise.loop = true;

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 340;
    noiseFilter.Q.value = 1.8;

    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.0001;

    const tone = ctx.createOscillator();
    tone.type = 'sine';
    tone.frequency.value = 165;

    const toneGain = ctx.createGain();
    toneGain.gain.value = 0.0001;

    const panner = this.engine.createPanner(0);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(panner);

    tone.connect(toneGain);
    toneGain.connect(panner);

    panner.connect(this.engine.buses.cloud);

    const wet = ctx.createGain();
    wet.gain.value = 0.36;
    panner.connect(wet);
    wet.connect(this.engine.buses.cloudReverb);

    noise.start(0, 1.4);
    tone.start();

    this.inflate = { noiseFilter, noiseGain, tone, toneGain, panner };
  }

  playSheepPress(pan = 0, distance = 24) {
    if (!this.engine?.ready) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const prof = distanceProfile(distance);
    const amp = prof.gain;
    if (amp < 0.03) return;

    const panner = this.engine.createPanner(pan);
    panner.connect(this.engine.buses.cloud);

    const n = ctx.createBufferSource();
    n.buffer = this.engine.noiseBuffer;
    const nf = ctx.createBiquadFilter();
    nf.type = 'lowpass';
    nf.frequency.setValueAtTime(540, now);
    nf.frequency.exponentialRampToValueAtTime(260, now + 0.12);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.11 * amp, now + 0.02);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    n.connect(nf); nf.connect(ng); ng.connect(panner);
    n.start(now, Math.random() * 2);
    n.stop(now + 0.16);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(205, now + 0.08);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(0.065 * amp, now + 0.016);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.10);
    osc.connect(og); og.connect(panner);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  updateSheepInflate(progress, pan = 0, distance = 24, active = false) {
    if (!this.engine?.ready || !this.inflate) return;
    const now = this.engine.ctx.currentTime;
    const inf = this.inflate;
    const u = active ? Math.max(0, Math.min(1, progress)) : 0;

    if (typeof inf.panner.pan !== 'undefined') {
      inf.panner.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, pan)), now, 0.05);
    }

    if (active && u > 0.01) {
      const prof = distanceProfile(distance);
      const amp = Math.max(0.15, prof.gain);
      const curve = u * u;
      inf.noiseFilter.frequency.setTargetAtTime(300 + u * 620, now, 0.05);
      inf.noiseGain.gain.setTargetAtTime((0.02 + curve * 0.13) * amp, now, 0.05);
      inf.tone.frequency.setTargetAtTime(160 + u * 185 + curve * 45, now, 0.05);
      inf.toneGain.gain.setTargetAtTime((0.008 + curve * 0.042) * amp, now, 0.05);
    } else {
      inf.noiseGain.gain.setTargetAtTime(0.0001, now, 0.06);
      inf.toneGain.gain.setTargetAtTime(0.0001, now, 0.06);
    }
  }

  playSheepCancel(pan = 0, distance = 24, progress = 0) {
    if (!this.engine?.ready) return;
    this.updateSheepInflate(0, pan, distance, false);
    if (progress < 0.16) return;

    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const prof = distanceProfile(distance);
    const amp = prof.gain * Math.min(1, progress * 1.15);
    if (amp < 0.02) return;

    const panner = this.engine.createPanner(pan);
    panner.connect(this.engine.buses.cloud);

    const n = ctx.createBufferSource();
    n.buffer = this.engine.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(560, now);
    f.frequency.exponentialRampToValueAtTime(240, now + 0.24);
    f.Q.value = 1.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.08 * amp, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    n.connect(f); f.connect(g); g.connect(panner);
    n.start(now, Math.random() * 2);
    n.stop(now + 0.28);
  }

  playSheepPop(pan = 0, distance = 24) {
    if (!this.engine?.ready) return;
    this.updateSheepInflate(0, pan, distance, false);

    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const prof = distanceProfile(distance);
    const amp = Math.max(0.22, prof.gain);

    const panner = this.engine.createPanner(pan);
    panner.connect(this.engine.buses.cloud);

    const wet = ctx.createGain();
    wet.gain.value = 0.45 + prof.far * 0.35;
    panner.connect(wet);
    wet.connect(this.engine.buses.cloudReverb);

    // 1. Velvety cotton-bubble poof pop
    const pop = ctx.createOscillator();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(260, now);
    pop.frequency.exponentialRampToValueAtTime(580, now + 0.048);
    pop.frequency.exponentialRampToValueAtTime(220, now + 0.15);
    const pf = ctx.createBiquadFilter();
    pf.type = 'lowpass';
    pf.frequency.value = Math.min(1300, prof.cutoff);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.0001, now);
    pg.gain.linearRampToValueAtTime(0.16 * amp, now + 0.012);
    pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
    pop.connect(pf); pf.connect(pg); pg.connect(panner);
    pop.start(now);
    pop.stop(now + 0.19);

    // 2. Soft low pillow bloom
    const bloom = ctx.createOscillator();
    bloom.type = 'sine';
    bloom.frequency.setValueAtTime(145, now);
    bloom.frequency.exponentialRampToValueAtTime(86, now + 0.16);
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, now);
    bg.gain.linearRampToValueAtTime(0.11 * amp, now + 0.018);
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    bloom.connect(bg); bg.connect(panner);
    bloom.start(now);
    bloom.stop(now + 0.24);

    // 3. Billowing cloud-scatter whoosh & dissolving breeze wisps
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.engine.noiseBuffer;
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(1120, now);
    wf.frequency.exponentialRampToValueAtTime(340, now + 0.56);
    wf.Q.value = 1.15;
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.0001, now);
    wg.gain.linearRampToValueAtTime(0.26 * amp, now + 0.025);
    wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
    whoosh.connect(wf); wf.connect(wg); wg.connect(panner);
    whoosh.start(now, Math.random() * 2);
    whoosh.stop(now + 0.65);

    // 4. Staggered delicate mini-puff wisps as the smaller cloud parts disperse
    const delays = [0.06, 0.14, 0.23];
    delays.forEach((d, idx) => {
      const t0 = now + d;
      const w = ctx.createBufferSource();
      w.buffer = this.engine.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(860 - idx * 120, t0);
      f.frequency.exponentialRampToValueAtTime(420 - idx * 60, t0 + 0.28);
      f.Q.value = 2.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime((0.065 - idx * 0.014) * amp, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.30);
      w.connect(f); f.connect(g); g.connect(panner);
      w.start(t0, Math.random() * 2);
      w.stop(t0 + 0.32);
    });
  }

  updateStretch(tension, pan = 0, active = false) {
    if (!this.engine?.ready || !this.stretch) return;
    const now = this.engine.ctx.currentTime;
    const s = this.stretch;
    const t = active ? Math.max(0, Math.min(1, tension)) : 0;

    if (typeof s.panner.pan !== 'undefined') {
      s.panner.pan.setTargetAtTime(Math.max(-0.85, Math.min(0.85, pan)), now, 0.05);
    }

    if (t > 0.02) {
      const curve = t * t;
      s.noiseFilter.frequency.setTargetAtTime(420 + t * 880, now, 0.05);
      s.noiseGain.gain.setTargetAtTime(0.025 + curve * 0.14, now, 0.05);
      s.tone.frequency.setTargetAtTime(175 + t * 145, now, 0.06);
      s.toneGain.gain.setTargetAtTime(0.006 + curve * 0.038, now, 0.05);
    } else {
      s.noiseGain.gain.setTargetAtTime(0.0001, now, 0.06);
      s.toneGain.gain.setTargetAtTime(0.0001, now, 0.06);
    }
  }

  playGrab(pan = 0) {
    if (!this.engine?.ready) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const panner = this.engine.createPanner(pan);
    panner.connect(this.engine.buses.cloud);

    // Pillowy cotton contact puff
    const n = ctx.createBufferSource();
    n.buffer = this.engine.noiseBuffer;
    const nf = ctx.createBiquadFilter();
    nf.type = 'lowpass';
    nf.frequency.setValueAtTime(620, now);
    nf.frequency.exponentialRampToValueAtTime(280, now + 0.14);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, now);
    ng.gain.linearRampToValueAtTime(0.16, now + 0.025);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    n.connect(nf); nf.connect(ng); ng.connect(panner);
    n.start(now, Math.random() * 2);
    n.stop(now + 0.18);

    // Gentle muted pillow nudge
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(195, now + 0.085);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, now);
    og.gain.linearRampToValueAtTime(0.08, now + 0.018);
    og.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(og); og.connect(panner);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  playTear(pan = 0) {
    if (!this.engine?.ready) return;
    // Silence stretch loop right as the bridge snaps
    this.updateStretch(0, pan, false);

    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const panner = this.engine.createPanner(pan);
    panner.connect(this.engine.buses.cloud);

    const wet = ctx.createGain();
    wet.gain.value = 0.42;
    panner.connect(wet);
    wet.connect(this.engine.buses.cloudReverb);

    // 1. Soft bubbly elastic pop (cotton-jelly snap)
    const pop = ctx.createOscillator();
    pop.type = 'triangle';
    pop.frequency.setValueAtTime(240, now);
    pop.frequency.exponentialRampToValueAtTime(510, now + 0.055);
    pop.frequency.exponentialRampToValueAtTime(300, now + 0.16);
    const popFilter = ctx.createBiquadFilter();
    popFilter.type = 'lowpass';
    popFilter.frequency.value = 1100;
    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.0001, now);
    popGain.gain.linearRampToValueAtTime(0.14, now + 0.014);
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    pop.connect(popFilter); popFilter.connect(popGain); popGain.connect(panner);
    pop.start(now);
    pop.stop(now + 0.2);

    // 2. Parent cloud bouncy low-end spring recoil
    const recoil = ctx.createOscillator();
    recoil.type = 'sine';
    recoil.frequency.setValueAtTime(125, now + 0.02);
    recoil.frequency.exponentialRampToValueAtTime(76, now + 0.13);
    recoil.frequency.exponentialRampToValueAtTime(98, now + 0.26);
    const recGain = ctx.createGain();
    recGain.gain.setValueAtTime(0.0001, now + 0.02);
    recGain.gain.linearRampToValueAtTime(0.12, now + 0.045);
    recGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
    recoil.connect(recGain); recGain.connect(panner);
    recoil.start(now + 0.02);
    recoil.stop(now + 0.32);

    // 3. Fluffy airy whoosh tail
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.engine.noiseBuffer;
    const wf = ctx.createBiquadFilter();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(1050, now);
    wf.frequency.exponentialRampToValueAtTime(380, now + 0.34);
    wf.Q.value = 1.3;
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.0001, now);
    wg.gain.linearRampToValueAtTime(0.24, now + 0.03);
    wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
    whoosh.connect(wf); wf.connect(wg); wg.connect(panner);
    whoosh.start(now, Math.random() * 2);
    whoosh.stop(now + 0.38);
  }

  playRelease(pan = 0) {
    if (!this.engine?.ready) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const panner = this.engine.createPanner(pan);
    panner.connect(this.engine.buses.cloud);

    const n = ctx.createBufferSource();
    n.buffer = this.engine.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(740, now);
    f.frequency.exponentialRampToValueAtTime(320, now + 0.28);
    f.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.095, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
    n.connect(f); f.connect(g); g.connect(panner);
    n.start(now, Math.random() * 2);
    n.stop(now + 0.32);
  }

  playGrassStep(pan = 0, gain = 0.55, rate = 1.0, distance = 24) {
    if (!this.engine?.ready || !this.grassStepSample) return false;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const prof = distanceProfile(distance);
    const level = gain * prof.gain;
    if (level < 0.015) return true;

    const panner = this.engine.createPanner(pan);
    const dry = ctx.createGain();
    dry.gain.value = 1 - prof.far * 0.35;
    panner.connect(dry);
    dry.connect(this.engine.buses.grass);

    const wet = ctx.createGain();
    wet.gain.value = prof.wetMix;
    panner.connect(wet);
    wet.connect(this.engine.buses.grassReverb);

    const src = ctx.createBufferSource();
    src.buffer = this.grassStepSample;
    src.playbackRate.value = rate * (0.94 + Math.random() * 0.12);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = Math.min(5400, prof.cutoff);

    const g = ctx.createGain();
    g.gain.value = level;

    src.connect(lp);
    lp.connect(g);
    g.connect(panner);
    src.start(now);
    return true;
  }

  playLand(pan = 0, impact = 1.0, distance = 24) {
    if (!this.engine?.ready) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const prof = distanceProfile(distance);
    const amp = Math.max(0.45, Math.min(1.2, impact)) * prof.gain;
    if (amp < 0.02) return;

    const panner = this.engine.createPanner(pan);
    const dry = ctx.createGain();
    dry.gain.value = 1 - prof.far * 0.35;
    panner.connect(dry);
    dry.connect(this.engine.buses.grass);

    const wet = ctx.createGain();
    wet.gain.value = prof.wetMix;
    panner.connect(wet);
    wet.connect(this.engine.buses.grassReverb);

    // Soft cushioned meadow thump
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(128, now);
    thump.frequency.exponentialRampToValueAtTime(52, now + 0.14);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, now);
    tg.gain.linearRampToValueAtTime(0.14 * amp, now + 0.012);
    tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    thump.connect(tg); tg.connect(panner);
    thump.start(now);
    thump.stop(now + 0.2);

    // Use real grass-step recording when loaded, falling back to procedural rustle
    if (this.playGrassStep(pan, 0.72 * Math.max(0.45, Math.min(1.2, impact)), 0.96, distance)) return;

    const grass = ctx.createBufferSource();
    grass.buffer = this.engine.noiseBuffer;
    const gf = ctx.createBiquadFilter();
    gf.type = 'bandpass';
    gf.frequency.setValueAtTime(1850 - prof.far * 700, now);
    gf.frequency.exponentialRampToValueAtTime(980 - prof.far * 350, now + 0.18);
    gf.Q.value = 1.1;
    const gg = ctx.createGain();
    gg.gain.setValueAtTime(0.0001, now);
    gg.gain.linearRampToValueAtTime(0.14 * amp, now + 0.02);
    gg.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    grass.connect(gf); gf.connect(gg); gg.connect(panner);
    grass.start(now, Math.random() * 2);
    grass.stop(now + 0.23);
  }

  playHatchLand(pan = 0, distance = 24) {
    if (!this.engine?.ready) return;
    // Much lighter, delicate hoof touchdown after the hatch hop
    if (!this.playGrassStep(pan, 0.24, 1.12, distance)) {
      this.playLand(pan, 0.28, distance);
    }
  }

  playHatch(pan = 0, distance = 24) {
    if (!this.engine?.ready) return;
    // Soft baby-lamb baa right as the head & legs pop out, spatially attenuated by distance
    setTimeout(() => {
      if (this.engine?.ready && !this.engine.muted) {
        this.playBleat({ pan, distance, baby: true });
      }
    }, 150);
  }

  playRegrow(pan = 0) {
    if (!this.engine?.ready) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const panner = this.engine.createPanner(pan);

    const n = ctx.createBufferSource();
    n.buffer = this.engine.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(340, now);
    f.frequency.exponentialRampToValueAtTime(640, now + 0.28);
    f.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.04, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    n.connect(f); f.connect(g); g.connect(panner);
    panner.connect(this.engine.buses.cloud);
    n.start(now, Math.random() * 2);
    n.stop(now + 0.36);
  }

  playSheepPetRub(pan = 0, distance = 24, intensity = 0.6) {
    if (!this.engine?.ready) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const prof = distanceProfile(distance);
    const amp = prof.gain * Math.max(0.25, Math.min(1, intensity));
    if (amp < 0.02) return;

    const panner = this.engine.createPanner(pan);
    panner.connect(this.engine.buses.cloud);

    const n = ctx.createBufferSource();
    n.buffer = this.engine.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    const baseF = 440 + Math.random() * 240;
    f.frequency.setValueAtTime(baseF, now);
    f.frequency.exponentialRampToValueAtTime(baseF * 0.72, now + 0.09);
    f.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.048 * amp, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.10);
    n.connect(f); f.connect(g); g.connect(panner);
    n.start(now, Math.random() * 2);
    n.stop(now + 0.11);
  }

  playSheepPetBleat(pan = 0, distance = 24) {
    this.playBleat({ pan, distance, happy: true });
  }

  playBleat({ pan = 0, distance = 35, baby = false, happy = false } = {}) {
    if (!this.engine?.ready) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime + 0.01;
    const prof = distanceProfile(distance);
    const gainScale = (baby ? 1.0 : happy ? 0.92 : 0.72) * prof.gain;
    if (gainScale < 0.03) return;

    const panner = this.engine.createPanner(pan);
    const distLP = ctx.createBiquadFilter();
    distLP.type = 'lowpass';
    distLP.frequency.value = Math.min(3400, prof.cutoff * 0.65 + 450);

    const dry = ctx.createGain();
    dry.gain.value = (1 - prof.far * 0.45) * gainScale;
    const wet = ctx.createGain();
    wet.gain.value = (0.25 + prof.far * 0.60) * gainScale;

    distLP.connect(panner);
    panner.connect(dry);
    dry.connect(this.engine.buses.sheep);
    panner.connect(wet);
    wet.connect(this.engine.buses.sheepReverb);

    // Play real sheep bleat recording when available
    if (this.bleatSamples.length > 0) {
      const buf = this.bleatSamples[Math.floor(Math.random() * this.bleatSamples.length)];
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = (baby ? 1.14 : happy ? 1.04 : 0.94) + Math.random() * 0.12;
      const g = ctx.createGain();
      g.gain.value = baby ? 0.38 : happy ? 0.34 : 0.28;
      src.connect(g);
      g.connect(distLP);
      src.start(now);
      return;
    }

    // Procedural formant-shaped sheep bleat (soft & cozy, never harsh)
    const dur = baby ? (0.32 + Math.random() * 0.12) : happy ? (0.36 + Math.random() * 0.14) : (0.48 + Math.random() * 0.22);
    const f0 = baby ? (365 + Math.random() * 55) : happy ? (285 + Math.random() * 55) : (215 + Math.random() * 55);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f0 * 0.88, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 1.07, now + dur * 0.25);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.92, now + dur);

    // Characteristic gentle sheep tremor (FM + AM around 14-18 Hz)
    const vib = ctx.createOscillator();
    vib.frequency.value = baby ? 17.5 : 14.2;
    const vibFM = ctx.createGain();
    vibFM.gain.value = f0 * 0.032;
    vib.connect(vibFM);
    vibFM.connect(osc.frequency);

    const ampMod = ctx.createGain();
    ampMod.gain.value = 0.82;
    const vibAM = ctx.createGain();
    vibAM.gain.value = 0.18;
    vib.connect(vibAM);
    vibAM.connect(ampMod.gain);

    // Two vocal-tract formants ("b-aaa / m-eh")
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(baby ? 880 : 640, now);
    f1.frequency.linearRampToValueAtTime(baby ? 1020 : 740, now + dur * 0.35);
    f1.Q.value = 4.2;

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.value = baby ? 1720 : 1280;
    f2.Q.value = 5.0;

    const g1 = ctx.createGain();
    g1.gain.value = 0.22;
    const g2 = ctx.createGain();
    g2.gain.value = 0.11;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.42, now + 0.045);
    env.gain.linearRampToValueAtTime(0.36, now + dur * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(f1); f1.connect(g1); g1.connect(ampMod);
    osc.connect(f2); f2.connect(g2); g2.connect(ampMod);
    ampMod.connect(env);
    env.connect(distLP);

    osc.start(now);
    vib.start(now);
    osc.stop(now + dur + 0.04);
    vib.stop(now + dur + 0.04);
  }

  // Called once per frame from main loop to let grazing sheep bleat occasionally
  updateFlockAmbience(dt, sheep, projectSpatial) {
    if (!this.engine?.ready || !sheep?.length) return;
    this.distantBleatTimer -= dt;
    if (this.distantBleatTimer > 0) return;
    this.distantBleatTimer = 11 + Math.random() * 15;

    // Pick a visible near/mid hillside sheep
    const candidates = sheep.filter((s) => !s.leaving && s.state !== 'hatch' && s.state !== 'inflating' && s.state !== 'deflating' && !(s.pet > 0.1) && !s.flock.far);
    if (!candidates.length) return;
    const s = candidates[Math.floor(Math.random() * candidates.length)];
    const { pan, dist } = projectSpatial(s.x, s.root.position.y, s.z);
    this.playBleat({ pan, distance: dist, baby: false });
  }
}
