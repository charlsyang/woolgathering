// Live scene & audio tuning powered by DialKit (dialkit/vanilla).
// Dev-only (dynamically imported in main.js so zero bytes ship in production).

import * as THREE from 'three';
import { createDialRoot, createDialKit } from 'dialkit/vanilla';
import 'dialkit/vanilla/styles.css';

import { DEFAULT_HEART_CONFIG } from '../sheep/petHearts.js';

const DEFAULT_MEADOW_HEX = '#6b9f38';

const colorScratch = new THREE.Color();
let parseCtx = null;

function cssColorToLinear(str) {
  if (!parseCtx) {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    parseCtx = c.getContext('2d', { willReadFrequently: true });
  }
  parseCtx.clearRect(0, 0, 1, 1);
  parseCtx.fillStyle = DEFAULT_MEADOW_HEX;
  parseCtx.fillStyle = str;
  parseCtx.fillRect(0, 0, 1, 1);
  const [r, g, b] = parseCtx.getImageData(0, 0, 1, 1).data;
  colorScratch.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
  return { r: colorScratch.r, g: colorScratch.g, b: colorScratch.b };
}

function lumaOf({ r, g, b }) {
  return r * 0.2126 + g * 0.7152 + b * 0.0722;
}

export function createTuner({ U, cloudU, audio, musicTracks, petHearts, onTestHeartBurst }) {
  const defaultOpen = new URLSearchParams(location.search).has('tune');
  const refLin = cssColorToLinear(DEFAULT_MEADOW_HEX);
  const refLuma = Math.max(lumaOf(refLin), 1e-4);
  const refChroma = [refLin.r / refLuma, refLin.g / refLuma, refLin.b / refLuma];
  const hc = petHearts?.config ?? DEFAULT_HEART_CONFIG;

  const root = createDialRoot({
    position: 'top-right',
    defaultOpen,
    theme: 'dark',
    productionEnabled: true,
  });

  const kit = createDialKit('Woolgathering', {
    Meadow: {
      color: { type: 'color', default: DEFAULT_MEADOW_HEX, allowGradient: false },
    },
    Clouds: {
      mistyVeils: [cloudU.uVeilOpacity.value, 0.0, 2.0, 0.02],
    },
    Hearts: {
      testBurst: { type: 'action', label: 'Test Burst' },
      ColorAndGlow: {
        color: { type: 'color', default: hc.color, allowGradient: false },
        brightness: [hc.brightness, 0.4, 3.0, 0.02],
        saturation: [hc.saturation, 0.3, 1.8, 0.02],
        colorVariation: [hc.colorVariation, 0.0, 1.0, 0.02],
        edgeGlow: [hc.edgeGlow, 0.0, 1.5, 0.02],
        auraStrength: [hc.auraStrength, 0.0, 1.0, 0.02],
        innerGlow: [hc.innerGlow, 0.0, 1.2, 0.02],
        opacity: [hc.opacity, 0.1, 1.0, 0.02],
      },
      SizeAndCount: {
        burstScale: [hc.burstScale, 0.25, 2.0, 0.02],
        heroSize: { type: 'range', default: [...hc.heroSize], min: 0.2, max: 1.4, step: 0.02 },
        trailSize: { type: 'range', default: [...hc.trailSize], min: 0.05, max: 0.8, step: 0.01 },
        trailCount: { type: 'range', default: [...hc.trailCount], min: 0, max: 8, step: 1 },
        tailTaper: [hc.tailTaper, 0.0, 0.6, 0.02],
      },
      DistanceAndMotion: {
        startHeight: [hc.startHeight, 0.0, 1.0, 0.02],
        riseSpeed: { type: 'range', default: [...hc.riseSpeed], min: 0.15, max: 2.0, step: 0.02 },
        trailLagSpeed: { type: 'range', default: [...hc.trailLagSpeed], min: 0.3, max: 1.0, step: 0.02 },
        trailSpreadX: { type: 'range', default: [...hc.trailSpreadX], min: 0.0, max: 0.8, step: 0.01 },
        minSpacingX: [hc.minSpacingX, 0.0, 0.4, 0.01],
        spawnDelay: { type: 'range', default: [...hc.spawnDelay], min: 0.02, max: 0.45, step: 0.01 },
      },
      Randomization: {
        heroLifetime: { type: 'range', default: [...hc.heroLifetime], min: 0.5, max: 4.0, step: 0.05 },
        trailLifetime: { type: 'range', default: [...hc.trailLifetime], min: 0.4, max: 3.5, step: 0.05 },
        tiltRange: [hc.tiltRange, 0.0, 0.8, 0.02],
        sparkleAmount: [hc.sparkleAmount, 0.0, 0.5, 0.01],
        mirrorRandom: hc.mirrorRandom,
      },
    },
    Audio: {
      musicTrack: {
        type: 'select',
        default: audio.getMusicTrack(),
        options: musicTracks.map((t) => ({ value: t.id, label: t.label })),
      },
      master: [audio.getVolume('master'), 0.0, 1.0, 0.01],
      music: [audio.getVolume('music'), 0.0, 1.0, 0.01],
      windAndBirds: [audio.getVolume('ambient'), 0.0, 1.0, 0.01],
      cloudPullAndTear: [audio.getVolume('cloud'), 0.0, 1.0, 0.01],
      grassLandings: [audio.getVolume('grass'), 0.0, 1.0, 0.01],
      sheepBleats: [audio.getVolume('sheep'), 0.0, 1.0, 0.01],
    },
  }, {
    id: 'woolgathering',
    onAction: (action) => {
      if (action === 'Hearts.testBurst' || action.endsWith('testBurst')) {
        onTestHeartBurst?.();
      }
    },
  });

  let lastTrack = audio.getMusicTrack();
  let lastColor = DEFAULT_MEADOW_HEX;
  let lastHeartColor = hc.color;

  kit.subscribe((v) => {
    if (v.Meadow.color !== lastColor) {
      lastColor = v.Meadow.color;
      if (v.Meadow.color.toLowerCase() === DEFAULT_MEADOW_HEX) {
        U.uMeadowColorMix.value = 0.0;
        U.uMeadowColorGain.value = 1.0;
      } else {
        const lin = cssColorToLinear(v.Meadow.color);
        const lum = Math.max(lumaOf(lin), 1e-4);
        const chromaDiff = Math.hypot(
          lin.r / lum - refChroma[0],
          lin.g / lum - refChroma[1],
          lin.b / lum - refChroma[2],
        );
        U.uMeadowColor.value.set(lin.r, lin.g, lin.b);
        U.uMeadowColorMix.value = Math.min(1, chromaDiff / 0.25);
        U.uMeadowColorGain.value = Math.max(0.10, Math.min(2.6, Math.pow(lum / refLuma, 0.75)));
      }
    }

    cloudU.uVeilOpacity.value = v.Clouds.mistyVeils;

    if (petHearts && v.Hearts) {
      const cg = v.Hearts.ColorAndGlow;
      const sc = v.Hearts.SizeAndCount;
      const dm = v.Hearts.DistanceAndMotion;
      const rn = v.Hearts.Randomization;
      if (cg.color !== lastHeartColor) {
        lastHeartColor = cg.color;
        const lin = cssColorToLinear(cg.color);
        petHearts.setColorLinear(lin.r, lin.g, lin.b);
      }
      petHearts.applyConfig({
        color: cg.color,
        brightness: cg.brightness,
        saturation: cg.saturation,
        colorVariation: cg.colorVariation,
        edgeGlow: cg.edgeGlow,
        auraStrength: cg.auraStrength,
        innerGlow: cg.innerGlow,
        opacity: cg.opacity,
        burstScale: sc.burstScale,
        heroSize: sc.heroSize,
        trailSize: sc.trailSize,
        trailCount: sc.trailCount,
        tailTaper: sc.tailTaper,
        startHeight: dm.startHeight,
        riseSpeed: dm.riseSpeed,
        trailLagSpeed: dm.trailLagSpeed,
        trailSpreadX: dm.trailSpreadX,
        minSpacingX: dm.minSpacingX,
        spawnDelay: dm.spawnDelay,
        heroLifetime: rn.heroLifetime,
        trailLifetime: rn.trailLifetime,
        tiltRange: rn.tiltRange,
        sparkleAmount: rn.sparkleAmount,
        mirrorRandom: rn.mirrorRandom,
      });
    }

    if (v.Audio.musicTrack !== lastTrack) {
      lastTrack = v.Audio.musicTrack;
      audio.setMusicTrack(v.Audio.musicTrack);
    }
    audio.setVolume('master', v.Audio.master);
    audio.setVolume('music', v.Audio.music);
    audio.setVolume('ambient', v.Audio.windAndBirds);
    audio.setVolume('cloud', v.Audio.cloudPullAndTear);
    audio.setVolume('grass', v.Audio.grassLandings);
    audio.setVolume('sheep', v.Audio.sheepBleats);
  }, false);

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 't' || e.key === 'T') {
      const open = kit.getOpen() ?? defaultOpen;
      kit.setOpen(!open);
    }
  });

  return { root, kit };
}
