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
import { PetHearts } from './sheep/petHearts.js';
import { Pipeline } from './post/pipeline.js';
import { CameraRig } from './core/cameraRig.js';
import { Pointer, groundHit } from './interaction/pointer.js';
import { GyroParallax } from './interaction/gyro.js';
import { createAudio, MUSIC_TRACKS } from './audio/index.js';
import { createSoundToggle } from './ui/soundToggle.js';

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
  uMeadowBright: { value: 0.71 },
  uMeadowSat: { value: 1.01 },
  uMeadowWarmth: { value: 0.40 },
  uMeadowShadow: { value: 0.90 },
  uMeadowColor: { value: new THREE.Vector3(0.147, 0.347, 0.039) },
  uMeadowColorMix: { value: 0.0 },
  uMeadowColorGain: { value: 1.0 },
};

// ---------- world ----------
const scene = new THREE.Scene();
scene.add(createSky(U));
scene.add(createTerrainMesh(U));
const grass = createGrass(U, QUALITY.grass);
scene.add(grass);
scene.add(createFlowers(U));

const audio = createAudio();
createSoundToggle(audio);

const panTmp = new THREE.Vector3();
function projectSpatial(x, y, z) {
  panTmp.set(x, y, z);
  const dist = camera.position.distanceTo(panTmp);
  panTmp.project(camera);
  const px = Number.isFinite(panTmp.x) ? panTmp.x * 0.85 : 0;
  return { pan: Math.max(-0.85, Math.min(0.85, px)), dist };
}
function vecPan(v) {
  return v ? projectSpatial(v.x, v.y, v.z).pan : 0;
}
function vecSpatial(v) {
  return v ? projectSpatial(v.x, v.y, v.z) : { pan: 0, dist: 24 };
}

const noiseTex = createCloudNoise(renderer, 128);
const petHearts = new PetHearts(U, camera);
scene.add(petHearts.mesh);
const sheepCenterTmp = new THREE.Vector3();
let activeMode = null;
const pressStartNdc = new THREE.Vector2();
let pointer = null;

const flock = new Flock(U, noiseTex, QUALITY, camera, {
  onHatchLand: (pos) => {
    const { pan, dist } = vecSpatial(pos);
    audio.onHatchLand(pan, dist);
  },
  onSheepPress: (s) => {
    flock.sheepCenter(s, sheepCenterTmp);
    if (!s.cloudPiece) {
      s.cloudPiece = field.beginSheepInflate(sheepCenterTmp, s.heading, s.sc, s.seed);
    }
    const { pan, dist } = vecSpatial(sheepCenterTmp);
    audio.onSheepPress(pan, dist);
  },
  onSheepInflate: (s, u, lift, cx, cy, cz, inflating, dt) => {
    field.syncSheepInflate(s.cloudPiece, cx, cy, cz, u, lift, inflating, dt);
    if (inflating) {
      const { pan, dist } = projectSpatial(cx, cy + lift, cz);
      audio.onSheepInflate(u, pan, dist, true);
    }
  },
  onSheepCancel: (s, progress) => {
    const { pan, dist } = vecSpatial(s.root.position);
    audio.onSheepCancel(pan, dist, progress);
  },
  onSheepDeflated: (s) => {
    field.removePiece(s.cloudPiece);
    s.cloudPiece = null;
  },
  onSheepPop: (s) => {
    field.poofPiece(s.cloudPiece);
    s.cloudPiece = null;
    const { pan, dist } = vecSpatial(s.root.position);
    audio.onSheepPop(pan, dist);
    if (navigator.vibrate) { try { navigator.vibrate(14); } catch { /* ignore */ } }
    if (activeMode === 'sheep') {
      activeMode = null;
      pointer?.releaseActive();
    }
  },
  onSheepPetBleat: (s) => {
    const { pan, dist } = vecSpatial(s.root.position);
    audio.onSheepPetBleat(pan, dist);
  },
  onSheepPetRub: (s, intensity) => {
    const { pan, dist } = vecSpatial(s.root.position);
    audio.onSheepPetRub(pan, dist, intensity);
  },
  onSheepPetHeart: (pos, s) => {
    petHearts.spawnBurst(pos, s?.sc ?? 1.25);
  },
});
scene.add(flock.group);

const field = new CloudField({
  onGrab: (pos) => { audio.onGrab(vecPan(pos)); },
  onStretch: (tension, pos, active) => { audio.onStretch(tension, vecPan(pos), active); },
  onTear: (pos) => {
    audio.onTear(vecPan(pos));
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch { /* ignore */ } }
  },
  onRelease: (pos) => { audio.onRelease(vecPan(pos)); },
  onLand: (pos, impact) => {
    const { pan, dist } = vecSpatial(pos);
    audio.onLand(pan, impact, dist);
  },
  onHatch: (piece) => {
    flock.hatchFrom(piece);
    const { pan, dist } = vecSpatial(piece.p);
    audio.onHatch(pan, dist);
  },
  onRegrow: (pos) => { audio.onRegrow(vecPan(pos)); },
});
const cloudRenderer = new CloudRenderer(U, noiseTex, QUALITY);
const pipeline = new Pipeline(renderer, QUALITY);

// ---------- input ----------
const gyro = new GyroParallax({
  enabled: IS_COARSE,
  onTilt: (nx, ny) => rig.tilt(nx, ny),
});

pointer = new Pointer(canvas, camera, {
  onDown: (ray, ndc) => {
    const sheepHit = flock.pick(ray);
    const cloudHit = field.pick(ray);
    if (sheepHit && (!cloudHit || sheepHit.t < cloudHit.t)) {
      if (flock.beginPress(sheepHit.sheep)) {
        activeMode = 'sheep';
        pressStartNdc.copy(ndc);
        return true;
      }
    }
    if (cloudHit && field.beginGrab(ray)) {
      activeMode = 'cloud';
      return true;
    }
    return false;
  },
  onUp: () => {
    if (activeMode === 'cloud') field.endGrab();
    else if (activeMode === 'sheep') flock.endPress();
    activeMode = null;
  },
  onMove: (ndc, active, type, e) => {
    if (type !== 'touch') {
      if (type === 'mouse' && gyro.listening) gyro.stop();
      rig.pointer(ndc.x, ndc.y);
    }
    if (active && activeMode === 'sheep' && flock.pressed) {
      if (ndc.distanceTo(pressStartNdc) > 0.16 && !flock.isRayNearSheep(pointer.currentRay(), flock.pressed, 2.2)) {
        flock.endPress();
        activeMode = null;
        pointer.releaseActive();
      }
    } else if (!active && type === 'mouse') {
      const ray = pointer.currentRay();
      const petTarget = !IS_COARSE && e ? flock.hoverPet(ray, e.clientX, e.clientY) : flock.pick(ray)?.sheep;
      if (petTarget || field.pick(ray)) canvas.style.cursor = 'grab';
      else canvas.style.cursor = '';
    }
  },
  onLeave: () => {
    flock.clearHover();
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
if (import.meta.env.DEV) {
  const headTmp = new THREE.Vector3();
  const ndcTmp = new THREE.Vector3();
  const triggerTestHeartBurst = () => {
    let best = null, bestDist = 1e9;
    for (const s of flock.sheep) {
      if (s.flock.far || s.leaving || s.popped) continue;
      flock.sheepCenter(s, ndcTmp);
      const dist = camera.position.distanceTo(ndcTmp);
      ndcTmp.project(camera);
      if (Math.abs(ndcTmp.x) < 0.55 && Math.abs(ndcTmp.y) < 0.55 && dist < bestDist) {
        bestDist = dist;
        best = s;
      }
    }
    if (!best) return;
    best.root.updateMatrixWorld(true);
    best.headPivot.getWorldPosition(headTmp);
    petHearts.spawnBurst(headTmp, best.sc);
  };
  import('./ui/tuner.js').then(({ createTuner }) => {
    createTuner({ U, cloudU, audio, musicTracks: MUSIC_TRACKS, petHearts, onTestHeartBurst: triggerTestHeartBurst });
  });
}
let time = 0;
function step(dt) {
  time += dt;
  U.uTime.value = time;
  gyro.update(dt);
  rig.update(dt, time);
  const ray = pointer.currentRay();
  field.update(dt, time, ray, groundHit);
  flock.update(dt, time);
  petHearts.update(dt);
  audio.update(dt, time, flock.sheep, projectSpatial);
  field.pack(cloudRenderer.uniforms);
  shadows.render(renderer, [flock, field]);
  pipeline.render(scene, camera, cloudRenderer, time, params);
}

let last = performance.now(), manual = false, slow = 0, frames = 0, pendingDpr = null;
function frame() {
  if (manual) return;
  requestAnimationFrame(frame);
  const now = performance.now();
  const raw = (now - last) / 1000;
  last = now;
  // Resizing clears the canvas, so do it before drawing, never after.
  if (pendingDpr !== null) { dpr = pendingDpr; pendingDpr = null; resize(); }
  step(Math.min(0.05, Math.max(0.001, raw)));
  frames++;
  if (frames > 60) {
    if (raw > 0.024) slow++; else slow = Math.max(0, slow - 1);
    if (slow > 50 && dpr > 1) { pendingDpr = Math.max(1, dpr - 0.25); slow = 0; }
  }
}
requestAnimationFrame(frame);

// Debug / test hooks.
window.__wool = {
  THREE, camera, field, flock, petHearts, params, U, pipeline, cloudRenderer, rig, gyro, shadows, renderer, audio,
  hold() { manual = true; },
  resume() { manual = false; last = performance.now(); requestAnimationFrame(frame); },
  step,
  setDpr(v) { dpr = v; resize(); },
};
if (IS_COARSE) document.documentElement.classList.add('coarse');
