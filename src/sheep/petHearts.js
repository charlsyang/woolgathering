import * as THREE from 'three';
import common from '../shaders/common.glsl?raw';
import { rnd, rr, clamp, smooth } from '../utils/random.js';

const MAX_HEARTS = 64;
const camRightTmp = new THREE.Vector3();

// Exact user-supplied hand-drawn heart SVG (viewBox 0 0 156 144)
const HEART_SVG_PATH =
  'M126.161 0.165294C139.063 -1.39447 150.307 8.29924 153.894 20.1733C159.912 40.0946 150.97 56.7883 140.165 72.7085C136.759 77.7599 133.198 82.7053 129.488 87.5377C119.122 100.953 107.612 114.81 101.23 130.676C100.231 133.164 99.2706 135.667 98.3502 138.185C97.8216 139.626 97.0011 142.993 95.6286 143.416C95.4969 143.336 95.4229 143.273 95.3537 143.133C85.9661 124.194 60.8694 103.854 43.4903 91.9317C29.7271 81.4861 9.79408 66.8196 2.95303 50.5054C-0.880623 41.569 -0.985598 31.4714 2.66141 22.4574C6.09652 14.08 12.9573 7.63971 21.2817 4.19527C29.6328 0.718144 39.0332 0.755586 47.3562 4.29934C60.2632 9.7417 69.6441 19.9432 77.3609 31.3183C79.3834 34.2996 81.451 36.9569 82.8164 40.2937C83.8787 37.9901 84.6085 35.2766 85.5535 32.8749C92.4062 15.4595 106.785 1.46803 126.161 0.165294Z';

export const DEFAULT_HEART_COLOR = '#ff80a4';

export const DEFAULT_HEART_CONFIG = {
  color: DEFAULT_HEART_COLOR,
  brightness: 3.0,
  saturation: 0.98,
  colorVariation: 0.35,
  edgeGlow: 1.2,
  auraStrength: 0.44,
  innerGlow: 1.0,
  opacity: 0.8,

  burstScale: 0.63,
  heroSize: [0.50, 0.62],
  trailSize: [0.11, 0.23],
  trailCount: [2, 4],
  tailTaper: 0.26,

  riseSpeed: [0.69, 0.81],
  trailLagSpeed: [0.72, 0.86],
  trailSpreadX: [0.06, 0.26],
  minSpacingX: 0.13,
  spawnDelay: [0.18, 0.26],
  startHeight: 0.32,
  heroLifetime: [1.05, 1.40],
  trailLifetime: [0.60, 1.05],

  tiltRange: 0.20,
  sparkleAmount: 0.16,
  mirrorRandom: true,
};

function boxBlur(src, w, h, radius) {
  const tmp = new Float32Array(w * h);
  const dst = new Float32Array(w * h);
  const inv = 1 / (radius * 2 + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) sum += src[row + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum * inv;
      sum += src[row + clamp(x + radius + 1, 0, w - 1)] - src[row + clamp(x - radius, 0, w - 1)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) sum += tmp[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum * inv;
      sum += tmp[clamp(y + radius + 1, 0, h - 1) * w + x] - tmp[clamp(y - radius, 0, h - 1) * w + x];
    }
  }
  return dst;
}

// Rasterize the exact SVG path into an RGBA texture:
//   R = crisp-soft exact heart silhouette
//   G = soft inner highlight core (deep inside silhouette)
//   B = smooth Gaussian-like aura halo hugging the exact SVG shape
function createHeartTexture() {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const ctx = c.getContext('2d');

  const scale = (N * 0.60) / 156;
  const ox = (N - 156 * scale) * 0.5;
  const oy = (N - 144 * scale) * 0.5;

  ctx.clearRect(0, 0, N, N);
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fill(new Path2D(HEART_SVG_PATH));
  ctx.restore();

  const img = ctx.getImageData(0, 0, N, N);
  const raw = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) raw[i] = img.data[i * 4 + 3] / 255;

  const core = boxBlur(raw, N, N, 1);
  const innerBlur = boxBlur(boxBlur(raw, N, N, 10), N, N, 10);
  let aura = boxBlur(raw, N, N, 10);
  aura = boxBlur(aura, N, N, 10);
  aura = boxBlur(aura, N, N, 8);

  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const r = Math.min(255, Math.round(core[i] * 255));
    const g = Math.min(255, Math.round(Math.pow(clamp(innerBlur[i], 0, 1), 1.35) * core[i] * 255));
    const b = Math.min(255, Math.round(clamp(aura[i] * 1.15, 0, 1) * 255));
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.flipY = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const vert = /* glsl */ `
in vec3 aCenter;
in vec4 aMeta;  // x: size, y: alpha, z: tilt, w: mirror (+1 or -1)
in vec2 aStyle; // x: warmth tint (-1..1), y: sparkle shimmer (0..1)
out vec2 vUv;
out float vAlpha;
out float vWarmth;
out float vSparkle;
out vec3 vW;

void main() {
  vUv = vec2(position.x * aMeta.w + 0.5, position.y + 0.5);
  vAlpha = aMeta.y;
  vWarmth = aStyle.x;
  vSparkle = aStyle.y;
  float ct = cos(aMeta.z);
  float st = sin(aMeta.z);
  vec2 rot = vec2(
    position.x * ct - position.y * st,
    position.x * st + position.y * ct
  ) * aMeta.x;
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp    = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w = aCenter + camRight * rot.x + camUp * rot.y;
  vW = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}
`;

const frag = /* glsl */ `
uniform sampler2D uHeartTex;
uniform vec3 uHeartColor;
uniform float uHeartBright;
uniform float uHeartSat;
uniform float uHeartColorVar;
uniform float uHeartEdgeGlow;
uniform float uHeartAura;
uniform float uHeartInnerGlow;
uniform float uHeartOpacity;
in vec2 vUv;
in float vAlpha;
in float vWarmth;
in float vSparkle;
in vec3 vW;
layout(location = 0) out vec4 outColor;

vec3 adjustSat(vec3 c, float sat) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return max(mix(vec3(l), c, sat), vec3(0.0));
}

void main() {
  if (vAlpha <= 0.002) discard;
  vec3 m = texture(uHeartTex, vUv).rgb;
  float core = m.r;
  float inner = m.g;
  float aura = m.b;

  float aCore = core * uHeartOpacity;
  float aAura = aura * (uHeartAura + 0.08 * vSparkle * step(0.001, uHeartAura));
  float a = clamp(aCore + aAura * (1.0 - aCore), 0.0, 1.0) * vAlpha;
  if (a < 0.004) discard;

  // Base color with subtle per-heart warm/cool variation
  vec3 shift = vec3(1.0 + 0.14 * vWarmth * uHeartColorVar,
                    1.0 + 0.24 * vWarmth * uHeartColorVar,
                    1.0 - 0.18 * vWarmth * uHeartColorVar);
  vec3 baseCol = adjustSat(uHeartColor * shift, uHeartSat) * uHeartBright;
  vec3 innerCol = mix(baseCol, baseCol * 0.55 + vec3(0.85, 0.62, 0.74) * uHeartBright, clamp(uHeartInnerGlow, 0.0, 1.0));
  innerCol *= 1.0 + 0.14 * vSparkle;

  float edgeRim = clamp(core * (1.0 - inner), 0.0, 1.0);
  vec3 rimCol = mix(baseCol, vec3(1.0, 0.52, 0.78) * uHeartBright, 0.35);
  vec3 heartCol = mix(baseCol, innerCol, inner) + rimCol * edgeRim * uHeartEdgeGlow;
  vec3 auraCol = mix(baseCol, vec3(1.0, 0.45, 0.75) * uHeartBright, 0.25) * 1.08;

  vec3 col = mix(auraCol, heartCol, clamp(core * 1.15, 0.0, 1.0));
  col = applyHaze(col, vW, cameraPosition);

  outColor = vec4(col, a);
}
`;

const colorTmp = new THREE.Color();

export class PetHearts {
  constructor(sharedUniforms, camera) {
    this.camera = camera;
    this.particles = [];
    this.heartTex = createHeartTexture();

    this.config = {
      ...DEFAULT_HEART_CONFIG,
      heroSize: [...DEFAULT_HEART_CONFIG.heroSize],
      trailSize: [...DEFAULT_HEART_CONFIG.trailSize],
      trailCount: [...DEFAULT_HEART_CONFIG.trailCount],
      riseSpeed: [...DEFAULT_HEART_CONFIG.riseSpeed],
      trailLagSpeed: [...DEFAULT_HEART_CONFIG.trailLagSpeed],
      trailSpreadX: [...DEFAULT_HEART_CONFIG.trailSpreadX],
      spawnDelay: [...DEFAULT_HEART_CONFIG.spawnDelay],
      heroLifetime: [...DEFAULT_HEART_CONFIG.heroLifetime],
      trailLifetime: [...DEFAULT_HEART_CONFIG.trailLifetime],
    };

    colorTmp.set(DEFAULT_HEART_COLOR);
    this.uniforms = {
      ...sharedUniforms,
      uHeartTex: { value: this.heartTex },
      uHeartColor: { value: new THREE.Vector3(colorTmp.r, colorTmp.g, colorTmp.b) },
      uHeartBright: { value: this.config.brightness },
      uHeartSat: { value: this.config.saturation },
      uHeartColorVar: { value: this.config.colorVariation },
      uHeartEdgeGlow: { value: this.config.edgeGlow },
      uHeartAura: { value: this.config.auraStrength },
      uHeartInnerGlow: { value: this.config.innerGlow },
      uHeartOpacity: { value: this.config.opacity },
    };

    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.attributes.position = plane.attributes.position;

    this.centers = new Float32Array(MAX_HEARTS * 3);
    this.metas = new Float32Array(MAX_HEARTS * 4);
    this.styles = new Float32Array(MAX_HEARTS * 2);
    this.centerAttr = new THREE.InstancedBufferAttribute(this.centers, 3);
    this.metaAttr = new THREE.InstancedBufferAttribute(this.metas, 4);
    this.styleAttr = new THREE.InstancedBufferAttribute(this.styles, 2);
    this.centerAttr.setUsage(THREE.DynamicDrawUsage);
    this.metaAttr.setUsage(THREE.DynamicDrawUsage);
    this.styleAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCenter', this.centerAttr);
    geo.setAttribute('aMeta', this.metaAttr);
    geo.setAttribute('aStyle', this.styleAttr);
    geo.instanceCount = 0;

    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: this.uniforms,
      vertexShader: common + vert,
      fragmentShader: common + frag,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 10;
    this.geo = geo;
  }

  setColorLinear(r, g, b) {
    this.uniforms.uHeartColor.value.set(r, g, b);
  }

  applyConfig(partial) {
    Object.assign(this.config, partial);
    const u = this.uniforms;
    u.uHeartBright.value = this.config.brightness;
    u.uHeartSat.value = this.config.saturation;
    u.uHeartColorVar.value = this.config.colorVariation;
    u.uHeartEdgeGlow.value = this.config.edgeGlow;
    u.uHeartAura.value = this.config.auraStrength;
    u.uHeartInnerGlow.value = this.config.innerGlow;
    u.uHeartOpacity.value = this.config.opacity;
  }

  pushParticle(spec) {
    if (this.particles.length >= MAX_HEARTS) {
      this.particles.shift();
    }
    this.particles.push(spec);
  }

  // Meteor-like rising composition (wind-free, straight upward):
  // 1 bigger hero heart leads out first, followed by trailing smaller hearts.
  spawnBurst(headPos, sheepScale = 1.25) {
    if (this.camera) {
      camRightTmp.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
    } else {
      camRightTmp.set(1, 0, 0);
    }

    const cfg = this.config;
    const sc = cfg.burstScale;
    const baseY = headPos.y + cfg.startHeight * sheepScale;
    const heroRise = rr(cfg.riseSpeed[0], cfg.riseSpeed[1]);
    const heroMirror = cfg.mirrorRandom && rnd() < 0.5 ? -1 : 1;

    // 1) Leading hero heart
    this.pushParticle({
      x: headPos.x,
      y: baseY + 0.10 * sc,
      z: headPos.z,
      vy: heroRise,
      delay: 0,
      age: 0,
      maxAge: rr(cfg.heroLifetime[0], cfg.heroLifetime[1]),
      size: rr(cfg.heroSize[0], cfg.heroSize[1]) * sc,
      mirror: heroMirror,
      warmth: rr(-0.5, 0.5),
      tilt: rr(-cfg.tiltRange * 0.5, cfg.tiltRange * 0.5),
      phase: rnd() * 6.283,
      isCompanion: false,
    });

    // 2) Trailing smaller companion hearts
    const minC = Math.round(Math.min(cfg.trailCount[0], cfg.trailCount[1]));
    const maxC = Math.round(Math.max(cfg.trailCount[0], cfg.trailCount[1]));
    const count = minC + Math.floor(rnd() * (maxC - minC + 1));
    let sideSign = rnd() < 0.5 ? 1 : -1;
    let cumDelay = cfg.spawnDelay[0];
    const placed = [];

    for (let i = 0; i < count; i++) {
      const frac = i / Math.max(1, count - 1);
      const delay = cumDelay + rr(0, Math.max(0.01, (cfg.spawnDelay[1] - cfg.spawnDelay[0]) * 0.6));
      cumDelay += rr(cfg.spawnDelay[0], cfg.spawnDelay[1]);

      const size = rr(cfg.trailSize[0], cfg.trailSize[1]) * (1.04 - cfg.tailTaper * frac) * sc;

      let sx = 0;
      const spreadMin = cfg.trailSpreadX[0] * sc;
      const spreadMax = Math.max(spreadMin, cfg.trailSpreadX[1] * sc);
      const minGap = cfg.minSpacingX * sc;
      for (let tries = 0; tries < 8; tries++) {
        const cand = sideSign * rr(spreadMin, spreadMax) + rr(-0.04, 0.04) * sc;
        const tooClose = placed.some((prev) => Math.abs(prev.sx - cand) < minGap && Math.abs(prev.i - i) <= 1);
        sx = cand;
        if (!tooClose) break;
      }
      sideSign = -sideSign;
      placed.push({ sx, i });

      const lagRatio = rr(cfg.trailLagSpeed[0], cfg.trailLagSpeed[1]) * (1.0 - 0.06 * frac);
      const vy = heroRise * lagRatio;
      const startY = baseY + (0.04 + rr(-0.02, 0.04)) * sc;

      this.pushParticle({
        x: headPos.x + camRightTmp.x * sx,
        y: startY,
        z: headPos.z + camRightTmp.z * sx,
        vy,
        delay,
        age: 0,
        maxAge: rr(cfg.trailLifetime[0], cfg.trailLifetime[1]),
        size,
        mirror: cfg.mirrorRandom && rnd() < 0.5 ? -1 : 1,
        warmth: rr(-1.0, 1.0),
        tilt: (sx >= 0 ? -1 : 1) * rr(cfg.tiltRange * 0.25, cfg.tiltRange),
        phase: rnd() * 6.283,
        isCompanion: true,
      });
    }
  }

  update(dt) {
    const sparkleAmt = this.config.sparkleAmount;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (p.delay > 0) {
        p.delay = Math.max(0, p.delay - dt);
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy *= Math.exp(-dt * 0.42);
      p.y += Math.max(0.14, p.vy) * dt;
    }

    let visibleCount = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.delay > 0) continue;
      const u = clamp(p.age / p.maxAge, 0, 1);

      const growDur = p.isCompanion ? 0.14 : 0.18;
      const grow = smooth(0.0, growDur, u);
      const popOver = 1.0 + (p.isCompanion ? 0.14 : 0.06) * Math.sin(clamp(u / (growDur * 1.4), 0, 1) * Math.PI);
      const shrink = 1.0 - 0.18 * smooth(0.64, 1.0, u);
      const twinkle = p.isCompanion
        ? (1.0 - sparkleAmt + sparkleAmt * (0.5 + 0.5 * Math.sin(p.age * 12.5 + p.phase)))
        : 1.0;

      const size = p.size * (0.22 + 0.78 * grow) * popOver * shrink * (p.isCompanion ? (0.92 + 0.08 * twinkle) : 1.0);
      const alpha = smooth(0.0, 0.12, u) * (1.0 - smooth(0.52, 1.0, u)) * twinkle;

      const c3 = visibleCount * 3;
      this.centers[c3] = p.x;
      this.centers[c3 + 1] = p.y;
      this.centers[c3 + 2] = p.z;

      const m4 = visibleCount * 4;
      this.metas[m4] = size;
      this.metas[m4 + 1] = alpha;
      this.metas[m4 + 2] = p.tilt;
      this.metas[m4 + 3] = p.mirror;

      const s2 = visibleCount * 2;
      this.styles[s2] = p.warmth;
      this.styles[s2 + 1] = p.isCompanion ? twinkle : 0.0;

      visibleCount++;
    }

    this.geo.instanceCount = visibleCount;
    this.mesh.visible = visibleCount > 0;
    if (visibleCount > 0) {
      this.centerAttr.needsUpdate = true;
      this.metaAttr.needsUpdate = true;
      this.styleAttr.needsUpdate = true;
    }
  }
}
