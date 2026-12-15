import * as THREE from 'three';
import common from '../shaders/common.glsl?raw';
import sheepVert from '../shaders/sheep.vert.glsl?raw';
import sheepFrag from '../shaders/sheep.frag.glsl?raw';
import { buildBody, buildHead, buildFrontLeg, buildHindLeg } from './sheepGeometry.js';
import { HEAD_PIVOT, LEG_HIPS, BODY_CENTER, SHEEP_SCALE } from './sheepShape.js';
import { terrainHeight, terrainNormal } from '../world/heightfield.js';
import { rnd, rr, clamp, smooth, wrapPi } from '../utils/random.js';
import { IS_COARSE } from '../config.js';

const UP = new THREE.Vector3(0, 1, 0);
const qY = new THREE.Quaternion(), qT = new THREE.Quaternion(), nTmp = new THREE.Vector3();
const pTmp = new THREE.Vector3(), pDelta = new THREE.Vector3();
const INFLATE_DURATION = 1.30;
const BODY_HIDE_U = 0.34;

// Expanded focus hillside: covers the sunlit sloping meadow (higher on the left)
// between the foreground bank and the upper crest around z ≈ -54.
function onStage(x, z) {
  const d = -z;
  return d > 15 && d < 53 && Math.abs(x) < d * 0.48 - 1;
}

// 4-beat lateral-sequence quadruped gait:
// Right Hind -> Right Front -> Left Hind -> Left Front.
// Legs spend ~64% of the stride planted in stance and ~36% lifted in swing.
const LEG_PHASE = [0.75, 0.25, 0.0, 0.5]; // FL, FR, BL, BR

function evalLegGait(phase, isFront) {
  const u = ((phase % 1) + 1) % 1;
  const stanceFrac = 0.64;
  let upper, lower;
  if (u < stanceFrac) {
    // Planted on ground, sweeping smoothly from forward reach (-rx) to rear push (+rx)
    const t = u / stanceFrac;
    const ease = t * t * (3 - 2 * t);
    upper = -0.34 + 0.68 * (0.65 * t + 0.35 * ease);
    // Slight weight-bearing yield near mid-stance; push-off extension near lift
    if (isFront) {
      lower = 0.04 + 0.08 * Math.sin(t * Math.PI) + 0.14 * smooth(0.75, 1.0, t);
    } else {
      lower = -0.05 + 0.16 * smooth(0.65, 1.0, t);
    }
  } else {
    // Swing phase: lifted clear of the grass and swung forward
    const t = (u - stanceFrac) / (1 - stanceFrac);
    const arc = Math.sin(t * Math.PI);
    const sweep = 0.5 - 0.5 * Math.cos(t * Math.PI);
    upper = 0.34 - 0.68 * sweep - (isFront ? 0.10 : 0.08) * arc;
    if (isFront) {
      // Carpus ("knee") flexes backward (+rx) during swing to lift hoof
      lower = 0.18 * (1 - t) + 0.62 * Math.pow(arc, 0.85);
    } else {
      // Hock flexes forward (-rx) as hind limb tucks forward under belly
      lower = 0.11 * (1 - t) - 0.52 * Math.pow(arc, 0.85);
    }
  }
  return { upper, lower };
}

export class Flock {
  constructor(sharedUniforms, noiseTex, quality, camera, {
    onHatchLand,
    onSheepPress,
    onSheepInflate,
    onSheepCancel,
    onSheepDeflated,
    onSheepPop,
    onSheepPetBleat,
    onSheepPetRub,
    onSheepPetHeart,
  } = {}) {
    this.camera = camera;
    this.onHatchLand = onHatchLand;
    this.onSheepPress = onSheepPress;
    this.onSheepInflate = onSheepInflate;
    this.onSheepCancel = onSheepCancel;
    this.onSheepDeflated = onSheepDeflated;
    this.onSheepPop = onSheepPop;
    this.onSheepPetBleat = onSheepPetBleat;
    this.onSheepPetRub = onSheepPetRub;
    this.onSheepPetHeart = onSheepPetHeart;
    this.pressed = null;
    this.hover = { sheep: null, x: 0, y: 0, dirX: 0, dirY: 0, strokeLen: 0, turnAcc: 0, lastTime: 0, hasPos: false };
    this.sheep = [];
    this.flocks = [];
    this.shared = { ...sharedUniforms, uNoise: { value: noiseTex }, uFurLen: { value: 0.036 } };
    this.geo = {
      body: buildBody(quality.shells),
      bodyFar: buildBody(0),
      head: [buildHead(false, quality.shells), buildHead(true, quality.shells)],
      headFar: [buildHead(false, 0), buildHead(true, 0)],
      frontLeg: [buildFrontLeg(false), buildFrontLeg(true)],
      hindLeg: [buildHindLeg(false), buildHindLeg(true)],
    };
    this.group = new THREE.Group();

    // Distributed naturally across the broad, sloping sunlit focus hillside
    this.makeFlock(-7, -23, 6);
    this.makeFlock(-15, -39, 6);
    this.makeFlock(10, -31, 6);
    this.makeFlock(1, -43, 4);
    // Distant flocks on the crossing mid-ridges
    this.makeFlock(-74, -152, 8, true);
    this.makeFlock(62, -166, 7, true);
  }

  makeFlock(x, z, n, far = false) {
    const f = { x, z, hx: x, hz: z, gx: x, gz: z, timer: rr(10, 28), r: far ? 11 + n : 4.6 + n * 0.6, far };
    this.flocks.push(f);
    for (let i = 0; i < n; i++) {
      let sx = x, sz = z;
      for (let tries = 0; tries < 28; tries++) {
        const a = rnd() * 6.283, d = Math.sqrt(rnd()) * f.r;
        const cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d;
        if (!far && !onStage(cx, cz)) continue;
        if (this.isSpotClear(cx, cz, 2.0, null)) { sx = cx; sz = cz; break; }
      }
      this.spawn(sx, sz, { flock: f });
    }
  }

  isSpotClear(x, z, minClear, ignore) {
    for (const o of this.sheep) {
      if (o === ignore || o.leaving) continue;
      const dx = o.x - x, dz = o.z - z;
      if (dx * dx + dz * dz < minClear * minClear) return false;
    }
    return true;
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
        uInflate: { value: 0 },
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

    // 2-segment articulated anatomical legs (indices 0,1 = front; 2,3 = hind)
    const legs = LEG_HIPS.map((hip, idx) => {
      const isFront = idx < 2;
      const spec = isFront ? this.geo.frontLeg[dark] : this.geo.hindLeg[dark];
      const upperPivot = new THREE.Group();
      upperPivot.position.set(...hip);
      const upperMesh = new THREE.Mesh(spec.upper, mat);
      upperMesh.frustumCulled = false;
      upperPivot.add(upperMesh);
      const lowerPivot = new THREE.Group();
      lowerPivot.position.set(0, spec.jointY, spec.jointZ);
      const lowerMesh = new THREE.Mesh(spec.lower, mat);
      lowerMesh.frustumCulled = false;
      lowerPivot.add(lowerMesh);
      upperPivot.add(lowerPivot);
      inner.add(upperPivot);
      return { upper: upperPivot, lower: lowerPivot, isFront, stanceBias: rr(-0.07, 0.07) };
    });
    body.frustumCulled = false;
    head.frustumCulled = false;
    this.group.add(root);

    let flock = opts.flock;
    if (!flock) {
      let best = null, bd = 46;
      for (const f of this.flocks) {
        if (f.far) continue;
        const d = Math.hypot(f.x - x, f.z - z);
        if (d < bd) { bd = d; best = f; }
      }
      flock = best || { x, z, hx: x, hz: z, gx: x, gz: z, timer: 1e9, r: 5, solo: true };
    }
    const hatch = !!opts.hatch;
    const initState = hatch ? 'hatch' : (rnd() < 0.55 ? 'graze' : rnd() < 0.8 ? 'grazeWalk' : 'idle');
    const heading = opts.heading ?? rnd() * 6.283;
    const s = {
      root, inner, body, headPivot, head, legs, mat, x, z, dark,
      heading, turnVel: 0,
      speed: 0, targetSpeed: 0,
      state: initState,
      timer: hatch ? 1.55 : rr(1.5, 9),
      tx: x, tz: z, flock,
      phase: rnd(), // normalized 0..1 stride phase
      strideRate: rr(0.92, 1.08),
      sc,
      hp: initState === 'graze' || initState === 'grazeWalk' ? 0.9 : 0,
      hy: 0, lookTarget: rr(-0.45, 0.45), lookTimer: rr(1, 3.5),
      seed: rnd() * 100, age: hatch ? 0 : 99, hatch,
      // Hatch: jump happens simultaneously as head & legs pop out; no shaking.
      pop: hatch ? 0.001 : 1, popV: hatch ? 5.2 : 0,
      fade: 1,
      hopY: 0, hopV: hatch ? 3.1 : 0, landedHatch: !hatch,
      squash: 0, squashV: hatch ? 1.4 : 0,
      leaving: false,
      blockedTime: 0,
      wanderSeed: rnd() * 6.283,
      inflate: 0,
      inflateLift: 0,
      cloudPiece: null,
      popped: false,
      petEnergy: 0,
      pet: 0,
      petBleatCd: 0,
      petBurstCd: 0,
      petBurstFired: false,
      petRubSfxCd: 0,
    };
    mat.uniforms.uFade.value = s.fade;
    this.sheep.push(s);
    if (this.sheep.length > 58) {
      const old = this.sheep.find((o) => !o.leaving && !o.hatch && !o.flock.far);
      if (old) old.leaving = true;
    }
    return s;
  }

  hatchFrom(piece) {
    const s = this.spawn(piece.p.x, piece.p.z, { hatch: true, heading: piece.heading, scale: piece.scale });
    // If any existing sheep is standing very close to the newly hatched lamb,
    // let it naturally notice and step politely away on its own hooves.
    for (const o of this.sheep) {
      if (o === s || o.leaving || o.state === 'hatch') continue;
      const dx = o.x - s.x, dz = o.z - s.z, d = Math.hypot(dx, dz);
      if (d < 2.2 && d > 1e-3) {
        o.tx = o.x + (dx / d) * 2.6;
        o.tz = o.z + (dz / d) * 2.6;
        o.state = 'walk';
        o.timer = 4.5;
      }
    }
    this.place(s, 0, 0);
    return s;
  }

  get count() { return this.sheep.filter((s) => !s.leaving).length; }

  sheepCenter(s, out) {
    const gy = terrainHeight(s.x, s.z);
    return out.set(s.x, gy + (BODY_CENTER[1] + s.hopY) * s.sc + (s.inflateLift || 0), s.z);
  }

  pick(ray) {
    const o = ray.origin, d = ray.direction;
    let best = null, score = 1e9;
    for (const s of this.sheep) {
      if (s.flock.far || s.leaving || s.popped || s.state === 'hatch') continue;
      this.sheepCenter(s, pTmp);
      pDelta.copy(pTmp).sub(o);
      const tca = pDelta.dot(d);
      if (tca < 0) continue;
      const d2 = pDelta.lengthSq() - tca * tca;
      const baseR = (IS_COARSE ? 0.96 : 0.72) * s.sc;
      const R = baseR * (1 + s.inflate * 0.45);
      if (d2 > R * R) continue;
      const sc = tca - Math.sqrt(R * R - d2) + Math.sqrt(d2) * 0.8;
      if (sc < score) { score = sc; best = { sheep: s, t: tca, radius: R }; }
    }
    return best;
  }

  isRayNearSheep(ray, s, mult = 2.4) {
    if (!s || s.popped) return false;
    this.sheepCenter(s, pTmp);
    pDelta.copy(pTmp).sub(ray.origin);
    const tca = pDelta.dot(ray.direction);
    if (tca < 0) return false;
    const d2 = pDelta.lengthSq() - tca * tca;
    const R = (IS_COARSE ? 0.96 : 0.72) * s.sc * (1 + s.inflate * 0.5) * mult;
    return d2 <= R * R;
  }

  beginPress(s) {
    if (!s || s.flock.far || s.leaving || s.popped || s.state === 'hatch') return false;
    this.clearHover();
    if (this.pressed && this.pressed !== s) this.endPress();
    this.pressed = s;
    s.state = 'inflating';
    s.speed = 0;
    s.turnVel = 0;
    s.petEnergy = 0;
    s.pet = 0;
    s.squashV -= 0.7;
    this.onSheepPress?.(s);
    return true;
  }

  clearHover() {
    this.hover.sheep = null;
    this.hover.hasPos = false;
    this.hover.dirX = 0;
    this.hover.dirY = 0;
    this.hover.strokeLen = 0;
    this.hover.turnAcc = 0;
    this.hover.lastTime = 0;
  }

  hoverPet(ray, clientX, clientY, nowMs = performance.now()) {
    const hit = this.pick(ray);
    let target = hit ? hit.sheep : null;
    const prev = this.hover.sheep;
    if (!target && prev && !prev.popped && !prev.leaving && prev.state !== 'inflating' && prev.state !== 'deflating') {
      if (prev.pet > 0.30 && this.isRayNearSheep(ray, prev, 1.22)) {
        target = prev;
      }
    }
    if (!target || target.state === 'inflating' || target.state === 'deflating') {
      this.clearHover();
      return null;
    }

    if (target !== prev || !this.hover.hasPos) {
      this.hover.sheep = target;
      this.hover.x = clientX;
      this.hover.y = clientY;
      this.hover.dirX = 0;
      this.hover.dirY = 0;
      this.hover.strokeLen = 0;
      this.hover.turnAcc = 0;
      this.hover.lastTime = nowMs;
      this.hover.hasPos = true;
      return target;
    }

    const dx = clientX - this.hover.x;
    const dy = clientY - this.hover.y;
    const dist = Math.hypot(dx, dy);
    const dtMs = Math.max(4, nowMs - (this.hover.lastTime || nowMs));
    this.hover.x = clientX;
    this.hover.y = clientY;
    this.hover.lastTime = nowMs;

    // Ignore rapid screen-wide cursor flicks/whips so casual fast mouse motion never triggers petting
    const speed = dist / dtMs; // px per ms
    if (dist > 60 || speed > 1.8) {
      this.hover.dirX = 0;
      this.hover.dirY = 0;
      this.hover.strokeLen = 0;
      this.hover.turnAcc = 0;
      return target;
    }

    if (dist >= 1.5) {
      const ux = dx / dist;
      const uy = dy / dist;
      let rubbed = false;

      if (this.hover.strokeLen === 0 && this.hover.dirX === 0 && this.hover.dirY === 0) {
        this.hover.dirX = ux;
        this.hover.dirY = uy;
        this.hover.strokeLen = dist;
      } else {
        const dot = ux * this.hover.dirX + uy * this.hover.dirY;
        if (dot < -0.25 && this.hover.strokeLen >= 10 && this.hover.strokeLen <= 115) {
          // Deliberate gentle back-and-forth petting stroke reversal (~3-4 strokes needed)
          target.petEnergy = Math.min(1.85, target.petEnergy + 0.40);
          this.hover.dirX = ux;
          this.hover.dirY = uy;
          this.hover.strokeLen = dist;
          this.hover.turnAcc = 0;
          rubbed = true;
        } else {
          // Track gentle circular / curved rubbing strokes on the fleece
          const angle = Math.acos(clamp(dot, -1, 1));
          this.hover.turnAcc += angle;
          this.hover.strokeLen += dist;
          this.hover.dirX = this.hover.dirX * 0.65 + ux * 0.35;
          this.hover.dirY = this.hover.dirY * 0.65 + uy * 0.35;
          const dl = Math.hypot(this.hover.dirX, this.hover.dirY) || 1;
          this.hover.dirX /= dl;
          this.hover.dirY /= dl;
          if (this.hover.turnAcc >= 2.8 && this.hover.strokeLen >= 30 && this.hover.strokeLen <= 150) {
            target.petEnergy = Math.min(1.85, target.petEnergy + 0.38);
            this.hover.turnAcc = 0;
            this.hover.strokeLen = 0;
            rubbed = true;
          }
        }
      }

      if (target.pet > 0.30) {
        target.petEnergy = Math.min(1.85, target.petEnergy + Math.min(0.14, dist * 0.006));
      }

      if ((rubbed && target.pet > 0.12) || (target.pet > 0.30 && dist > 8)) {
        if (target.petRubSfxCd <= 0) {
          target.petRubSfxCd = rr(0.22, 0.34);
          this.onSheepPetRub?.(target, clamp(dist / 36, 0.25, 0.9));
        }
      }
    }

    return target;
  }

  endPress() {
    const s = this.pressed;
    if (!s) return;
    this.pressed = null;
    if (!s.popped && s.inflate < 1) {
      s.state = 'deflating';
      this.onSheepCancel?.(s, s.inflate);
    }
  }

  update(dt, time) {
    for (const f of this.flocks) {
      if (f.solo) continue;
      f.timer -= dt;
      if (f.timer < 0) {
        f.timer = rr(20, 44);
        const gx = f.hx + rr(-9, 9), gz = f.hz + rr(-7, 7);
        if (f.far || onStage(gx, gz)) { f.gx = gx; f.gz = gz; }
      }
      const dx = f.gx - f.x, dz = f.gz - f.z, d = Math.hypot(dx, dz);
      if (d > 0.5) { f.x += dx / d * 0.22 * dt; f.z += dz / d * 0.22 * dt; }
    }

    for (const s of this.sheep) this.think(s, dt, time);

    for (let i = this.sheep.length - 1; i >= 0; i--) this.place(this.sheep[i], dt, time);
  }

  pickNextBehavior(s) {
    const f = s.flock;
    const distFlock = Math.hypot(f.x - s.x, f.z - s.z);
    s.blockedTime = 0;
    if (distFlock > f.r * 1.35) {
      for (let t = 0; t < 10; t++) {
        const a = Math.random() * 6.283, rad = Math.sqrt(Math.random()) * f.r * 0.85;
        const nx = f.x + Math.cos(a) * rad, nz = f.z + Math.sin(a) * rad;
        if (this.isSpotClear(nx, nz, 2.2, s)) {
          s.tx = nx; s.tz = nz; s.state = 'walk'; s.timer = 14 + Math.random() * 14;
          return;
        }
      }
    }
    const r = Math.random();
    if (r < 0.44) {
      s.state = 'graze';
      s.timer = 3.5 + Math.random() * 7.5;
    } else if (r < 0.74) {
      // Natural graze-shuffle: find a clear spot 1.2-2.8m ahead with room around other sheep
      for (let t = 0; t < 8; t++) {
        const drift = s.heading + (Math.random() - 0.5) * 1.5;
        const stepDist = 1.2 + Math.random() * 1.8;
        const nx = s.x + Math.sin(drift) * stepDist;
        const nz = s.z + Math.cos(drift) * stepDist;
        if ((f.far || onStage(nx, nz)) && this.isSpotClear(nx, nz, 2.1, s)) {
          s.tx = nx; s.tz = nz;
          s.state = 'grazeWalk';
          s.timer = 3.2 + Math.random() * 4.5;
          return;
        }
      }
      s.state = 'graze';
      s.timer = 3 + Math.random() * 5;
    } else if (r < 0.87) {
      s.state = 'idle';
      s.timer = 2.2 + Math.random() * 4.5;
      s.lookTarget = (Math.random() - 0.5) * 1.1;
      s.lookTimer = 0.8 + Math.random() * 1.6;
    } else {
      for (let t = 0; t < 10; t++) {
        const a = Math.random() * 6.283, rad = Math.sqrt(Math.random()) * f.r;
        const nx = f.x + Math.cos(a) * rad, nz = f.z + Math.sin(a) * rad;
        if ((f.far || onStage(nx, nz)) && this.isSpotClear(nx, nz, 2.3, s)) {
          s.tx = nx; s.tz = nz;
          s.state = 'walk';
          s.timer = 6 + Math.random() * 10;
          return;
        }
      }
      s.state = 'graze';
      s.timer = 3 + Math.random() * 5;
    }
  }

  think(s, dt, time) {
    s.age += dt;
    s.timer -= dt;
    if (s.petBleatCd > 0) s.petBleatCd = Math.max(0, s.petBleatCd - dt);
    if (s.petBurstCd > 0) s.petBurstCd = Math.max(0, s.petBurstCd - dt);
    if (s.petRubSfxCd > 0) s.petRubSfxCd = Math.max(0, s.petRubSfxCd - dt);

    if (s.state === 'hatch') {
      s.speed = 0;
      s.turnVel = 0;
      if (s.timer < 0) {
        s.state = 'idle';
        s.timer = rr(1.0, 2.4);
        s.lookTarget = rr(-0.55, 0.55);
      }
      return;
    }

    if (s.state === 'inflating') {
      s.speed = 0;
      s.turnVel = 0;
      s.petEnergy = 0;
      s.pet = 0;
      s.inflate = Math.min(1, s.inflate + dt / INFLATE_DURATION);
      return;
    }

    if (s.state === 'deflating') {
      s.speed = 0;
      s.turnVel = 0;
      s.petEnergy = 0;
      s.pet = 0;
      s.inflate = Math.max(0, s.inflate - dt * 2.6);
      if (s.inflate <= 0) {
        s.inflate = 0;
        s.inflateLift = 0;
        s.body.visible = true;
        s.headPivot.visible = true;
        for (const leg of s.legs) leg.upper.visible = true;
        s.squashV -= 1.8;
        s.state = 'idle';
        s.timer = rr(1.2, 2.8);
        s.lookTarget = rr(-0.45, 0.45);
        this.onSheepDeflated?.(s);
      }
      return;
    }

    // Petting comfort decay: requires deliberate rubbing to activate, then
    // sheep stands still peacefully and rewards each rub with one heart burst.
    if (s.petEnergy > 0.0001 || s.pet > 0.0001) {
      const decay = s.pet > 0.2 ? 1.05 : 1.45;
      s.petEnergy *= Math.exp(-dt * decay);
      if (s.petEnergy < 0.001) s.petEnergy = 0;
      const petTarget = smooth(0.82, 1.32, s.petEnergy);
      const rate = petTarget > s.pet ? 5.5 : 1.4;
      s.pet += (petTarget - s.pet) * Math.min(1, dt * rate);
      if (s.pet < 0.001 && petTarget === 0) s.pet = 0;

      if (s.pet > 0.32) {
        if (s.state !== 'idle') {
          s.state = 'idle';
          s.timer = Math.max(s.timer, rr(2.2, 4.0));
        } else if (s.timer < 1.6) {
          s.timer = 1.8;
        }
      } else if (s.pet < 0.08 && s.petEnergy < 0.25) {
        s.petBurstFired = false;
      }
    } else if (s.petBurstFired) {
      s.petBurstFired = false;
    }

    if (s.state === 'walk' || s.state === 'grazeWalk') {
      const dx = s.tx - s.x, dz = s.tz - s.z, dist = Math.hypot(dx, dz);
      const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
      const rx = fz, rz = -fx; // right vector

      // Predictive spatial awareness: scan flockmates in a forward cone,
      // steer gracefully around them, and yield/stop rather than shoving.
      let avoidAngle = 0;
      let yieldFactor = 1.0;
      let blockedAhead = false;
      for (const o of this.sheep) {
        if (o === s || o.leaving) continue;
        const ox = o.x - s.x, oz = o.z - s.z;
        const d2 = ox * ox + oz * oz;
        if (d2 > 22 || d2 < 1e-5) continue; // > 4.7m away
        const d = Math.sqrt(d2);
        const fwd = ox * fx + oz * fz;
        const side = ox * rx + oz * rz;
        const minSpace = 1.65 * (s.sc + o.sc) * 0.5;
        if (fwd > -0.25 && Math.abs(side) < minSpace * 1.15) {
          const prox = 1 - smooth(minSpace * 0.85, 4.4, d);
          const inFront = smooth(-0.25, 0.75, fwd);
          // Steer smoothly toward the clearer side around the neighbor
          const steerDir = side >= 0 ? -1 : 1;
          avoidAngle += steerDir * prox * inFront * 1.65;
          if (fwd > 0.25 && Math.abs(side) < minSpace * 0.78) {
            yieldFactor = Math.min(yieldFactor, smooth(minSpace * 0.88, minSpace * 1.55, d));
            if (d < minSpace * 0.96) blockedAhead = true;
          }
        }
      }

      // Organic curved wandering arc + smooth obstacle avoidance deflection
      const arcBias = Math.sin(time * 0.45 + s.wanderSeed) * 0.18 * smooth(1.2, 4.5, dist);
      const desired = Math.atan2(dx, dz) + arcBias + clamp(avoidAngle, -1.25, 1.25);
      const da = wrapPi(desired - s.heading);

      const turnK = s.state === 'grazeWalk' ? 3.2 : 4.8;
      const maxTurn = s.state === 'grazeWalk' ? 0.95 : 1.55;
      const desiredTurnVel = clamp(da * turnK * 0.45, -maxTurn, maxTurn);
      s.turnVel += (desiredTurnVel - s.turnVel) * Math.min(1, dt * 4.5);
      s.heading = wrapPi(s.heading + s.turnVel * dt);

      // Slope modulation: slightly slower uphill, comfortable pace downhill
      const fwdSlope = (terrainHeight(s.x + fx * 0.5, s.z + fz * 0.5) - terrainHeight(s.x, s.z)) * 2.0;
      const slopeFactor = clamp(1 - fwdSlope * 0.55, 0.62, 1.2);
      const align = Math.max(0.12, Math.pow(Math.max(0, Math.cos(da)), 1.4));
      const decel = smooth(0.25, 1.4, dist);
      const baseSpd = s.state === 'grazeWalk' ? 0.34 : (dist > 9 ? 1.15 : 0.60);
      const cadence = 0.92 + 0.08 * Math.sin(s.phase * Math.PI * 4);
      s.targetSpeed = baseSpd * slopeFactor * align * decel * cadence * yieldFactor;
      s.speed += (s.targetSpeed - s.speed) * Math.min(1, dt * (yieldFactor < 0.3 ? 6.5 : 3.0));

      if (blockedAhead) {
        s.blockedTime += dt;
        if (s.blockedTime > 0.85) this.pickNextBehavior(s);
      } else {
        s.blockedTime = Math.max(0, s.blockedTime - dt);
      }
      if (dist < 0.55 || s.timer < 0) this.pickNextBehavior(s);
    } else {
      // Stationary sheep stay planted on their hooves (zero sliding)
      s.turnVel *= Math.exp(-dt * 5.0);
      s.heading = wrapPi(s.heading + s.turnVel * dt);
      s.speed += (0 - s.speed) * Math.min(1, dt * 4.2);
      if (s.state === 'idle') {
        s.lookTimer -= dt;
        if (s.lookTimer < 0) {
          s.lookTimer = rr(1.2, 3.0);
          s.lookTarget = (Math.random() < 0.3 ? 0 : (Math.random() - 0.5) * 1.25);
        }
      }
      if (s.timer < 0) this.pickNextBehavior(s);
    }

    // Physics-bound step: only move forward along heading, and never penetrate
    // into another sheep's physical body space.
    if (s.speed > 0.002) {
      const stepX = Math.sin(s.heading) * s.speed * dt;
      const stepZ = Math.cos(s.heading) * s.speed * dt;
      const nx = s.x + stepX, nz = s.z + stepZ;
      let canStep = true;
      for (const o of this.sheep) {
        if (o === s || o.leaving) continue;
        const minR = 1.48 * (s.sc + o.sc) * 0.5;
        const curD2 = (o.x - s.x) ** 2 + (o.z - s.z) ** 2;
        const nextD2 = (o.x - nx) ** 2 + (o.z - nz) ** 2;
        if (nextD2 < minR * minR && nextD2 < curD2) {
          canStep = false;
          s.speed *= 0.35;
          break;
        }
      }
      if (canStep) {
        s.x = nx;
        s.z = nz;
      }
    }
  }

  place(s, dt, time) {
    const gy = terrainHeight(s.x, s.z);
    terrainNormal(s.x, s.z, nTmp);
    nTmp.lerp(UP, 0.38).normalize();
    qT.setFromUnitVectors(UP, nTmp);
    qY.setFromAxisAngle(UP, s.heading);
    qT.multiply(qY);
    s.root.position.set(s.x, gy, s.z);
    s.root.quaternion.copy(qT);
    s.root.scale.setScalar(s.sc);
    s.mat.uniforms.uRoot.value.set(s.x, gy, s.z);

    // Hatching: jump + head/legs popping out happen simultaneously (no shaking!).
    let partScale = 1, headOut = 0, hatchTuck = 0;
    if (s.hatch && s.age < 2.2) {
      s.fade = 1;
      s.popV += (185 * (1 - s.pop) - 11.5 * s.popV) * dt;
      s.pop += s.popV * dt;
      s.squashV += (-130 * s.squash - 10 * s.squashV) * dt;
      s.squash += s.squashV * dt;
      partScale = Math.max(0.001, s.pop);
      headOut = (1 - Math.min(1, s.pop)) * 0.24;
      // Legs unfold from tucked to extended during the simultaneous hop
      hatchTuck = Math.max(0, 1 - s.pop);
    } else {
      if (s.hatch) {
        s.hatch = false;
        s.fade = 1;
        s.squash = 0;
      }
      if (dt > 0 && (Math.abs(s.squash) > 0.0005 || Math.abs(s.squashV) > 0.0005)) {
        s.squashV += (-130 * s.squash - 10 * s.squashV) * dt;
        s.squash += s.squashV * dt;
      }
      partScale = 1;
    }

    // Long-press sheep -> inflate & morph back into grabbed cloud -> poof!
    let bodyInflateScale = 1;
    let headInflateScale = 1;
    let legInflateScale = 1;
    let inflateTuck = 0;
    if (s.inflate > 0 || s.state === 'inflating' || s.state === 'deflating') {
      const u = s.inflate;
      // Single continuous buoyant lift curve (no mid-motion pause)
      const lift = 1.05 * Math.pow(u, 1.75);
      s.inflateLift = lift;
      const cx = s.x + nTmp.x * BODY_CENTER[1] * s.sc;
      const cy = gy + nTmp.y * BODY_CENTER[1] * s.sc;
      const cz = s.z + nTmp.z * BODY_CENTER[1] * s.sc;
      this.onSheepInflate?.(s, u, lift, cx, cy, cz, s.state === 'inflating', dt);

      if (s.state === 'inflating' && u >= 1) {
        s.popped = true;
        if (this.pressed === s) this.pressed = null;
        this.onSheepPop?.(s);
        this.group.remove(s.root);
        s.mat.dispose();
        const idx = this.sheep.indexOf(s);
        if (idx >= 0) this.sheep.splice(idx, 1);
        return;
      }

      // Solid body swells gently while the wool-toned volumetric cloud smoothly
      // blooms over it (u: 0.01..0.28), then hides cleanly once fully enveloped.
      const cross = smooth(0.0, 0.30, u);
      s.mat.uniforms.uInflate.value = cross;
      if (u < BODY_HIDE_U) {
        bodyInflateScale = 1.0 + 0.08 * cross;
        s.body.visible = true;
      } else {
        bodyInflateScale = 1.08;
        s.body.visible = false;
      }

      const submergeHead = smooth(0.18, 0.66, u);
      headOut = Math.max(headOut, submergeHead * 0.34);
      headInflateScale = 1 - smooth(0.36, 0.66, u);
      s.headPivot.visible = headInflateScale > 0.01;

      const submergeLeg = smooth(0.18, 0.66, u);
      inflateTuck = submergeLeg * 0.85;
      legInflateScale = 1 - smooth(0.32, 0.66, u);
      for (const leg of s.legs) leg.upper.visible = legInflateScale > 0.01;
    } else {
      s.inflateLift = 0;
      s.mat.uniforms.uInflate.value = 0;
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

    // Jump physics (runs during hatch simultaneously with legs & head emerging)
    if (dt > 0 && (s.hopY > 0 || s.hopV > 0)) {
      s.hopV -= 19 * dt;
      s.hopY += s.hopV * dt;
      if (s.hopY < 0) {
        s.hopY = 0;
        if (!s.landedHatch) {
          s.landedHatch = true;
          s.squashV -= 2.2; // soft landing cushion, no shaking
          this.onHatchLand?.(s.root.position);
        }
        s.hopV = 0;
      }
    }

    // 4-beat lateral gait with articulated carpus/hock flexion & body weight transfer
    const moving = smooth(0.02, 0.32, s.speed);
    const strideFreq = (s.speed * 1.48 / s.sc) * s.strideRate;
    s.phase = (s.phase + strideFreq * dt) % 1;
    const pet = s.inflate > 0 ? 0 : s.pet;

    for (let i = 0; i < 4; i++) {
      const leg = s.legs[i];
      const g = evalLegGait(s.phase + LEG_PHASE[i], leg.isFront);
      // Standing pose has subtle natural per-leg stagger instead of rigid symmetry
      const restU = leg.stanceBias;
      const restL = leg.isFront ? 0.03 : -0.02;
      // During the hatch hop, legs kick gently from tucked to poised for landing
      const airKickU = s.hopY > 0.01 ? (leg.isFront ? -0.35 : 0.3) * Math.min(1, s.hopY * 3.5) : 0;
      const airKickL = s.hopY > 0.01 ? (leg.isFront ? 0.65 : -0.45) * Math.min(1, s.hopY * 3.5) : 0;
      const tuckU = (leg.isFront ? -0.32 : 0.28) * inflateTuck;
      const tuckL = (leg.isFront ? 0.68 : -0.52) * inflateTuck;
      leg.upper.rotation.x = restU + (g.upper - restU) * moving + airKickU + tuckU;
      leg.lower.rotation.x = restL + (g.lower - restL) * moving + airKickL + (leg.isFront ? 0.6 : -0.5) * hatchTuck + tuckL;

      const legScale = partScale * legInflateScale;
      const wScale = 0.65 + 0.35 * Math.min(1.12, legScale);
      leg.upper.scale.set(wScale, Math.max(0.001, legScale), wScale);
    }

    // Subtle body weight shift (vertical bob, hip/shoulder roll, breathing)
    const bob = Math.abs(Math.sin(s.phase * Math.PI * 2)) * 0.018 * moving;
    const roll = Math.sin(s.phase * Math.PI * 2) * 0.032 * moving;
    const pitchWalk = Math.cos(s.phase * Math.PI * 2) * 0.018 * moving;
    const breathe = Math.sin(time * 1.6 + s.seed) * 0.008;
    s.inner.position.y = s.hopY + bob + s.inflateLift / s.sc;
    s.inner.rotation.set(pitchWalk, 0, roll);

    s.headPivot.scale.setScalar(Math.max(0.001, partScale * headInflateScale));
    s.headPivot.position.z = HEAD_PIVOT[2] - headOut;
    const sq = (s.squash || 0) + breathe;
    const bsx = (1 - sq * 0.42) * bodyInflateScale;
    const bsy = (1 + sq * 0.68) * bodyInflateScale;
    const bsz = (1 - sq * 0.42) * bodyInflateScale;
    s.body.scale.set(bsx, bsy, bsz);
    s.body.position.set(0, BODY_CENTER[1] * (1 - bsy), 0);

    // Lifelike head motion: head leads turns, munches rhythmically while grazing,
    // bobs gently while walking, and lifts calmly when petted.
    let hp, hy;
    const turnLead = clamp(s.turnVel * 0.42, -0.55, 0.55);
    if (s.state === 'inflating' || s.state === 'deflating') {
      hp = -0.22 - 0.16 * smooth(0, 0.45, s.inflate);
      hy = Math.sin(time * 3.2 + s.seed) * 0.12 * (1 - s.inflate);
    } else if (pet > 0.12) {
      // Calm, comfortable pose: stands still and lifts head gently toward you
      const toCam = Math.atan2(this.camera.position.x - s.x, this.camera.position.z - s.z);
      const lookCam = clamp(wrapPi(toCam - s.heading), -0.52, 0.52);
      hp = -0.14 + Math.sin(time * 0.7 + s.seed) * 0.025;
      hy = lookCam * 0.65;
    } else if (s.state === 'graze' || s.state === 'grazeWalk') {
      // Nibbling grass: rhythmic chew bursts with brief pauses
      const munchBurst = smooth(0.25, 0.55, Math.sin(time * 0.9 + s.seed) * 0.5 + 0.5);
      const chew = Math.sin(time * 7.2 + s.seed) * 0.042 * munchBurst;
      hp = (s.state === 'grazeWalk' ? 0.78 : 0.94) + chew;
      hy = turnLead * 0.6 + Math.sin(time * 0.65 + s.seed) * 0.22;
    } else if (s.state === 'walk') {
      // Natural slight head bob synced to front footsteps + looking into turns
      hp = 0.14 + Math.sin(s.phase * Math.PI * 4 - 0.6) * 0.045 * moving;
      hy = turnLead + Math.sin(time * 0.5 + s.seed) * 0.12;
    } else if (s.state === 'hatch') {
      hp = -0.14 + 0.14 * smooth(0.35, 0.95, s.age);
      hy = Math.sin(s.age * 2.1) * 0.28 * smooth(0.55, 1.1, s.age);
    } else {
      hp = -0.06 + Math.sin(time * 0.5 + s.seed) * 0.05;
      hy = s.lookTarget;
    }
    s.hp += (hp - s.hp) * Math.min(1, dt * 3.8);
    s.hy += (hy - s.hy) * Math.min(1, dt * 3.4);
    s.headPivot.rotation.set(s.hp, s.hy, -s.hy * 0.12, 'YXZ');

    // Emit one dreamy heart burst + gentle bleat per initiated rub
    if (pet > 0.35 && !s.petBurstFired && s.petBurstCd <= 0) {
      s.petBurstFired = true;
      s.petBurstCd = 1.6;
      s.root.updateMatrixWorld(true);
      s.headPivot.getWorldPosition(pTmp);
      this.onSheepPetHeart?.(pTmp, s);
      if (s.petBleatCd <= 0) {
        s.petBleatCd = rr(2.6, 4.0);
        this.onSheepPetBleat?.(s);
      }
    }
  }

  shadowCasters(out) {
    for (const s of this.sheep) {
      const cloudShare = s.inflate > 0 ? smooth(0.01, 0.28, s.inflate) : 0;
      const a = 0.75 * s.fade * (1 - cloudShare);
      if (a <= 0.01) continue;
      out.push({ x: s.x, z: s.z, w: 0.62 * s.sc, len: 3.4 * s.sc, a, heading: s.heading });
    }
  }
}
