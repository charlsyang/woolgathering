import * as THREE from 'three';
import { FullscreenPass, passMaterial } from '../core/fullscreen.js';
import { MAX_OBJ, MAX_BLOBS } from './cloudField.js';
import common from '../shaders/common.glsl?raw';
import cloudFrag from '../shaders/cloud.frag.glsl?raw';

// Raymarches every cloud and torn piece at reduced resolution into two
// targets: premultiplied colour + alpha, and a transmittance-weighted depth
// used for compositing and depth of field.
export class CloudRenderer {
  constructor(sharedUniforms, noiseTex, quality) {
    const arr = (n) => Array.from({ length: n }, () => new THREE.Vector4());
    this.uniforms = {
      ...sharedUniforms,
      uDepth: { value: null },
      uNoise: { value: noiseTex },
      uProjInv: { value: new THREE.Matrix4() },
      uViewInv: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uNear: { value: 0.1 },
      uFar: { value: 4000 },
      uObjCount: { value: 0 },
      uObjA: { value: arr(MAX_OBJ) },
      uObjB: { value: arr(MAX_OBJ) },
      uObjC: { value: arr(MAX_OBJ) },
      uObjD: { value: arr(MAX_OBJ) },
      uObjE: { value: arr(MAX_OBJ) },
      uObjN: { value: arr(MAX_OBJ) },
      uBlobs: { value: arr(MAX_BLOBS) },
      uNeckA: { value: new THREE.Vector4() },
      uNeckB: { value: new THREE.Vector4() },
      uNeckInfo: { value: new THREE.Vector4(-1, 0, 0, 0) },
      uSteps: { value: quality.cloudSteps },
      uLightSteps: { value: quality.lightSteps },
      uVeilOpacity: { value: 1.0 },
      uCloudLoose: { value: 0.0 },
      uCloudSpread: { value: 1.0 },
      uCloudTurb: { value: 1.15 },
      uCloudFlat: { value: 0.35 },
      uCloudStretch: { value: 1.0 },
      uFrame: { value: 0 },
    };
    this.pass = new FullscreenPass(passMaterial(common + cloudFrag, this.uniforms));
    this.target = new THREE.WebGLRenderTarget(4, 4, {
      count: 2,
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    this.scale = quality.cloudScale;
  }

  setSize(w, h) {
    this.target.setSize(Math.max(1, Math.round(w * this.scale)), Math.max(1, Math.round(h * this.scale)));
  }

  get colorTexture() { return this.target.textures[0]; }
  get depthTexture() { return this.target.textures[1]; }

  render(renderer, camera, sceneDepth) {
    const u = this.uniforms;
    u.uDepth.value = sceneDepth;
    u.uProjInv.value.copy(camera.projectionMatrixInverse);
    u.uViewInv.value.copy(camera.matrixWorld);
    u.uCamPos.value.copy(camera.position);
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
    this.pass.render(renderer, this.target);
  }
}
