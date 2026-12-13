import * as THREE from 'three';
import common from '../shaders/common.glsl?raw';
import sheepVert from '../shaders/sheep.vert.glsl?raw';
import sheepFrag from '../shaders/sheep.frag.glsl?raw';
import { buildBody, buildHead, buildLeg } from './sheepGeometry.js';
import { HEAD_PIVOT, LEG_HIPS, SHEEP_SCALE } from './sheepShape.js';
import { terrainHeight, terrainNormal } from '../world/heightfield.js';
import { rnd, rr, clamp, smooth, wrapPi } from '../utils/random.js';

const UP = new THREE.Vector3(0, 1, 0);
const qY = new THREE.Quaternion(), qT = new THREE.Quaternion(), nTmp = new THREE.Vector3();

// The stage: the part of the meadow we can see between the bank and the crest.
function onStage(x, z) {
  const d = -z;
  return d > 15 && d < 46 && Math.abs(x) < d * 0.42 - 1;
}

export class Flock {
  constructor(sharedUniforms, noiseTex, quality, camera) {
    this.camera = camera;
    this.sheep = [];
    this.flocks = [];
    this.shared = { ...sharedUniforms, uNoise: { value: noiseTex }, uFurLen: { value: 0.036 } };
    this.geo = {
      body: buildBody(quality.shells),
      bodyFar: buildBody(0),
      head: [buildHead(false, quality.shells), buildHead(true, quality.shells)],
      headFar: [buildHead(false, 0), buildHead(true, 0)],
      leg: [buildLeg(false), buildLeg(true)],
    };
    this.group = new THREE.Group();

    this.makeFlock(-6, -24, 6);
    this.makeFlock(10, -33, 7);
    this.makeFlock(-14, -40, 4);
    this.makeFlock(-70, -150, 9, true);
    this.makeFlock(60, -165, 7, true);
  }

  makeFlock(x, z, n, far = false) {
    const f = { x, z, hx: x, hz: z, gx: x, gz: z, timer: rr(8, 25), r: far ? 9 + n : 3.5 + n * 0.5, far };
    this.flocks.push(f);
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * f.r;
      this.spawn(x + Math.cos(a) * d, z + Math.sin(a) * d, { flock: f });
    }
  }

  spawn(x, z, opts = {}) {
    const dark = rnd() < 0.55 ? 1 : 0;
    const sc = opts.scale ?? SHEEP_SCALE * rr(0.88, 1.08);
    const far = !opts.hatch && Math.hypot(x, z) > 80;
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: {
        ...this.shared,
        uRoot: { value: new THREE.Vector3() },
        uFade: { value: 1 },
        uNoiseSeed: { value: rnd() * 10 },
      },
      vertexShader: common + sheepVert,
      fragmentShader: common + sheepFrag,
    });
    const root = new THREE.Group();
    const inner = new THREE.Group();
    root.add(inner);
    const body = new THREE.Mesh(far ? this.geo.bodyFar : this.geo.body, mat);
    inner.add(body);
    const headPivot = new THREE.Group();
    headPivot.position.set(...HEAD_PIVOT);
    const head = new THREE.Mesh((far ? this.geo.headFar : this.geo.head)[dark], mat);
    headPivot.add(head);
    inner.add(headPivot);
    const legs = LEG_HIPS.map((h) => {
      const l = new THREE.Mesh(this.geo.leg[dark], mat);
      l.position.set(...h);
      inner.add(l);
      return l;
    });
    for (const m of [body, head, ...legs]) m.frustumCulled = false;
    this.group.add(root);

    let flock = opts.flock;
    if (!flock) {
      let best = null, bd = 40;
      for (const f of this.flocks) {
        if (f.far) continue;
        const d = Math.hypot(f.x - x, f.z - z);
        if (d < bd) { bd = d; best = f; }
      }
      flock = best || { x, z, hx: x, hz: z, gx: x, gz: z, timer: 1e9, r: 4, solo: true };
    }
    const hatch = !!opts.hatch;
    const s = {
      root, inner, body, headPivot, head, legs, mat, x, z, dark,
      heading: opts.heading ?? rnd() * 6.283,
      speed: 0, walk: 0.6, state: hatch ? 'hatch' : (rnd() < 0.6 ? 'graze' : 'idle'),
      timer: hatch ? 2.6 : rr(1, 8), tx: x, tz: z, flock, phase: rnd() * 6.283, sc,
      hp: 0, hy: 0, seed: rnd() * 100, age: hatch ? 0 : 99, hatch,
      pop: hatch ? 0.001 : 1, popV: hatch ? 4.2 : 0, fade: 1, hopY: 0, hopV: 0, leaving: false,
      squash: 0, squashV: hatch ? -2.0 : 0,
    };
    mat.uniforms.uFade.value = s.fade;
    this.sheep.push(s);
    if (this.sheep.length > 56) {
      const old = this.sheep.find((o) => !o.leaving && !o.hatch && !o.flock.far);
      if (old) old.leaving = true;
    }
    return s;
  }

  // A condensed cloud piece becomes a sheep at exactly its pose.
  hatchFrom(piece) {
    const s = this.spawn(piece.p.x, piece.p.z, { hatch: true, heading: piece.heading, scale: piece.scale });
    this.place(s, 0, 0);
    return s;
  }

  get count() { return this.sheep.filter((s) => !s.leaving).length; }

  update(dt, time) {
    for (const f of this.flocks) {
      if (f.solo) continue;
      f.timer -= dt;
      if (f.timer < 0) {
        f.timer = rr(18, 40);
        const gx = f.hx + rr(-8, 8), gz = f.hz + rr(-6, 6);
        if (f.far || onStage(gx, gz)) { f.gx = gx; f.gz = gz; }
      }
      const dx = f.gx - f.x, dz = f.gz - f.z, d = Math.hypot(dx, dz);
      if (d > 0.5) { f.x += dx / d * 0.25 * dt; f.z += dz / d * 0.25 * dt; }
    }
    for (const s of this.sheep) this.think(s, dt);
    // keep a little personal space
    const sh = this.sheep;
    for (let i = 0; i < sh.length; i++) {
      for (let j = i + 1; j < sh.length; j++) {
        const a = sh[i], b = sh[j];
        const ex = b.x - a.x, ez = b.z - a.z, d2 = ex * ex + ez * ez, min = 1.5 * (a.sc + b.sc) * 0.5;
        if (d2 < min * min && d2 > 1e-4) {
          const dl = Math.sqrt(d2), push = (min - dl) * 0.5 * Math.min(1, dt * 5) / dl;
          if (a.state !== 'hatch') { a.x -= ex * push; a.z -= ez * push; }
          if (b.state !== 'hatch') { b.x += ex * push; b.z += ez * push; }
        }
      }
    }
    for (let i = this.sheep.length - 1; i >= 0; i--) this.place(this.sheep[i], dt, time);
  }

  think(s, dt) {
    s.age += dt;
    s.timer -= dt;
    if (s.state === 'hatch') {
      s.speed = 0;
      if (s.timer < 0) { s.state = 'idle'; s.timer = rr(0.5, 2); }
      return;
    }
    if (s.state === 'walk') {
      const dx = s.tx - s.x, dz = s.tz - s.z, dist = Math.hypot(dx, dz);
      const da = wrapPi(Math.atan2(dx, dz) - s.heading);
      s.heading += clamp(da, -1.8 * dt, 1.8 * dt);
      s.walk = dist > 8 ? 1.4 : 0.55;
      s.speed += (s.walk * Math.max(0.15, Math.cos(da)) - s.speed) * Math.min(1, dt * 3);
      if (dist < 0.7 || s.timer < 0) { s.state = Math.random() < 0.7 ? 'graze' : 'idle'; s.timer = 2.5 + Math.random() * 8; }
    } else {
      s.speed += (0 - s.speed) * Math.min(1, dt * 4);
      if (s.timer < 0) {
        const f = s.flock, far = Math.hypot(f.x - s.x, f.z - s.z) > f.r * 1.4;
        if (far || Math.random() < 0.5) {
          const a = Math.random() * 6.283, rad = Math.sqrt(Math.random()) * f.r;
          s.tx = f.x + Math.cos(a) * rad; s.tz = f.z + Math.sin(a) * rad;
          s.state = 'walk'; s.timer = far ? 40 : 5 + Math.random() * 9;
        } else {
          s.state = s.state === 'graze' ? 'idle' : 'graze';
          s.timer = 2 + Math.random() * 7;
        }
      }
    }
    s.x += Math.sin(s.heading) * s.speed * dt;
    s.z += Math.cos(s.heading) * s.speed * dt;
  }

  place(s, dt, time) {
    const gy = terrainHeight(s.x, s.z);
    terrainNormal(s.x, s.z, nTmp);
    nTmp.lerp(UP, 0.4).normalize();
    qT.setFromUnitVectors(UP, nTmp);
    qY.setFromAxisAngle(UP, s.heading);
    qT.multiply(qY);
    s.root.position.set(s.x, gy, s.z);
    s.root.quaternion.copy(qT);
    s.root.scale.setScalar(s.sc);
    s.mat.uniforms.uRoot.value.set(s.x, gy, s.z);

    // Hatching: the fleece is already solid in place; head and legs pop out of it.
    let partScale = 1, headOut = 0;
    if (s.hatch && s.age < 2.8) {
      s.fade = 1;
      const t = s.age - 0.06;
      if (t > 0) {
        s.popV += (180 * (1 - s.pop) - 10.5 * s.popV) * dt;
        s.pop += s.popV * dt;
      }
      s.squashV += (-130 * s.squash - 9.5 * s.squashV) * dt;
      s.squash += s.squashV * dt;
      partScale = Math.max(0.001, s.pop);
      headOut = (1 - Math.min(1, s.pop)) * 0.24;
      if (s.age > 0.58 && s.age < 0.6 + dt) s.hopV = 2.4;
    } else if (s.hatch) {
      s.hatch = false;
      s.fade = 1;
      s.squash = 0;
      partScale = 1;
    }
    if (s.leaving) {
      s.fade = Math.max(0, s.fade - dt * 1.4);
      if (s.fade <= 0.01) {
        this.group.remove(s.root);
        s.mat.dispose();
        const idx = this.sheep.indexOf(s);
        if (idx >= 0) this.sheep.splice(idx, 1);
        return;
      }
    }
    s.mat.uniforms.uFade.value = s.fade;

    if (s.hopY > 0 || s.hopV > 0) {
      s.hopV -= 18 * dt; s.hopY += s.hopV * dt;
      if (s.hopY < 0) { s.hopY = 0; s.hopV = 0; }
    }

    const moving = Math.min(1, s.speed / 0.5);
    s.phase += s.speed * 9.0 / s.sc * dt;
    const sw = Math.sin(s.phase) * 0.42 * moving;
    s.legs[0].rotation.x = sw; s.legs[1].rotation.x = -sw; s.legs[2].rotation.x = -sw; s.legs[3].rotation.x = sw;
    // Legs extend downward from the fleece belly as they pop out.
    for (const l of s.legs) l.scale.set(0.65 + 0.35 * Math.min(1.15, partScale), partScale, 0.65 + 0.35 * Math.min(1.15, partScale));
    s.headPivot.scale.setScalar(partScale);
    s.headPivot.position.z = HEAD_PIVOT[2] - headOut;
    const sq = s.squash || 0;
    s.body.scale.set(1 - sq * 0.45, 1 + sq * 0.75, 1 - sq * 0.45);

    const shakeT = s.age - 1.1;
    const shake = s.age < 3 && shakeT > 0 ? Math.sin(shakeT * 30) * 0.12 * Math.max(0, 1 - shakeT / 0.9) : 0;
    s.inner.position.y = s.hopY + Math.abs(Math.sin(s.phase)) * 0.02 * moving;
    s.inner.rotation.z = shake;

    let hp, hy;
    if (s.state === 'graze') { hp = 0.95 + Math.sin(time * 6 + s.seed) * 0.04; hy = Math.sin(time * 0.5 + s.seed) * 0.2; }
    else if (s.state === 'walk') { hp = 0.12 + Math.sin(s.phase * 2) * 0.03; hy = 0; }
    else if (s.state === 'hatch') { hp = -0.15; hy = Math.sin(s.age * 2.2) * 0.35 * smooth(1.6, 2.2, s.age); }
    else { hp = -0.05; hy = Math.sin(time * 0.4 + s.seed) * 0.5; }
    s.hp += (hp - s.hp) * Math.min(1, dt * 3);
    s.hy += (hy - s.hy) * Math.min(1, dt * 2.5);
    s.headPivot.rotation.set(s.hp, s.hy, 0, 'YXZ');
  }

  shadowCasters(out) {
    for (const s of this.sheep) {
      out.push({ x: s.x, z: s.z, w: 0.62 * s.sc, len: 3.4 * s.sc, a: 0.75 * s.fade, heading: s.heading });
    }
  }
}
