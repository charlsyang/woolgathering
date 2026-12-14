import * as THREE from 'three';
import { terrainHeight } from './heightfield.js';
import { rnd, rr, noise2 } from '../utils/random.js';
import common from '../shaders/common.glsl?raw';
import vert from '../shaders/flower.vert.glsl?raw';
import frag from '../shaders/flower.frag.glsl?raw';

// White daisies scattered in soft drifts on the foreground bank and sprinkled
// sporadically across the focus hillside (including the upper-left slope) with
// stems tall enough to peek cleanly above the wild mounded grass.
function flowerGeometry() {
  const pos = [], part = [], index = [];
  const SEG = 4;
  for (let s = 0; s <= SEG; s++) { pos.push(-1, s / SEG, 0, 1, s / SEG, 0); part.push(0, 0); }
  for (let s = 0; s < SEG; s++) { const q = s * 2; index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  const h = pos.length / 3;
  pos.push(-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0);
  part.push(1, 1, 1, 1);
  index.push(h, h + 1, h + 2, h, h + 2, h + 3);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(index);
  return g;
}

export function createFlowers(uniforms) {
  const root = [], params = [];
  const aMax = THREE.MathUtils.degToRad(44);

  const pushFlower = (x, z, r, tallSlope) => {
    // Mid/upper slope daisies grow taller so they peek above our cushion-lifted grass
    const H = r < 10
      ? rr(0.32, 0.50)
      : tallSlope
        ? rr(0.62, 0.88)
        : rr(0.50, 0.74);
    const S = rr(0.015, 0.023) * Math.pow(Math.max(1, r / 5.6), 0.62) * (tallSlope ? 1.18 : 1.0);
    root.push(x, terrainHeight(x, z) - 0.01, z);
    params.push(H, S, rnd(), rnd() < 0.14 ? 1 : 0);
  };

  // Foreground bank & lower meadow drifts
  const bands = [[1.2, 9.5, 540], [9.5, 32, 2200], [32, 64, 1500]];
  for (const [r0, r1, count] of bands) {
    let placed = 0, tries = 0;
    while (placed < count && tries++ < count * 20) {
      const r = Math.exp(Math.log(r0) + (Math.log(r1) - Math.log(r0)) * rnd());
      const a = (rnd() * 2 - 1) * aMax;
      const x = Math.sin(a) * r, z = -Math.cos(a) * r;
      const drift = noise2(x * 0.12 + 9, z * 0.12 + 4) * 0.7 + noise2(x * 0.5, z * 0.5) * 0.3;
      if (drift < 0.5) continue;
      pushFlower(x, z, r, r > 22);
      placed++;
    }
  }

  // Sporadic natural sprinkles across the mid-left and upper-center focus hillside
  // (small loose pockets + isolated blooms peeking clearly over the grass tips)
  const pocketCount = 46;
  for (let p = 0; p < pocketCount; p++) {
    const pz = rr(-54, -18);
    const maxW = Math.abs(pz) * 0.58;
    // Biased across the left and center focus hillside (matching annotated area)
    const px = rr(-maxW, maxW * 0.45);
    const nInPocket = Math.floor(rr(4, 14));
    const spread = rr(0.9, 2.8);
    for (let k = 0; k < nInPocket; k++) {
      const ang = rnd() * 6.283;
      const rad = Math.sqrt(rnd()) * spread;
      const x = px + Math.cos(ang) * rad;
      const z = pz + Math.sin(ang) * rad;
      const r = Math.hypot(x, z);
      pushFlower(x, z, r, true);
    }
  }

  const g = flowerGeometry();
  g.setAttribute('iRoot', new THREE.InstancedBufferAttribute(new Float32Array(root), 3));
  g.setAttribute('iParams', new THREE.InstancedBufferAttribute(new Float32Array(params), 4));
  g.instanceCount = root.length / 3;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: common + vert,
    fragmentShader: common + frag,
    side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  return mesh;
}
