import * as THREE from 'three';
import { terrainHeight } from './heightfield.js';
import { rnd, rr, smooth, fbm2, noise2 } from '../utils/random.js';
import common from '../shaders/common.glsl?raw';
import grassVert from '../shaders/grass.vert.glsl?raw';
import grassFrag from '../shaders/grass.frag.glsl?raw';

// Blades are placed around the fixed camera, denser per square metre close up
// so they cover the screen evenly. Blades gather into tussocks that lean
// outward from their centre, like the ornamental grass reference.

const CLUMP_CELL = 0.75;

function clumpAt(x, z) {
  const cx = Math.floor(x / CLUMP_CELL), cz = Math.floor(z / CLUMP_CELL);
  let best = 1e9, bx = 0, bz = 0, id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const gx = cx + i, gz = cz + j;
      const h1 = noise2(gx * 17.13 + 0.5, gz * 31.7 + 0.5);
      const h2 = noise2(gx * 9.71 + 3.5, gz * 13.3 + 7.5);
      const px = (gx + 0.15 + 0.7 * h1) * CLUMP_CELL, pz = (gz + 0.15 + 0.7 * h2) * CLUMP_CELL;
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < best) { best = d; bx = px; bz = pz; id = h1 * 0.6 + h2 * 0.4; }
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
    const c = clumpAt(x, z);
    const rootRatio = Math.min(1, c.dist / (CLUMP_CELL * 0.62));
    const lushN = fbm2(x * 0.06 + 3, z * 0.06 - 7, 3);
    const fade = rFade < r1 ? 1 - smooth(rFade, r1, r) : 1;
    if (fade < 0.04) continue;
    const tall = rnd() < 0.05;
    const clumpH = 0.75 + 0.55 * c.id;
    let H = rr(0.3, 0.52) * clumpH * (0.75 + 0.55 * lushN) * (1 - 0.32 * rootRatio * rootRatio);
    if (tall) H *= 1.55;
    H *= fade * (1 + Math.min(r, 60) * 0.004);
    let W = rr(0.0045, 0.008) * (tall ? 0.7 : 1);
    W *= Math.pow(Math.max(1, r / 5), 0.8);
    const outward = Math.atan2(c.dz, c.dx);
    const lean = Math.min(0.95, rr(0.12, 0.38) + rootRatio * 0.42 + (tall ? -0.1 : 0));
    const facing = outward + Math.PI / 2 + rr(-0.5, 0.5);
    const shade = Math.min(0.99, Math.max(0.01, c.id * 0.55 + rnd() * 0.35 + (rnd() < 0.08 ? 0.3 : 0)));
    out.root.push(x, terrainHeight(x, z) - 0.02, z);
    out.shape.push(H, W, facing, lean);
    out.motion.push(outward + rr(-0.35, 0.35), rnd(), shade, tall ? 1 : 0);
  }
}

export function createGrass(uniforms, total) {
  const aMax = THREE.MathUtils.degToRad(44);
  const near = { root: [], shape: [], motion: [] };
  const far = { root: [], shape: [], motion: [] };
  placeBand(near, Math.round(total * 0.23), 0.6, 10, 1e9, aMax);
  placeBand(far, Math.round(total * 0.44), 10, 34, 1e9, aMax);
  placeBand(far, Math.round(total * 0.33), 34, 86, 62, aMax);

  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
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
  return group;
}
