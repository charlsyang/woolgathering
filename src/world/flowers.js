import * as THREE from 'three';
import { terrainHeight } from './heightfield.js';
import { rnd, rr, noise2 } from '../utils/random.js';
import common from '../shaders/common.glsl?raw';
import vert from '../shaders/flower.vert.glsl?raw';
import frag from '../shaders/flower.frag.glsl?raw';

// White daisies scattered in drifts, densest on the bank right in front of
// the lens where they blur into soft bokeh, like the reference photo.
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
  const aMax = THREE.MathUtils.degToRad(42);
  const bands = [[1.2, 9, 520], [9, 34, 2400], [34, 72, 1600]];
  for (const [r0, r1, count] of bands) {
    let placed = 0, tries = 0;
    while (placed < count && tries++ < count * 20) {
      const r = Math.exp(Math.log(r0) + (Math.log(r1) - Math.log(r0)) * rnd());
      const a = (rnd() * 2 - 1) * aMax;
      const x = Math.sin(a) * r, z = -Math.cos(a) * r;
      const drift = noise2(x * 0.12 + 9, z * 0.12 + 4) * 0.7 + noise2(x * 0.5, z * 0.5) * 0.3;
      if (drift < 0.5) continue;
      const H = r < 9 ? rr(0.28, 0.46) : rr(0.32, 0.5);
      const S = rr(0.014, 0.021) * Math.pow(Math.max(1, r / 6), 0.55);
      root.push(x, terrainHeight(x, z) - 0.01, z);
      params.push(H, S, rnd(), rnd() < 0.12 ? 1 : 0);
      placed++;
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
