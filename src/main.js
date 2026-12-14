import * as THREE from 'three';
import './style.css';
import { SUN_DIR, SUN_COLOR, SKY_AMBIENT, GROUND_BOUNCE, WIND_DIR, CAMERA, QUALITY, IS_COARSE } from './config.js';
import { TERRAIN_BOUNDS } from './world/heightfield.js';
import { createHeightTexture, bakeTerrainLight, createTerrainMesh } from './world/terrain.js';
import { createGrass } from './world/grass.js';
import { createFlowers } from './world/flowers.js';
import { createSky } from './world/sky.js';
import { DynamicShadows } from './world/shadows.js';
import { createCloudNoise } from './clouds/cloudNoise.js';
import { CloudField } from './clouds/cloudField.js';
import { CloudRenderer } from './clouds/cloudRenderer.js';
import { Flock } from './sheep/flock.js';
import { Pipeline } from './post/pipeline.js';
import { CameraRig } from './core/cameraRig.js';
import { Pointer, groundHit } from './interaction/pointer.js';
import { createTuner } from './ui/tuner.js';

const canvas = document.getElementById('scene');

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2 required');
} catch (e) {
  document.getElementById('fallback').hidden = false;
  throw e;
}
renderer.autoClear = true;
renderer.setClearColor(0x000000, 1);

let dpr = Math.min(window.devicePixelRatio || 1, QUALITY.maxDpr);

const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far);
const rig = new CameraRig(camera);

// ---------- shared uniforms ----------
const heightTex = createHeightTexture();
const terrainLight = bakeTerrainLight(renderer, heightTex, SUN_DIR);
const DYN_BOUNDS = { minX: -60, minZ: -72, sizeX: 120, sizeZ: 67 };
const shadows = new DynamicShadows(DYN_BOUNDS, SUN_DIR);
const U = {
  uTime: { value: 0 },
  uSunDir: { value: SUN_DIR },
  uSunColor: { value: SUN_COLOR },
  uSkyAmbient: { value: SKY_AMBIENT },
  uGroundBounce: { value: GROUND_BOUNCE },
  uWindDir: { value: WIND_DIR },
  uTerrainLight: { value: terrainLight },
  uDynShadow: { value: shadows.target.texture },
  uTerrainBounds: { value: new THREE.Vector4(TERRAIN_BOUNDS.minX, TERRAIN_BOUNDS.minZ, TERRAIN_BOUNDS.sizeX, TERRAIN_BOUNDS.sizeZ) },
  uDynBounds: { value: new THREE.Vector4(DYN_BOUNDS.minX, DYN_BOUNDS.minZ, DYN_BOUNDS.sizeX, DYN_BOUNDS.sizeZ) },
  uMeadowBright: { value: 0.74 },
  uMeadowSat: { value: 0.82 },
  uMeadowWarmth: { value: 0.06 },
  uMeadowShadow: { value: 0.45 },
};

// ---------- world ----------
const scene = new THREE.Scene();
scene.add(createSky(U));
scene.add(createTerrainMesh(U));
const grass = createGrass(U, QUALITY.grass);
scene.add(grass);
scene.add(createFlowers(U));

const noiseTex = createCloudNoise(renderer, 128);
const flock = new Flock(U, noiseTex, QUALITY, camera);
scene.add(flock.group);

const field = new CloudField({
  onHatch: (piece) => { flock.hatchFrom(piece); },
  onTear: () => { if (navigator.vibrate) { try { navigator.vibrate(12); } catch { /* ignore */ } } },
});
const cloudRenderer = new CloudRenderer(U, noiseTex, QUALITY);
const pipeline = new Pipeline(renderer, QUALITY);

// ---------- input ----------
const pointer = new Pointer(canvas, camera, {
  onDown: (ray) => field.beginGrab(ray),
  onUp: () => field.endGrab(),
  onMove: (ndc, active, type) => {
    if (type !== 'touch') rig.pointer(ndc.x, ndc.y);
    if (!active && type === 'mouse') canvas.style.cursor = field.pick(pointer.currentRay()) ? 'grab' : '';
  },
});

// ---------- frame ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = CAMERA.fov + 14 * (1 - Math.min(1, (w / h) / 1.2));
  camera.updateProjectionMatrix();
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  pipeline.setSize(bw, bh, h);
  cloudRenderer.setSize(bw, bh);
}
window.addEventListener('resize', resize);
resize();

const params = { focus: CAMERA.focusDistance, aperture: CAMERA.aperture, maxCoc: CAMERA.maxCoc, exposure: 1.0 };
const cloudU = cloudRenderer.uniforms;
createTuner(
  [
    {
      title: 'Clouds — Shape & Density',
      controls: [
        { key: 'cloudLoose', label: 'Cloud Looseness', min: -0.25, max: 0.55, step: 0.02, get: () => cloudU.uCloudLoose.value, set: (v) => { cloudU.uCloudLoose.value = v; } },
        { key: 'cloudSpread', label: 'Density Diversity', min: 0.0, max: 1.8, step: 0.02, get: () => cloudU.uCloudSpread.value, set: (v) => { cloudU.uCloudSpread.value = v; } },
        { key: 'cloudTurb', label: 'Edge Turbulence', min: 0.5, max: 2.0, step: 0.02, get: () => cloudU.uCloudTurb.value, set: (v) => { cloudU.uCloudTurb.value = v; } },
        { key: 'cloudFlat', label: 'Flat Bottom', min: 0.0, max: 1.0, step: 0.02, get: () => cloudU.uCloudFlat.value, set: (v) => { cloudU.uCloudFlat.value = v; } },
        { key: 'cloudStretch', label: 'Horizontal Stretch', min: 0.45, max: 1.6, step: 0.02, get: () => cloudU.uCloudStretch.value, set: (v) => { cloudU.uCloudStretch.value = v; } },
        { key: 'veilOpacity', label: 'Misty Veils', min: 0.0, max: 2.0, step: 0.02, get: () => cloudU.uVeilOpacity.value, set: (v) => { cloudU.uVeilOpacity.value = v; } },
      ],
    },
    {
      title: 'Meadow — Color',
      controls: [
        { key: 'meadowBright', label: 'Brightness', min: 0.35, max: 1.4, step: 0.02, get: () => U.uMeadowBright.value, set: (v) => { U.uMeadowBright.value = v; } },
        { key: 'meadowSat', label: 'Saturation', min: 0.35, max: 1.4, step: 0.02, get: () => U.uMeadowSat.value, set: (v) => { U.uMeadowSat.value = v; } },
        { key: 'meadowWarmth', label: 'Warmth / Hue', min: -0.5, max: 0.6, step: 0.02, get: () => U.uMeadowWarmth.value, set: (v) => { U.uMeadowWarmth.value = v; } },
        { key: 'meadowShadow', label: 'Shadow Depth', min: 0.1, max: 0.9, step: 0.02, get: () => U.uMeadowShadow.value, set: (v) => { U.uMeadowShadow.value = v; } },
      ],
    },
  ],
  [
    { label: 'Shuffle Cloud Shapes', onClick: () => field.shuffle() },
  ],
);
let time = 0;
function step(dt) {
  time += dt;
  U.uTime.value = time;
  rig.update(dt, time);
  const ray = pointer.currentRay();
  field.update(dt, time, ray, groundHit);
  flock.update(dt, time);
  field.pack(cloudRenderer.uniforms);
  shadows.render(renderer, [flock, field]);
  pipeline.render(scene, camera, cloudRenderer, time, params);
}

let last = performance.now(), manual = false, slow = 0, frames = 0;
function frame() {
  if (manual) return;
  requestAnimationFrame(frame);
  const now = performance.now();
  const raw = (now - last) / 1000;
  last = now;
  step(Math.min(0.05, Math.max(0.001, raw)));
  frames++;
  if (frames > 60) {
    if (raw > 0.024) slow++; else slow = Math.max(0, slow - 1);
    if (slow > 50 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); slow = 0; resize(); }
  }
}
requestAnimationFrame(frame);

// Debug / test hooks.
window.__wool = {
  THREE, camera, field, flock, params, U, pipeline, cloudRenderer, rig, shadows, renderer,
  hold() { manual = true; },
  resume() { manual = false; last = performance.now(); requestAnimationFrame(frame); },
  step,
  setDpr(v) { dpr = v; resize(); },
};
if (IS_COARSE) document.documentElement.classList.add('coarse');
