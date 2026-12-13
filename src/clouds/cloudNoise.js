import * as THREE from 'three';
import { FullscreenPass, passMaterial } from '../core/fullscreen.js';
import noiseFrag from '../shaders/noise3d.frag.glsl?raw';

// Renders a tileable 3D Perlin-Worley volume, one slice at a time.
export function createCloudNoise(renderer, size = 128) {
  const rt = new THREE.WebGL3DRenderTarget(size, size, size, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: false,
  });
  const tex = rt.texture;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const pass = new FullscreenPass(passMaterial(noiseFrag, {
    uLayer: { value: 0 },
    uSize: { value: size },
  }));
  for (let z = 0; z < size; z++) {
    pass.material.uniforms.uLayer.value = z;
    pass.render(renderer, rt, z);
  }
  renderer.setRenderTarget(null);
  pass.material.dispose();
  return tex;
}
