import * as THREE from 'three';
import { terrainHeight, terrainNormal, TERRAIN_BOUNDS } from './heightfield.js';
import { FullscreenPass, passMaterial } from '../core/fullscreen.js';
import common from '../shaders/common.glsl?raw';
import terrainVert from '../shaders/terrain.vert.glsl?raw';
import terrainFrag from '../shaders/terrain.frag.glsl?raw';
import bakeFrag from '../shaders/terrainBake.frag.glsl?raw';

const HM_RES = 640;

export function createHeightTexture() {
  const b = TERRAIN_BOUNDS;
  const data = new Uint16Array(HM_RES * HM_RES);
  for (let j = 0; j < HM_RES; j++) {
    const z = b.minZ + (j + 0.5) / HM_RES * b.sizeZ;
    for (let i = 0; i < HM_RES; i++) {
      const x = b.minX + (i + 0.5) / HM_RES * b.sizeX;
      data[j * HM_RES + i] = THREE.DataUtils.toHalfFloat(terrainHeight(x, z));
    }
  }
  const tex = new THREE.DataTexture(data, HM_RES, HM_RES, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Bakes sun visibility (soft heightfield shadows) and ambient occlusion once.
export function bakeTerrainLight(renderer, heightTex, sunDir) {
  const b = TERRAIN_BOUNDS;
  const rt = new THREE.WebGLRenderTarget(1024, 1024, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  const pass = new FullscreenPass(passMaterial(bakeFrag, {
    uHeight: { value: heightTex },
    uBounds: { value: new THREE.Vector4(b.minX, b.minZ, b.sizeX, b.sizeZ) },
    uSun: { value: sunDir.clone() },
  }));
  pass.render(renderer, rt);
  renderer.setRenderTarget(null);
  pass.material.dispose();
  return rt.texture;
}

// A polar grid around the fixed camera, so triangles are spread evenly in
// screen space: dense at our feet, sparse at the horizon.
export function createTerrainMesh(uniforms) {
  const NA = 240, NR = 320;
  const aMax = THREE.MathUtils.degToRad(62);
  const r0 = 0.25, r1 = 1500;
  const pos = new Float32Array((NA + 1) * (NR + 1) * 3);
  const nor = new Float32Array((NA + 1) * (NR + 1) * 3);
  const n = new THREE.Vector3();
  let k = 0;
  for (let j = 0; j <= NR; j++) {
    const r = r0 * Math.pow(r1 / r0, j / NR);
    for (let i = 0; i <= NA; i++) {
      const a = -aMax + 2 * aMax * i / NA;
      const x = Math.sin(a) * r, z = -Math.cos(a) * r + 1.5;
      pos[k] = x; pos[k + 1] = terrainHeight(x, z); pos[k + 2] = z;
      terrainNormal(x, z, n);
      nor[k] = n.x; nor[k + 1] = n.y; nor[k + 2] = n.z;
      k += 3;
    }
  }
  const idx = new Uint32Array(NA * NR * 6);
  k = 0;
  for (let j = 0; j < NR; j++) {
    for (let i = 0; i < NA; i++) {
      const a = j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1;
      idx[k++] = a; idx[k++] = b; idx[k++] = c;
      idx[k++] = b; idx[k++] = d; idx[k++] = c;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms,
    vertexShader: terrainVert,
    fragmentShader: common + terrainFrag,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}
