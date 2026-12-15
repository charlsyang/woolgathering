import * as THREE from 'three';
import common from '../shaders/common.glsl?raw';
import skyFrag from '../shaders/sky.frag.glsl?raw';

export function createSky(uniforms) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(3000, 48, 24),
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        out vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: common + skyFrag,
    }),
  );
  // Last, so the depth test rejects every sky pixel the terrain already covers.
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  return mesh;
}
