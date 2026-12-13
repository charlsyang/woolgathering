import * as THREE from 'three';
import { FullscreenPass, passMaterial } from '../core/fullscreen.js';

const MAX = 80;

// Long golden-hour shadows of sheep (and of low cloud pieces), drawn
// analytically into a small top-down texture over the meadow. Grass, flowers
// and terrain all read it.
const frag = /* glsl */ `
#define MAX ${MAX}
uniform vec4 uCastA[MAX]; // x, z, width, strength
uniform vec4 uCastB[MAX]; // length, heading
uniform int uCount;
uniform vec4 uBounds;
uniform vec2 uSunXZ;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 xz = uBounds.xy + vUv * uBounds.zw;
  float lit = 1.0, ao = 1.0;
  vec2 sd = -uSunXZ;
  vec2 sp = vec2(-sd.y, sd.x);
  for (int i = 0; i < MAX; i++) {
    if (i >= uCount) break;
    vec4 A = uCastA[i];
    vec4 B = uCastB[i];
    vec2 d = xz - A.xy;
    float along = dot(d, sd);
    float len = B.x;
    if (along < -1.5 || along > len + 2.0 || abs(dot(d, sp)) > A.z * 2.0) continue;
    float across = dot(d, sp);
    vec2 bodyDir = vec2(sin(B.y), cos(B.y));
    float wfac = abs(dot(bodyDir, sp));
    float halfW = mix(A.z * 0.5, A.z * 0.95, wfac);
    float s0 = len * 0.22;
    float t = clamp((along - s0) / (len - s0), 0.0, 1.0);
    float prof = sqrt(max(0.0, 1.0 - pow(2.0 * t - 1.0, 2.0)));
    float w = halfW * (0.3 + 0.7 * prof);
    float pen = 0.06 + 0.22 * t;
    float body = smoothstep(w + pen, w - pen, abs(across))
      * smoothstep(s0 - 0.5, s0 + 0.2, along) * smoothstep(len + 0.4, len - 0.5, along);
    float legs = smoothstep(halfW * 0.7, halfW * 0.4, abs(across)) * smoothstep(-0.1, 0.05, along) * smoothstep(s0 + 0.1, s0 - 0.2, along) * 0.5;
    lit *= 1.0 - A.w * max(body, legs);
    float r = length(d) / A.z;
    ao *= 1.0 - 0.4 * A.w * smoothstep(1.1, 0.15, r);
  }
  outColor = vec4(lit, ao, 0.0, 1.0);
}`;

export class DynamicShadows {
  constructor(bounds, sunDir) {
    this.bounds = bounds;
    this.target = new THREE.WebGLRenderTarget(512, 288, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    const arr = () => Array.from({ length: MAX }, () => new THREE.Vector4());
    this.uniforms = {
      uCastA: { value: arr() },
      uCastB: { value: arr() },
      uCount: { value: 0 },
      uBounds: { value: new THREE.Vector4(bounds.minX, bounds.minZ, bounds.sizeX, bounds.sizeZ) },
      uSunXZ: { value: new THREE.Vector2(sunDir.x, sunDir.z).normalize() },
    };
    this.pass = new FullscreenPass(passMaterial(frag, this.uniforms));
    this.list = [];
  }

  render(renderer, sources) {
    this.list.length = 0;
    for (const s of sources) s.shadowCasters(this.list);
    const n = Math.min(MAX, this.list.length);
    for (let i = 0; i < n; i++) {
      const c = this.list[i];
      this.uniforms.uCastA.value[i].set(c.x, c.z, c.w, c.a);
      this.uniforms.uCastB.value[i].set(c.len, c.heading, 0, 0);
    }
    this.uniforms.uCount.value = n;
    this.pass.render(renderer, this.target);
  }
}
