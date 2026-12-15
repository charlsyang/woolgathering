// Facade combining core audio engine, meadow ambience, healing pastoral music,
// and tactile cloud/sheep sound effects.

import { SoundEngine } from './soundEngine.js';
import { MeadowAmbient } from './ambient.js';
import { PastoralMusic, MUSIC_TRACKS } from './music.js';
import { WoolSfx } from './sfx.js';

export { MUSIC_TRACKS };

export function createAudio() {
  const engine = new SoundEngine();
  const ambient = engine.registerModule(new MeadowAmbient());
  const music = engine.registerModule(new PastoralMusic());
  const sfx = engine.registerModule(new WoolSfx(music));

  let userExplicitlyMuted = false;

  const unlockOnGesture = (e) => {
    if (userExplicitlyMuted || engine.isRunning()) return;
    if (e?.target?.closest?.('.sound-toggle')) return;
    engine.unlock();
  };

  // Listen across touch/pointer/click so iOS Safari (which often requires
  // touchend or click rather than pointerdown) unlocks on the first gesture.
  for (const evt of ['pointerdown', 'touchstart', 'touchend', 'click']) {
    window.addEventListener(evt, unlockOnGesture, { capture: true, passive: true });
  }
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'm' || e.key === 'M') {
      toggleMute();
      return;
    }
    unlockOnGesture();
  });

  // Don't pre-create a suspended AudioContext on page load: iOS Safari can
  // stall contexts created outside a user gesture, and delaying init avoids
  // downloading audio before the user interacts.

  function toggleMute() {
    if (!engine.isRunning()) {
      userExplicitlyMuted = false;
      engine.muted = false;
      return engine.unlock();
    }
    const p = engine.toggleMute();
    userExplicitlyMuted = engine.muted;
    return p;
  }

  return {
    engine,
    ambient,
    music,
    sfx,
    unlock: () => engine.unlock(),
    toggleMute,
    onStateChange: (fn) => engine.onStateChange(fn),
    getVolume: (bus) => engine.getVolume(bus),
    setVolume: (bus, v) => engine.setVolume(bus, v),
    getMusicTrack: () => music.getTrack(),
    setMusicTrack: async (id) => {
      if (!engine.ready) await engine.unlock();
      music.setTrack(id);
    },
    loadBleatSamples: (urls) => sfx.loadBleatSamples(urls),

    onGrab: (pan) => sfx.playGrab(pan),
    onStretch: (tension, pan, active) => sfx.updateStretch(tension, pan, active),
    onTear: (pan) => sfx.playTear(pan),
    onRelease: (pan) => sfx.playRelease(pan),
    onLand: (pan, impact, dist) => sfx.playLand(pan, impact, dist),
    onHatch: (pan, dist) => sfx.playHatch(pan, dist),
    onHatchLand: (pan, dist) => sfx.playHatchLand(pan, dist),
    onRegrow: (pan) => sfx.playRegrow(pan),
    onSheepPress: (pan, dist) => sfx.playSheepPress(pan, dist),
    onSheepInflate: (progress, pan, dist, active) => sfx.updateSheepInflate(progress, pan, dist, active),
    onSheepCancel: (pan, dist, progress) => sfx.playSheepCancel(pan, dist, progress),
    onSheepPop: (pan, dist) => sfx.playSheepPop(pan, dist),
    onSheepPetBleat: (pan, dist) => sfx.playSheepPetBleat(pan, dist),
    onSheepPetRub: (pan, dist, intensity) => sfx.playSheepPetRub(pan, dist, intensity),

    update(dt, time, sheep, projectSpatial) {
      engine.update(dt, time);
      sfx.updateFlockAmbience(dt, sheep, projectSpatial);
    },
  };
}
