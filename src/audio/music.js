// Healing Ghibli / pastoral golden-hour generative music engine:
// - Warm breathing pad cycling slowly through nostalgic IVmaj9 -> V6/9 -> iii7 -> vi9 -> Imaj9 harmony
// - Felt-piano / nylon-harp arpeggios & unhurried lyrical phrases
// - Occasional distant airy flute/ocarina sigh
// - Exposes current chord tones so cloud/sheep SFX always harmonize in key

function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

// Key of F Major — golden-hour pastoral progression (MIDI note numbers)
const CHORDS = [
  { name: 'Bbmaj9', pad: [46, 53, 57, 60, 62], harp: [58, 62, 65, 69, 72, 74], melody: [74, 72, 69, 77, 79] },
  { name: 'C6/9',   pad: [48, 55, 57, 62, 64], harp: [60, 64, 67, 69, 74, 76], melody: [76, 74, 72, 79, 81] },
  { name: 'Am7',    pad: [45, 52, 55, 60, 62], harp: [57, 60, 64, 67, 72, 76], melody: [72, 74, 76, 79, 76] },
  { name: 'Dm9',    pad: [50, 57, 60, 64, 65], harp: [62, 65, 69, 72, 76, 77], melody: [77, 76, 74, 72, 69] },
  { name: 'Gm9',    pad: [43, 50, 53, 57, 58], harp: [55, 58, 62, 65, 69, 74], melody: [74, 72, 70, 69, 74] },
  { name: 'C9sus4', pad: [48, 53, 55, 58, 62], harp: [60, 65, 67, 70, 74, 77], melody: [77, 74, 72, 70, 72] },
  { name: 'Fmaj9',  pad: [41, 48, 55, 57, 64], harp: [53, 57, 60, 64, 67, 72], melody: [72, 74, 77, 81, 79] },
  { name: 'Fmaj7/A',pad: [45, 53, 60, 64, 67], harp: [57, 60, 64, 69, 72, 76], melody: [76, 74, 72, 69, 72] },
];

export const MUSIC_TRACKS = [
  { id: 'flute', label: 'Flute', url: '/audio/music-flute.mp3', headTrim: 0.55, tailTrim: 2.1, crossfade: 6.5 },
  { id: 'harp', label: 'Harp', url: '/audio/music-harp.mp3', headTrim: 0.0, tailTrim: 4.8, crossfade: 5.5 },
  { id: 'procedural', label: 'Synth', url: null },
];

export class PastoralMusic {
  constructor() {
    this.engine = null;
    this.chordIndex = 0;
    this.chordTimer = 0.2;
    this.arpTimer = 1.1;
    this.arpStep = 0;
    this.phraseTimer = 4.2;
    this.fluteTimer = 11.0;
    this.trackId = 'flute';
    this.buffers = new Map();
    this.loading = new Map();
    this.activeTrack = null;
    this.fallbackToProcedural = false;
  }

  init(engine) {
    this.engine = engine;
    this.setTrack(this.trackId);
  }

  onResume() {
    if (this.trackId === 'procedural' || this.fallbackToProcedural) return;
    const track = MUSIC_TRACKS.find((t) => t.id === this.trackId);
    if (!track?.url) return;
    if (this.activeTrack && this.activeTrack.id === track.id) return;
    const buffer = this.buffers.get(track.id);
    if (buffer) {
      this.startBufferTrack(track, buffer, 0.55);
    } else if (!this.loading.has(track.id)) {
      this.loadTrackBuffer(track);
    }
  }

  getTrack() {
    return this.trackId;
  }

  stopActiveTrack(fadeSec = 0.25) {
    const prev = this.activeTrack;
    if (!prev) return;
    this.activeTrack = null;

    const ctx = this.engine?.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    prev.masterGain.gain.cancelScheduledValues(now);
    prev.masterGain.gain.setTargetAtTime(0, now, Math.max(0.04, fadeSec * 0.35));

    const cleanupMs = Math.round(fadeSec * 1000) + 350;
    setTimeout(() => {
      for (const voice of [prev.curr, prev.next]) {
        if (!voice) continue;
        try { voice.source.stop(); } catch { /* already stopped */ }
        try { voice.source.disconnect(); } catch { /* ignore */ }
        try { voice.gain.disconnect(); } catch { /* ignore */ }
      }
      try { prev.masterGain.disconnect(); } catch { /* ignore */ }
    }, cleanupMs);
  }

  createVoice(buffer, track, masterGain, initialGain = 1) {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const startOffset = Math.min(track.headTrim || 0, Math.max(0, buffer.duration - 2));
    const endOffset = Math.max(startOffset + 2, buffer.duration - (track.tailTrim || 0));
    const playable = endOffset - startOffset;
    const xfade = Math.min(track.crossfade || 4, playable * 0.35);

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(initialGain, now);
    source.connect(gain);
    gain.connect(masterGain);

    // Slight tail margin so the equal-power fade finishes cleanly before EOF
    source.start(now, startOffset, playable + 0.25);

    return { source, gain, startedAt: now, playable, xfade };
  }

  startBufferTrack(track, buffer, fadeInTau = 0.55) {
    if (!this.engine?.ready) return;
    this.stopActiveTrack(0.35);

    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.connect(this.engine.buses.music);

    const curr = this.createVoice(buffer, track, masterGain, 1);
    masterGain.gain.setTargetAtTime(0.88, now, fadeInTau);

    this.activeTrack = {
      id: track.id,
      track,
      buffer,
      masterGain,
      curr,
      next: null,
      crossfading: false,
    };
  }

  loadTrackBuffer(track) {
    if (!this.engine?.ctx || !track?.url) return Promise.resolve(null);
    if (this.buffers.has(track.id)) return Promise.resolve(this.buffers.get(track.id));
    if (this.loading.has(track.id)) return this.loading.get(track.id);

    const p = this.engine.loadSample(track.url).then((buffer) => {
      this.loading.delete(track.id);
      if (!buffer) {
        if (this.trackId === track.id) {
          this.fallbackToProcedural = true;
          this.chordTimer = 0.1;
          this.arpTimer = 0.9;
        }
        return null;
      }
      this.buffers.set(track.id, buffer);
      // Only start if this track is still selected; fade in gently over ambient wind
      if (this.trackId === track.id && this.engine?.ready) {
        this.fallbackToProcedural = false;
        this.startBufferTrack(track, buffer, 0.75);
      }
      return buffer;
    });

    this.loading.set(track.id, p);
    return p;
  }

  setTrack(trackId) {
    const track = MUSIC_TRACKS.find((t) => t.id === trackId) || MUSIC_TRACKS[0];
    this.trackId = track.id;
    this.fallbackToProcedural = false;
    if (!this.engine?.ready) return;

    if (this.activeTrack && this.activeTrack.id !== track.id) {
      this.stopActiveTrack(0.35);
    }

    if (track.url) {
      const cached = this.buffers.get(track.id);
      if (cached) {
        if (!this.activeTrack || this.activeTrack.id !== track.id) {
          this.startBufferTrack(track, cached, 0.45);
        }
      } else {
        // Non-blocking background fetch + decode: ambience & SFX play right away
        // and music fades in smoothly as soon as this buffer is ready.
        this.loadTrackBuffer(track);
      }
    } else {
      // Reset timers so procedural music blooms softly right away
      this.chordTimer = 0.1;
      this.arpTimer = 0.9;
    }
  }

  updateExternalCrossfade() {
    const entry = this.activeTrack;
    if (!entry || !this.engine?.ctx) return;

    const now = this.engine.ctx.currentTime;
    const { track, buffer, masterGain, curr } = entry;
    const elapsed = now - curr.startedAt;
    const triggerAt = curr.playable - curr.xfade;

    if (!entry.crossfading && elapsed >= triggerAt) {
      entry.crossfading = true;
      entry.next = this.createVoice(buffer, track, masterGain, 0);
    }

    if (entry.crossfading && entry.next) {
      const u = Math.max(0, Math.min(1, (elapsed - triggerAt) / Math.max(0.1, curr.xfade)));
      // Equal-power crossfade so energy stays warm and level across the loop seam
      const outGain = Math.cos(u * Math.PI * 0.5);
      const inGain = Math.sin(u * Math.PI * 0.5);
      curr.gain.gain.setTargetAtTime(outGain, now, 0.04);
      entry.next.gain.gain.setTargetAtTime(inGain, now, 0.04);

      if (u >= 1) {
        try { curr.source.stop(); } catch { /* already stopped */ }
        try { curr.source.disconnect(); } catch { /* ignore */ }
        try { curr.gain.disconnect(); } catch { /* ignore */ }
        entry.next.gain.gain.setTargetAtTime(1, now, 0.04);
        entry.curr = entry.next;
        entry.next = null;
        entry.crossfading = false;
      }
    }
  }

  get usingExternal() {
    return this.trackId !== 'procedural' && !this.fallbackToProcedural;
  }

  getCurrentChord() {
    return CHORDS[this.chordIndex % CHORDS.length];
  }

  update(dt) {
    if (!this.engine) return;

    this.chordTimer -= dt;
    if (this.chordTimer <= 0) {
      const chord = CHORDS[this.chordIndex % CHORDS.length];
      this.chordTimer = 7.6 + Math.random() * 1.8;
      if (!this.usingExternal) {
        this.playWarmPad(chord, this.chordTimer + 1.8);
      }
      this.chordIndex = (this.chordIndex + 1) % CHORDS.length;
    }

    if (this.usingExternal) {
      this.updateExternalCrossfade();
      return;
    }

    // Gentle rubato harp / felt-piano arpeggio pulse
    this.arpTimer -= dt;
    if (this.arpTimer <= 0) {
      const chord = CHORDS[(this.chordIndex + CHORDS.length - 1) % CHORDS.length];
      const pattern = [0, 2, 3, 5, 4, 2, 1, 3];
      const idx = pattern[this.arpStep % pattern.length];
      const midi = chord.harp[idx % chord.harp.length];
      const pan = ((idx / 5) - 0.5) * 0.55;
      this.playFeltNote(midi, 0.11 + Math.random() * 0.04, 3.4, pan);
      this.arpStep++;
      // Slight human rubato spacing + occasional restful breath
      const rest = this.arpStep % 6 === 0 ? 1.15 : 0;
      this.arpTimer = 0.85 + Math.random() * 0.55 + rest;
    }

    // Sparse, singing Ghibli-style high melody phrase
    this.phraseTimer -= dt;
    if (this.phraseTimer <= 0) {
      this.playLyricalPhrase();
      this.phraseTimer = 7.5 + Math.random() * 6.5;
    }

    // Rare, healing distant flute / ocarina breath
    this.fluteTimer -= dt;
    if (this.fluteTimer <= 0) {
      this.playAiryFlute();
      this.fluteTimer = 15 + Math.random() * 12;
    }
  }

  playWarmPad(chord, duration) {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime + 0.04;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.linearRampToValueAtTime(860, now + duration * 0.45);
    filter.frequency.linearRampToValueAtTime(480, now + duration);
    filter.Q.value = 0.6;

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.0001, now);
    padGain.gain.linearRampToValueAtTime(0.11, now + 2.4);
    padGain.gain.linearRampToValueAtTime(0.105, now + Math.max(2.6, duration - 2.6));
    padGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    filter.connect(padGain);
    padGain.connect(this.engine.buses.music);

    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    padGain.connect(wet);
    wet.connect(this.engine.buses.musicReverb);

    chord.pad.forEach((midi, i) => {
      const freq = midiToFreq(midi);
      const voiceGain = ctx.createGain();
      // Gently weight root & fifth slightly warmer than upper extensions
      voiceGain.gain.value = (i === 0 ? 0.24 : 0.17);

      const osc1 = ctx.createOscillator();
      osc1.type = i === 0 ? 'sine' : 'triangle';
      osc1.frequency.value = freq;
      osc1.detune.value = -4 + i * 1.4;

      const osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.value = freq;
      osc2.detune.value = 4 - i * 1.1;

      const panner = this.engine.createPanner(((i / (chord.pad.length - 1)) - 0.5) * 0.65);

      osc1.connect(voiceGain);
      osc2.connect(voiceGain);
      voiceGain.connect(panner);
      panner.connect(filter);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + duration + 0.1);
      osc2.stop(now + duration + 0.1);
    });
  }

  // Warm felt-piano / pastoral harp timbre
  playFeltNote(midi, velocity = 0.14, decay = 3.2, pan = 0, delay = 0, bus = 'music') {
    if (!this.engine || !this.engine.ready) return;
    const ctx = this.engine.ctx;
    const start = ctx.currentTime + 0.02 + delay;
    const freq = midiToFreq(midi);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3400, freq * 4.2), start);
    filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.45), start + 0.55);
    filter.Q.value = 0.55;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(velocity, start + 0.016);
    env.gain.exponentialRampToValueAtTime(velocity * 0.42, start + 0.35);
    env.gain.exponentialRampToValueAtTime(0.0001, start + decay);

    // Fundamental + woody 2nd harmonic + faint 3rd harmonic for acoustic warmth
    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = freq;

    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.24, start);
    g2.gain.exponentialRampToValueAtTime(0.01, start + 0.45);

    const o3 = ctx.createOscillator();
    o3.type = 'sine';
    o3.frequency.value = freq * 3;
    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.06, start);
    g3.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

    const dryBus = this.engine.buses[bus] || this.engine.buses.music;
    const revBus = this.engine.buses[`${bus}Reverb`] || this.engine.buses.musicReverb;

    const panner = this.engine.createPanner(pan);
    o1.connect(filter);
    o2.connect(g2); g2.connect(filter);
    o3.connect(g3); g3.connect(filter);
    filter.connect(env);
    env.connect(panner);
    panner.connect(dryBus);

    const wet = ctx.createGain();
    wet.gain.value = 0.52;
    panner.connect(wet);
    wet.connect(revBus);

    o1.start(start); o2.start(start); o3.start(start);
    o1.stop(start + decay + 0.05);
    o2.stop(start + decay + 0.05);
    o3.stop(start + decay + 0.05);
  }

  playLyricalPhrase() {
    const chord = CHORDS[(this.chordIndex + CHORDS.length - 1) % CHORDS.length];
    const pool = chord.melody;
    const count = Math.random() < 0.5 ? 2 : 3;
    const startIdx = Math.floor(Math.random() * Math.max(1, pool.length - count + 1));
    let delay = 0;
    for (let i = 0; i < count; i++) {
      const midi = pool[(startIdx + i) % pool.length];
      const vel = (i === 0 ? 0.13 : 0.105) * (0.9 + Math.random() * 0.2);
      this.playFeltNote(midi, vel, 3.8, -0.2 + i * 0.22, delay);
      delay += 0.58 + Math.random() * 0.42;
    }
  }

  playAiryFlute() {
    const ctx = this.engine.ctx;
    const chord = CHORDS[(this.chordIndex + CHORDS.length - 1) % CHORDS.length];
    const midi = chord.melody[Math.floor(Math.random() * chord.melody.length)];
    const freq = midiToFreq(midi);
    const now = ctx.currentTime + 0.1;
    const dur = 3.2 + Math.random() * 1.4;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.992, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.35);

    // Gentle breath vibrato
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 4.6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = freq * 0.0055;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    // Whisper of breath air around the flute pitch
    const breath = ctx.createBufferSource();
    breath.buffer = this.engine.noiseBuffer;
    breath.loop = true;
    const breathFilter = ctx.createBiquadFilter();
    breathFilter.type = 'bandpass';
    breathFilter.frequency.value = freq * 1.5;
    breathFilter.Q.value = 4.5;
    const breathGain = ctx.createGain();
    breathGain.gain.value = 0.025;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.055, now + 0.95);
    env.gain.linearRampToValueAtTime(0.048, now + dur * 0.65);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const panner = this.engine.createPanner((Math.random() - 0.5) * 0.7);
    osc.connect(env);
    breath.connect(breathFilter);
    breathFilter.connect(breathGain);
    breathGain.connect(env);
    env.connect(panner);
    panner.connect(this.engine.buses.music);

    const wet = ctx.createGain();
    wet.gain.value = 0.85;
    panner.connect(wet);
    wet.connect(this.engine.buses.musicReverb);

    osc.start(now); lfo.start(now); breath.start(now, Math.random() * 2);
    osc.stop(now + dur + 0.08);
    lfo.stop(now + dur + 0.08);
    breath.stop(now + dur + 0.08);
  }

  // Triggered when a cloud hatches into a sheep: plays a sparkling in-key chord bloom on the SFX bus
  playHatchBloom(pan = 0) {
    if (!this.engine || !this.engine.ready) return;
    const chord = CHORDS[(this.chordIndex + CHORDS.length - 1) % CHORDS.length];
    const base = chord.harp;
    const picks = [base[2], base[4], base[5] + (Math.random() < 0.45 ? 12 : 0)];
    picks.forEach((midi, idx) => {
      this.playFeltNote(midi, 0.14 - idx * 0.022, 3.0, pan * 0.8 + (idx - 1) * 0.14, idx * 0.075, 'sfx');
    });
  }
}
