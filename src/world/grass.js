import * as THREE from 'three';
import { terrainHeight } from './heightfield.js';
import { rnd, rr, smooth, fbm2, noise2 } from '../utils/random.js';
import common from '../shaders/common.glsl?raw';
import grassVert from '../shaders/grass.vert.glsl?raw';
import grassFrag from '../shaders/grass.frag.glsl?raw';

// Full-coverage, wild meadow grass inspired by Marvin Schwaibold's
// OrnamentalGrass study:
// - Stratified jittered-grid base layer guarantees even, gap-free coverage
//   across the entire focus hillside (no sparse patches or exposed earth).
// - Organic multi-scale cushion/mound layer adds irregular pillowy tufts,
//   directional bundles, tangled crossing strands, and wild skyline stems.

const MOUND_CELL = 1.55;
const TUFT_CELL = 0.56;

function moundAt(x, z) {
  const cx = Math.floor(x / MOUND_CELL), cz = Math.floor(z / MOUND_CELL);
  let best = 1e9, bx = 0, bz = 0, h1 = 0, h2 = 0, h3 = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gz = cz + j;
      const a = noise2(gx * 17.13 + 0.5, gz * 31.7 + 0.5);
      const b = noise2(gx * 9.71 + 3.5, gz * 13.3 + 7.5);
      const c = noise2(gx * 23.4 + 11.1, gz * 5.9 + 2.3);
      const px = (gx + 0.14 + 0.72 * a) * MOUND_CELL;
      const pz = (gz + 0.14 + 0.72 * b) * MOUND_CELL;
      const ang = c * Math.PI;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rx = (x - px) * ca - (z - pz) * sa;
      const rz = ((x - px) * sa + (z - pz) * ca) * (0.74 + 0.48 * b);
      const d = rx * rx + rz * rz;
      if (d < best) { best = d; bx = px; bz = pz; h1 = a; h2 = b; h3 = c; }
    }
  }
  const dx = x - bx, dz = z - bz;
  const dist = Math.sqrt(best);
  const angle = Math.atan2(dz, dx);
  const phase = h1 * 6.283;
  const brokenEdge = 1 + Math.sin(angle * 3 + phase) * 0.18 + Math.sin(angle * 5 - phase * 0.63) * 0.11;
  const radius = (0.64 + 0.40 * h2) * brokenEdge;
  const rootRatio = Math.min(1.2, dist / (MOUND_CELL * 0.58 * radius));
  return { dx, dz, angle, dist, rootRatio, phase, posture: h3, tone: h1 * 0.6 + h2 * 0.4, flow: (h2 - 0.5) * 3.2 };
}

function tuftAt(x, z) {
  const cx = Math.floor(x / TUFT_CELL), cz = Math.floor(z / TUFT_CELL);
  let best = 1e9, bx = 0, bz = 0, id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gz = cz + j;
      const h1 = noise2(gx * 13.7 + 4.2, gz * 29.1 + 1.7);
      const h2 = noise2(gx * 7.3 + 9.1, gz * 19.8 + 5.3);
      const px = (gx + 0.15 + 0.7 * h1) * TUFT_CELL;
      const pz = (gz + 0.15 + 0.7 * h2) * TUFT_CELL;
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < best) { best = d; bx = px; bz = pz; id = h1 * 0.5 + h2 * 0.5; }
    }
  }
  return { dx: x - bx, dz: z - bz, dist: Math.sqrt(best), id };
}

function bladeGeometry(segments) {
  const pos = [], blade = [], index = [];
  for (let s = 0; s <= segments; s++) {
    const t = s / segments;
    pos.push(-1, t, 0, 1, t, 0);
    blade.push(-1, t, 1, t);
  }
  for (let s = 0; s < segments; s++) {
    const q = s * 2;
    index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 2));
  g.setIndex(index);
  return g;
}

function pushBlade(out, x, z, r, fade, isBase) {
  const m = moundAt(x, z);
  const tf = tuftAt(x, z);
  const inTrough = m.rootRatio > 0.90;
  const upright = !inTrough && m.posture < 0.32 ? 1 : 0;
  const flattened = !isBase && (inTrough || m.posture > 0.76) ? 1 : 0;

  const bundleIdx = Math.floor(((m.angle + Math.PI) / (Math.PI * 2)) * 6);
  const bSeed = noise2(m.phase * 7.1 + bundleIdx * 3.7, m.tone * 19.3 + bundleIdx * 1.9);
  const bundleTurn = (bSeed - 0.5) * 1.3;
  const bundleLen = 0.86 + noise2(bSeed * 11.3, bundleIdx * 5.1) * 0.34;
  const bundleCollapse = (noise2(bundleIdx * 8.3, m.phase * 4.1) - 0.5) * 0.28;

  const broadFlow = flattened ? 0.44 : 0.90;
  const fineFlow = flattened ? 0.20 : 0.36;
  const patchAngle = m.flow
    + Math.sin(m.angle * 2 + m.phase) * broadFlow
    + Math.sin(m.angle * 5 - m.phase * 0.72) * fineFlow
    + bundleTurn;
  const outwardX = m.dist > 0.01 ? m.dx / m.dist : Math.cos(patchAngle);
  const outwardZ = m.dist > 0.01 ? m.dz / m.dist : Math.sin(patchAngle);
  const dirX = Math.cos(patchAngle) * 0.76 + outwardX * 0.24;
  const dirZ = Math.sin(patchAngle) * 0.76 + outwardZ * 0.24;
  const tangled = rnd() < (0.30 + flattened * 0.10) ? 1 : 0;
  const outward = Math.atan2(dirZ, dirX)
    + (rnd() - 0.5) * (flattened ? 0.55 : 0.78)
    + tangled * (rnd() - 0.5) * 2.0;

  const lushN = fbm2(x * 0.055 + 3, z * 0.055 - 7, 3);
  const roll = rnd();
  const strayTall = !isBase && roll > 0.89 && r > 5.5;
  const underBlade = roll < 0.18;
  // Keep troughs fuller so ground never shows bald spots between cushions
  const postureLen = upright ? 1.22 : (flattened ? 0.82 : 0.98);
  const shoulder = Math.pow(Math.max(0, 1 - Math.min(1, m.rootRatio)), 1.15);
  const irreg = 0.90 + Math.sin(m.angle * 2 + m.phase) * 0.12 + Math.sin(m.angle * 5 - m.phase * 0.7) * 0.07;

  let H = rr(0.32, 0.58) * postureLen * bundleLen * irreg * (0.78 + 0.52 * lushN);
  if (strayTall) H *= rr(1.42, 1.95);
  else if (underBlade) H *= rr(0.66, 0.84);
  const crestBoost = 1 + 0.34 * Math.exp(-(((z + 46) / 15) ** 2)) * (0.5 + 0.75 * tf.id);
  H *= fade * crestBoost * (1 + Math.min(r, 64) * 0.008);

  const postureLift = upright ? 1.18 : (flattened ? 0.50 : 0.88);
  const moundLift = shoulder * 0.16 * postureLift * (1 - flattened * 0.65)
    + (1 - Math.min(1, tf.dist / 0.36)) * 0.035;

  // Slightly broader screen-space blade width in the midground (14..64m) for lush full cover
  let W = rr(0.0055, 0.0102) * (strayTall ? 0.72 : (isBase ? 1.15 : 1.0));
  W *= Math.pow(Math.max(1, r / 4.2), 0.90);

  const lean = Math.min(0.95, Math.max(0.14,
    0.22 + (flattened ? 0.36 : upright ? -0.08 : 0.14)
    + Math.min(1, m.rootRatio) * 0.20
    + bundleCollapse
    + (tangled ? 0.1 : 0)
    + (strayTall ? 0.12 : 0)
    + (rnd() - 0.5) * 0.34,
  ));
  const facing = outward + Math.PI * 0.5 + (rnd() - 0.5) * 0.85;

  const family = rnd();
  const shade = Math.max(0.03, Math.min(0.97,
    m.tone * 0.50 + tf.id * 0.18 + rnd() * 0.28
    + (family > 0.72 ? 0.22 : 0)
    - (family < 0.14 ? 0.14 : 0),
  ));
  const shadePacked = strayTall ? (2.0 + shade) : (flattened ? (1.0 + shade) : shade);

  out.root.push(x, terrainHeight(x, z) - 0.02 + moundLift, z);
  out.shape.push(H, W, facing, lean);
  out.motion.push(outward, rnd(), shadePacked, m.phase);
}

// Stratified polar-grid placement: guarantees uniform, gap-free coverage in
// every cell across a radial band (no random holes revealing earth below).
function placeStratifiedBand(out, count, r0, r1, rFade, aMax, power, isBase) {
  // Choose rows (radial) and cols (angular) proportional to aspect
  const spanA = 2 * aMax;
  const rMid = (r0 + r1) * 0.5;
  const aspect = (rMid * spanA) / Math.max(1, r1 - r0);
  const cols = Math.max(16, Math.round(Math.sqrt(count * aspect)));
  const rows = Math.max(8, Math.round(count / cols));
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const u = (row + 0.12 + rnd() * 0.76) / rows;
      const v = (col + 0.12 + rnd() * 0.76) / cols;
      // power > 1 concentrates gently toward nearer radii while keeping full density through r1
      const r = r0 + (r1 - r0) * Math.pow(u, power);
      const a = (v * 2 - 1) * aMax;
      const fade = rFade < r1 ? 1 - smooth(rFade, r1, r) : 1;
      if (fade < 0.04) continue;
      const x = Math.sin(a) * r, z = -Math.cos(a) * r;
      pushBlade(out, x, z, r, fade, isBase);
    }
  }
}

export function createGrass(uniforms, total) {
  const aMax = THREE.MathUtils.degToRad(46);
  const near = { root: [], shape: [], motion: [] };
  const far = { root: [], shape: [], motion: [] };

  // Stratified even-coverage bands weighted heavily into the 12..62m focus hillside
  // so there are zero sparse patches or bare earth anywhere across the slope.
  placeStratifiedBand(near, Math.round(total * 0.18), 0.7, 11.5, 1e9, aMax, 1.35, false);
  // Focus meadow base coverage (even, lush, full ground cover)
  placeStratifiedBand(far, Math.round(total * 0.34), 11.5, 42, 1e9, aMax, 1.05, true);
  // Focus meadow wild cushion overlay
  placeStratifiedBand(far, Math.round(total * 0.24), 11.5, 48, 1e9, aMax, 1.10, false);
  // Upper focus slope & crest transition (dense right up to the crest, fading smoothly past 64m)
  placeStratifiedBand(far, Math.round(total * 0.24), 38, 86, 64, aMax, 1.0, true);

  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      ...uniforms,
      uWindScale: { value: 1.0 },
      uBladeScale: { value: 1.0 },
      uWildness: { value: 1.0 },
      uDryMix: { value: 0.28 },
    },
    vertexShader: common + grassVert,
    fragmentShader: common + grassFrag,
    side: THREE.DoubleSide,
  });

  const group = new THREE.Group();
  for (const [set, segs] of [[near, 7], [far, 4]]) {
    const g = bladeGeometry(segs);
    g.setAttribute('iRoot', new THREE.InstancedBufferAttribute(new Float32Array(set.root), 3));
    g.setAttribute('iShape', new THREE.InstancedBufferAttribute(new Float32Array(set.shape), 4));
    g.setAttribute('iMotion', new THREE.InstancedBufferAttribute(new Float32Array(set.motion), 4));
    g.instanceCount = set.root.length / 3;
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  group.userData.material = mat;
  return group;
}
