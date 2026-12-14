import * as THREE from 'three';
import { FullscreenPass, passMaterial } from '../core/fullscreen.js';

// scene (MSAA, HDR) ─┐
// clouds (½ res) ────┼─► composite (colour + signed CoC) ─► bokeh (½ res) ─► final
//                    │                                   └──────────────────┘
const compositeFrag = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uSceneDepth;
uniform sampler2D uCloud;
uniform sampler2D uCloudDepth;
uniform vec2 uCloudSize;
uniform float uNear;
uniform float uFar;
uniform float uFocus;
uniform float uAperture;
uniform float uMaxCoc;
in vec2 vUv;
out vec4 outColor;

float linZ(float d) {
  float zn = d * 2.0 - 1.0;
  return 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear));
}

void main() {
  vec3 scene = texture(uScene, vUv).rgb;
  float zb = texture(uSceneDepth, vUv).r;
  float sz = zb >= 0.99999 ? 1e5 : linZ(zb);

  // Depth-aware upsample of the half-res clouds: ignore taps whose cloud
  // lies behind this pixel's surface (keeps hill silhouettes crisp).
  vec2 hp = vUv * uCloudSize - 0.5;
  vec2 f = fract(hp);
  vec2 base = floor(hp);
  vec4 acc = vec4(0.0);
  float accZ = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i & 1), float(i >> 1));
    vec2 uv = (base + o + 0.5) / uCloudSize;
    vec4 c = texture(uCloud, uv);
    vec2 cd = texture(uCloudDepth, uv).rg;
    float w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
    if (c.a > 0.001 && cd.r > sz * 1.03 + 0.3) w = 0.0;
    acc += c * w;
    accZ += cd.r * c.a * w;
  }
  vec3 col = scene * (1.0 - acc.a) + acc.rgb;
  // Guard against any NaN/Inf from GPU edge cases propagating into bokeh/bloom.
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
  col = clamp(col, vec3(0.0), vec3(48.0));
  float cz = acc.a > 1e-4 ? accZ / acc.a : sz;
  float z = max(mix(sz, cz, clamp(acc.a * 1.4, 0.0, 1.0)), uNear);
  float coc = clamp(uAperture * (1.0 - uFocus / z), -uMaxCoc, uMaxCoc);
  outColor = vec4(col, coc);
}`;

// Single-pass scatter-as-gather bokeh (after Dennis Gustafsson) on a golden
// angle spiral, for smooth round discs. CoC is in full-res pixels at 1080p.
const bokehFrag = /* glsl */ `
uniform sampler2D uColor;
uniform vec2 uTexel;
uniform float uCocToPx;
uniform float uMaxRadius;
in vec2 vUv;
out vec4 outColor;
const float GOLDEN = 2.39996323;
const float RAD_SCALE = 0.78;

void main() {
  vec4 c0 = texture(uColor, vUv);
  float centerSize = abs(c0.a) * uCocToPx;
  vec3 color = c0.rgb;
  float tot = 1.0;
  float fg = 0.0;
  float radius = RAD_SCALE;
  for (float ang = 0.0; radius < uMaxRadius; ang += GOLDEN) {
    vec2 tc = vUv + vec2(cos(ang), sin(ang)) * uTexel * radius;
    vec4 s = texture(uColor, tc);
    float sampleSize = abs(s.a) * uCocToPx;
    if (s.a > c0.a) sampleSize = clamp(sampleSize, 0.0, centerSize * 2.0);
    float m = smoothstep(radius - 0.5, radius + 0.5, sampleSize);
    // a gentle highlight boost so bright petals bloom into discs
    vec3 srgb = clamp(s.rgb, vec3(0.0), vec3(48.0));
    float lum = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 sc = srgb * (1.0 + 0.35 * smoothstep(1.2, 4.0, lum));
    color += mix(color / tot, sc, m);
    tot += 1.0;
    if (s.a < c0.a - 0.75) fg += m;
    radius += RAD_SCALE / radius;
  }
  color /= tot;
  float blend = max(smoothstep(0.4, 1.4, centerSize), clamp(fg / tot * 5.0, 0.0, 1.0));
  outColor = vec4(color, blend);
}`;

const bloomDownFrag = /* glsl */ `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uThreshold;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c = max(c * 0.25, vec3(0.0));
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
  if (uThreshold > 0.0) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= smoothstep(uThreshold, uThreshold * 2.5, l);
  }
  outColor = vec4(c, 1.0);
}`;

const bloomUpFrag = /* glsl */ `
uniform sampler2D uSrc;
uniform sampler2D uBase;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uSrc, vUv + uTexel * vec2(-1.0, 0.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(1.0, 0.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(0.0, -1.0)).rgb;
  c += texture(uSrc, vUv + uTexel * vec2(0.0, 1.0)).rgb;
  outColor = vec4(c * 0.25 + texture(uBase, vUv).rgb, 1.0);
}`;

const finalFrag = /* glsl */ `
uniform sampler2D uSharp;
uniform sampler2D uBlur;
uniform sampler2D uBloom;
uniform float uExposure;
uniform float uTime;
uniform vec2 uAspect;
in vec2 vUv;
out vec4 outColor;

// ACES fitted (Stephen Hill)
vec3 RRTAndODTFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}
vec3 aces(vec3 c) {
  const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  return clamp(outM * RRTAndODTFit(inM * c), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) {
  vec3 sc = max(c, vec3(0.0));
  return mix(sc * 12.92, 1.055 * pow(max(sc, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, sc));
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec4 s = texture(uSharp, vUv);
  vec4 b = texture(uBlur, vUv);
  vec3 col = mix(s.rgb, b.rgb, b.a);
  col += texture(uBloom, vUv).rgb * 0.09;
  col *= uExposure;
  // Grade: lift the shadows toward lilac, warm the highlights.
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, col * vec3(0.92, 0.9, 1.12) + vec3(0.006, 0.004, 0.012), 1.0 - smoothstep(0.0, 0.35, l));
  col = aces(col);
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.08);
  vec2 q = (vUv - 0.5) * uAspect;
  col *= 1.0 - 0.28 * smoothstep(0.35, 1.05, length(q));
  col = toSRGB(clamp(col, 0.0, 1.0));
  col += (hash(vUv * 1000.0 + fract(uTime) * 61.0) - 0.5) / 255.0 * 1.5;
  outColor = vec4(col, 1.0);
}`;

export class Pipeline {
  constructor(renderer, quality) {
    this.renderer = renderer;
    this.quality = quality;
    const hdr = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.sceneRT = new THREE.WebGLRenderTarget(4, 4, {
      ...hdr,
      samples: quality.msaa,
      depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType),
    });
    this.compRT = new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: false });
    this.dofRT = new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: false });
    this.bloomRTs = [0, 1, 2, 3, 4].map(() => new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: false }));
    this.bloomUpRTs = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: false }));

    this.composite = new FullscreenPass(passMaterial(compositeFrag, {
      uScene: { value: this.sceneRT.texture },
      uSceneDepth: { value: this.sceneRT.depthTexture },
      uCloud: { value: null },
      uCloudDepth: { value: null },
      uCloudSize: { value: new THREE.Vector2() },
      uNear: { value: 0.1 }, uFar: { value: 4000 },
      uFocus: { value: 24 }, uAperture: { value: 3.6 }, uMaxCoc: { value: 15 },
    }));
    this.bokeh = new FullscreenPass(passMaterial(bokehFrag, {
      uColor: { value: this.compRT.texture },
      uTexel: { value: new THREE.Vector2() },
      uCocToPx: { value: 0.5 },
      uMaxRadius: { value: 8 },
    }));
    this.bloomDown = new FullscreenPass(passMaterial(bloomDownFrag, {
      uSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 },
    }));
    this.bloomUp = new FullscreenPass(passMaterial(bloomUpFrag, {
      uSrc: { value: null }, uBase: { value: null }, uTexel: { value: new THREE.Vector2() },
    }));
    this.final = new FullscreenPass(passMaterial(finalFrag, {
      uSharp: { value: this.compRT.texture },
      uBlur: { value: this.dofRT.texture },
      uBloom: { value: null },
      uExposure: { value: 1.0 },
      uTime: { value: 0 },
      uAspect: { value: new THREE.Vector2(1, 1) },
    }));
  }

  setSize(w, h, cssH) {
    this.sceneRT.setSize(w, h);
    this.compRT.setSize(w, h);
    // DoF runs near 540-720 px tall regardless of device pixel ratio.
    const dofScale = Math.min(0.5, 720 / h);
    const dw = Math.max(1, Math.round(w * dofScale)), dh = Math.max(1, Math.round(h * dofScale));
    this.dofRT.setSize(dw, dh);
    this.bokeh.material.uniforms.uTexel.value.set(1 / dw, 1 / dh);
    // CoC values are authored for a 1080 px tall frame.
    this.bokeh.material.uniforms.uCocToPx.value = dh / 1080;
    let bw = dw, bh = dh;
    this.bloomRTs.forEach((rt) => { bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1); rt.setSize(bw, bh); });
    this.bloomUpRTs.forEach((rt, i) => rt.setSize(this.bloomRTs[i].width, this.bloomRTs[i].height));
    this.final.material.uniforms.uAspect.value.set(w / h, 1);
    this.size = { w, h, dw, dh };
  }

  render(scene, camera, clouds, time, params) {
    const r = this.renderer;
    r.setRenderTarget(this.sceneRT);
    r.clear();
    r.render(scene, camera);

    clouds.render(r, camera, this.sceneRT.depthTexture);

    const cu = this.composite.material.uniforms;
    cu.uCloud.value = clouds.colorTexture;
    cu.uCloudDepth.value = clouds.depthTexture;
    cu.uCloudSize.value.set(clouds.target.width, clouds.target.height);
    cu.uNear.value = camera.near; cu.uFar.value = camera.far;
    cu.uFocus.value = params.focus;
    cu.uAperture.value = params.aperture;
    cu.uMaxCoc.value = params.maxCoc;
    this.composite.render(r, this.compRT);

    const bu = this.bokeh.material.uniforms;
    bu.uMaxRadius.value = params.maxCoc * bu.uCocToPx.value;
    this.bokeh.render(r, this.dofRT);

    // Bloom chain from the blurred frame.
    let src = this.dofRT.texture, sw = this.size.dw, sh = this.size.dh;
    const dn = this.bloomDown.material.uniforms;
    this.bloomRTs.forEach((rt, i) => {
      dn.uSrc.value = src; dn.uTexel.value.set(1 / sw, 1 / sh); dn.uThreshold.value = i === 0 ? 0.9 : 0;
      this.bloomDown.render(r, rt);
      src = rt.texture; sw = rt.width; sh = rt.height;
    });
    const up = this.bloomUp.material.uniforms;
    let low = this.bloomRTs[4].texture;
    for (let i = 3; i >= 0; i--) {
      const rt = this.bloomUpRTs[i];
      up.uSrc.value = low; up.uBase.value = this.bloomRTs[i].texture;
      up.uTexel.value.set(1 / this.bloomRTs[i + 1].width, 1 / this.bloomRTs[i + 1].height);
      this.bloomUp.render(r, rt);
      low = rt.texture;
    }

    const fu = this.final.material.uniforms;
    fu.uBloom.value = low;
    fu.uTime.value = time;
    fu.uExposure.value = params.exposure;
    this.final.render(r, null);
  }
}
