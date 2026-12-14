import * as THREE from 'three';
import { terrainHeight, terrainNormal } from './heightfield.js';
import { rnd, rr, smooth, fbm2, noise2 } from '../utils/random.js';
import common from '../shaders/common.glsl?raw';
import grassVert from '../shaders/grass.vert.glsl?raw';
import grassFrag from '../shaders/grass.frag.glsl?raw';

// Wild coastal/ornamental grass closely inspired by Marvin Schwaibold's
// ornamental grass study:
// - Multi-scale organic cushions/mounds with upright, mid & flattened postures
// - Physical mound-shoulder lift creating pillowy volume and dark troughs
// - Directional bundles + ~32% tangled crossing blades + stray tall arching stems
// - Rich green/olive/sage/weathered-straw shade families

const MOUND_CELL = 1.65;
const TUFT_CELL = 0.56;
const nTmp = new THREE.Vector3();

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
      // Elliptical anisotropy so cushions feel organic, never round dots
      const ang = c * Math.PI;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rx = (x - px) * ca - (z - pz) * sa;
      const rz = ((x - px) * sa + (z - pz) * ca) * (0.72 + 0.52 * b);
      const d = rx * rx + rz * rz;
      if (d < best) { best = d; bx = px; bz = pz; h1 = a; h2 = b; h3 = c; }
    }
  }
  const dx = x - bx, dz = z - bz;
  const dist = Math.sqrt(best);
  const angle = Math.atan2(dz, dx);
  const phase = h1 * 6.283;
  // Irregular broken mound silhouette (from OrnamentalGrass.tsx)
  const brokenEdge = 1 + Math.sin(angle * 3 + phase) * 0.18 + Math.sin(angle * 5 - phase * 0.63) * 0.11;
  const radius = (0.62 + 0.42 * h2) * brokenEdge;
  const rootRatio = Math.min(1.25, dist / (MOUND_CELL * 0.58 * radius));
  return { dx, dz, angle, dist, rootRatio, phase, posture: h3, tone: h1 * 0.6 + h2 * 0.4, flow: (h2 - 0.5) * 3.4 };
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

function placeBand(out, count, r0, r1, rFade, aMax) {
  const lr0 = Math.log(r0), lr1 = Math.log(r1);
  for (let n = 0; n < count; n++) {
    const r = Math.exp(lr0 + (lr1 - lr0) * rnd());
    const a = (rnd() * 2 - 1) * aMax;
    const x = Math.sin(a) * r, z = -Math.cos(a) * r;
    const fade = rFade < r1 ? 1 - smooth(rFade, r1, r) : 1;
    if (fade < 0.04) continue;

    const m = moundAt(x, z);
    const tf = tuftAt(x, z);
    const inTrough = m.rootRatio > 0.88;
    const upright = !inTrough && m.posture < 0.30 ? 1 : 0;
    const flattened = inTrough || m.posture > 0.72 ? 1 : 0;

    // 6 coarse directional bundles per cushion + ~32% tangled crossing strands
    const bundleIdx = Math.floor(((m.angle + Math.PI) / (Math.PI * 2)) * 6);
    const bSeed = noise2(m.phase * 7.1 + bundleIdx * 3.7, m.tone * 19.3 + bundleIdx * 1.9);
    const bundleTurn = (bSeed - 0.5) * 1.35;
    const bundleLen = 0.82 + noise2(bSeed * 11.3, bundleIdx * 5.1) * 0.38;
    const bundleCollapse = (noise2(bundleIdx * 8.3, m.phase * 4.1) - 0.5) * 0.32;

    const broadFlow = flattened ? 0.42 : 0.92;
    const fineFlow = flattened ? 0.18 : 0.36;
    const patchAngle = m.flow
      + Math.sin(m.angle * 2 + m.phase) * broadFlow
      + Math.sin(m.angle * 5 - m.phase * 0.72) * fineFlow
      + bundleTurn;
    const outwardX = m.dist > 0.01 ? m.dx / m.dist : Math.cos(patchAngle);
    const outwardZ = m.dist > 0.01 ? m.dz / m.dist : Math.sin(patchAngle);
    const dirX = Math.cos(patchAngle) * 0.76 + outwardX * 0.24;
    const dirZ = Math.sin(patchAngle) * 0.76 + outwardZ * 0.24;
    const tangled = rnd() < (0.30 + flattened * 0.12) ? 1 : 0;
    const outward = Math.atan2(dirZ, dirX)
      + (rnd() - 0.5) * (flattened ? 0.55 : 0.75)
      + tangled * (rnd() - 0.5) * 2.1;

    // Wilder height profile: short under-layer, irregular arching cushions,
    // and ~10% stray tall stems that break up the slope skyline organically.
    const lushN = fbm2(x * 0.055 + 3, z * 0.055 - 7, 3);
    const roll = rnd();
    const strayTall = roll > 0.90 && r > 5.5;
    const underBlade = roll < 0.26;
    const postureLen = upright ? 1.24 : (flattened ? 0.68 : 0.96);
    const shoulder = Math.pow(Math.max(0, 1 - Math.min(1, m.rootRatio)), 1.15);
    const irreg = 0.88 + Math.sin(m.angle * 2 + m.phase) * 0.14 + Math.sin(m.angle * 5 - m.phase * 0.7) * 0.08;

    let H = rr(0.28, 0.56) * postureLen * bundleLen * irreg * (0.72 + 0.58 * lushN);
    if (strayTall) H *= rr(1.45, 2.05);
    else if (underBlade) H *= rr(0.55, 0.78);
    // Slightly boost irregular tufts along the hillside crest to roughen its silhouette
    const crestBoost = 1 + 0.35 * Math.exp(-(((z + 46) / 14) ** 2)) * (0.5 + 0.8 * tf.id);
    H *= fade * crestBoost * (1 + Math.min(r, 64) * 0.005);

    // Physical mound cushion lift (from OrnamentalGrass.tsx)
    const postureLift = upright ? 1.22 : (flattened ? 0.42 : 0.88);
    const moundLift = shoulder * 0.18 * postureLift * (1 - flattened * 0.75) + (1 - Math.min(1, tf.dist / 0.35)) * 0.04;

    let W = rr(0.0042, 0.0085) * (strayTall ? 0.72 : 1.0);
    W *= Math.pow(Math.max(1, r / 5.2), 0.78);

    // Natural collapse / arching lean: cushions drape outward, upright tufts stand higher
    const lean = Math.min(0.98, Math.max(0.14,
      0.22 + (flattened ? 0.44 : upright ? -0.08 : 0.14)
      + Math.min(1, m.rootRatio) * 0.22
      + bundleCollapse
      + (tangled ? 0.1 : 0)
      + (strayTall ? 0.14 : 0)
      + (rnd() - 0.5) * 0.36,
    ));
    const facing = outward + Math.PI * 0.5 + (rnd() - 0.5) * 0.85;

    // Encode shade family [0..1) + flattened trough flag (+1.0) + stray seed-plume (+2.0)
    const family = rnd();
    let shade = Math.max(0.03, Math.min(0.97,
      m.tone * 0.52 + tf.id * 0.18 + rnd() * 0.26
      + (family > 0.70 ? 0.24 : 0)
      - (family < 0.14 ? 0.16 : 0),
    ));
    const shadePacked = strayTall ? (2.0 + shade) : (flattened ? (1.0 + shade) : shade);

    terrainNormal(x, z, nTmp);
    // Keep slight downhill drape encoded via rootY + moundLift
    out.root.push(x, terrainHeight(x, z) - 0.02 + moundLift, z);
    out.shape.push(H, W, facing, lean);
    out.motion.push(outward, rnd(), shadePacked, m.phase);
  }
}

export function createGrass(uniforms, total) {
  const aMax = THREE.MathUtils.degToRad(45);
  const near = { root: [], shape: [], motion: [] };
  const far = { root: [], shape: [], motion: [] };
  placeBand(near, Math.round(total * 0.24), 0.6, 10, 1e9, aMax);
  placeBand(far, Math.round(total * 0.43), 10, 34, 1e9, aMax);
  placeBand(far, Math.round(total * 0.33), 34, 86, 64, aMax);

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
