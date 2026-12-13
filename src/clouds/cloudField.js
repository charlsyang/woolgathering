import * as THREE from 'three';
import { rnd, rr, clamp, smooth } from '../utils/random.js';
import { terrainHeight, terrainNormal } from '../world/heightfield.js';
import { WIND_DIR, IS_COARSE } from '../config.js';
import { BODY_BLOBS, BODY_CENTER, SHEEP_SCALE } from '../sheep/sheepShape.js';

const V3 = THREE.Vector3;
export const MAX_OBJ = 12;
export const MAX_BLOBS = 112;
const tA = new V3(), tB = new V3(), tC = new V3(), UP = new V3(0, 1, 0);
const qTilt = new THREE.Quaternion();

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Clouds are clusters of springy spheres. Grab a sphere and it stretches out
// of the cloud on a thinning neck; pull far enough and it tears off as a
// piece. Let go and the piece falls, condensing as it goes: the vapour thickens
// and firms into the exact spheres of a sheep's fleece. On landing the
// renderer hands it to a real sheep whose head and legs pop out.
export class CloudField {
  constructor({ onHatch, onTear }) {
    this.clouds = [];
    this.pieces = [];
    this.grab = null;
    this.finger = new V3();
    this.hasFinger = false;
    this.onHatch = onHatch;
    this.onTear = onTear;
    this.neck = null;

    this.makeCloud(-64, 43, -225, 1.0, 0);
    this.makeCloud(58, 48, -255, 1.12, 1);
    this.makeCloud(165, 36, -215, 0.85, 2);
    this.makeCloud(-175, 56, -295, 1.1, 1);
    this.makeCloud(-4, 112, -520, 1.85, 2);
  }

  makeCloud(x, y, z, scale, shape = 0) {
    const unit = 6.8 * scale;
    const cl = {
      c: new V3(x, y, z), off: new V3(), offV: new V3(), q: 0, qv: 0,
      unit, nodes: [], alpha: 1, seed: rnd() * 10, baseY: y - unit * 0.52,
    };
    const add = (nx, ny, nz, r) => cl.nodes.push({
      rest: new V3(nx, ny, nz).multiplyScalar(unit), r: r * unit,
      p: new V3(), v: new V3(), tw: new V3(),
      g: 1, gv: 0, alive: true, grabbed: false, regrow: 0, ph: rnd() * 6.283, nb: [], tear: 0,
    });
    // Three distinct fair-weather cumulus silhouettes: broad, flat-based,
    // asymmetrical billows (each <= 13 nodes to stay under the shader's 16 cap).
    if (shape === 0) {
      // Wide, sweeping cumulus with a tall left-of-center turret and trailing wisps
      add(-3.3, 0.0, rr(-0.3, 0.3), rr(0.9, 1.08));
      add(-1.85, -0.05, rr(-0.3, 0.3), rr(1.25, 1.42));
      add(-0.2, -0.05, rr(-0.3, 0.3), rr(1.32, 1.48));
      add(1.45, 0.0, rr(-0.3, 0.3), rr(1.18, 1.35));
      add(3.0, 0.08, rr(-0.3, 0.3), rr(0.88, 1.05));
      add(4.15, 0.12, rr(-0.3, 0.3), rr(0.65, 0.8));
      add(-1.25, rr(0.95, 1.15), rr(-0.3, 0.3), rr(1.15, 1.32));
      add(0.4, rr(0.82, 1.05), rr(-0.3, 0.3), rr(1.08, 1.25));
      add(2.05, rr(0.58, 0.78), rr(-0.3, 0.3), rr(0.85, 1.0));
      add(-0.75, rr(1.65, 1.88), rr(-0.2, 0.2), rr(0.88, 1.04));
      add(-0.6, 0.4, 1.15, 1.05);
      add(1.0, 0.42, -1.1, 1.05);
    } else if (shape === 1) {
      // Long, low-slung golden-hour bank with a billowing right shoulder
      add(-3.6, 0.08, rr(-0.3, 0.3), rr(0.75, 0.92));
      add(-2.2, 0.0, rr(-0.3, 0.3), rr(1.1, 1.28));
      add(-0.65, -0.05, rr(-0.3, 0.3), rr(1.28, 1.44));
      add(0.95, -0.05, rr(-0.3, 0.3), rr(1.35, 1.52));
      add(2.55, 0.0, rr(-0.3, 0.3), rr(1.15, 1.32));
      add(3.85, 0.06, rr(-0.3, 0.3), rr(0.8, 0.96));
      add(-1.3, rr(0.65, 0.85), rr(-0.3, 0.3), rr(0.95, 1.12));
      add(0.35, rr(0.98, 1.22), rr(-0.3, 0.3), rr(1.18, 1.35));
      add(1.8, rr(0.92, 1.14), rr(-0.3, 0.3), rr(1.08, 1.24));
      add(1.05, rr(1.68, 1.92), rr(-0.2, 0.2), rr(0.9, 1.06));
      add(0.7, 0.42, 1.15, 1.08);
      add(-0.9, 0.38, -1.1, 1.02);
    } else {
      // Flatter, elongated fair-weather drift cloud
      add(-3.4, 0.05, rr(-0.3, 0.3), rr(0.78, 0.94));
      add(-1.9, 0.0, rr(-0.3, 0.3), rr(1.08, 1.24));
      add(-0.3, -0.04, rr(-0.3, 0.3), rr(1.22, 1.36));
      add(1.35, 0.0, rr(-0.3, 0.3), rr(1.14, 1.28));
      add(2.9, 0.06, rr(-0.3, 0.3), rr(0.82, 0.98));
      add(-0.95, rr(0.72, 0.9), rr(-0.3, 0.3), rr(0.95, 1.12));
      add(0.65, rr(0.78, 0.98), rr(-0.3, 0.3), rr(1.0, 1.16));
      add(2.0, rr(0.52, 0.7), rr(-0.3, 0.3), rr(0.78, 0.92));
      add(-0.1, rr(1.28, 1.48), rr(-0.2, 0.2), rr(0.82, 0.96));
      add(0.3, 0.35, 1.05, 0.95);
      add(-0.6, 0.35, -1.05, 0.95);
    }
    for (const a of cl.nodes) {
      a.tear = 1.9 * a.r;
      a.p.copy(cl.c).add(a.rest);
      a.tw.copy(a.p);
      for (const b of cl.nodes) {
        if (a !== b && a.rest.distanceTo(b.rest) < (a.r + b.r) * 0.95) a.nb.push(b);
      }
    }
    this.clouds.push(cl);
    return cl;
  }

  // ---------- picking ----------
  pick(ray) {
    const o = ray.origin, d = ray.direction;
    let best = null, score = 1e9;
    for (const cl of this.clouds) {
      if (cl.alpha < 0.5) continue;
      for (const nd of cl.nodes) {
        if (!nd.alive || nd.g < 0.75) continue;
        tA.copy(nd.p).sub(o);
        const tca = tA.dot(d);
        if (tca < 0) continue;
        const d2 = tA.lengthSq() - tca * tca;
        const R = nd.r * (IS_COARSE ? 1.25 : 1.08);
        if (d2 > R * R) continue;
        const s = tca - Math.sqrt(R * R - d2) + Math.sqrt(d2) * 1.2;
        if (s < score) { score = s; best = { cloud: cl, node: nd, t: tca }; }
      }
    }
    return best;
  }

  beginGrab(ray) {
    const hit = this.pick(ray);
    if (!hit) return false;
    this.grab = { cloud: hit.cloud, node: hit.node, t: hit.t, piece: null };
    hit.node.grabbed = true;
    return true;
  }

  endGrab() {
    const g = this.grab;
    if (!g) return;
    if (g.piece) {
      const pc = g.piece;
      pc.state = 'fall';
      pc.t = 0;
      const sp = pc.v.length(), cap = 10;
      if (sp > cap) pc.v.multiplyScalar(cap / sp);
      // If released while still far back near the cloud, guide it smoothly onto
      // the sunlit midground meadow so the player can always watch it hatch.
      if (pc.p.z < -44) {
        const tz = rr(-38, -20);
        const tx = clamp(pc.p.x * (tz / pc.p.z), -Math.abs(tz) * 0.38, Math.abs(tz) * 0.38);
        pc.landTarget = new V3(tx, 0, tz);
      } else {
        pc.landTarget = null;
      }
      pc.releaseSize = pc.size;
    } else {
      g.node.grabbed = false;
    }
    this.grab = null;
    this.hasFinger = false;
  }

  // ---------- simulation ----------
  nodeTarget(cl, nd, time) {
    const br = 1 + 0.025 * Math.sin(time * 0.6 + nd.ph);
    const sx = (1 + 0.4 * cl.q) * br, sy = (1 - 0.55 * cl.q) * br;
    nd.tw.set(
      cl.c.x + cl.off.x + nd.rest.x * sx,
      cl.c.y + cl.off.y + nd.rest.y * sy,
      cl.c.z + cl.off.z + nd.rest.z * sx,
    );
  }

  tearOff(ray) {
    const { node: nd, cloud: cl } = this.grab;
    const sv = tA.copy(nd.p).sub(nd.tw).clone();
    const piece = this.makePiece(nd.p, nd.v, nd.r * 0.62, this.grab.t);
    this.grab.piece = piece;
    this.finishTear(cl, nd, sv, piece);
  }

  makePiece(pos, vel, size, dist) {
    const heading = (rnd() < 0.5 ? 1 : -1) * Math.PI / 2 + rr(-0.55, 0.55);
    const sc = SHEEP_SCALE * rr(0.9, 1.08);
    const piece = {
      p: pos.clone(), v: vel.clone().multiplyScalar(0.3),
      size, size0: size, dist, dist0: dist,
      state: 'held', t: 0, f: 0, shape: 0, alpha: 1,
      jig: 0, jigV: 3.2, squash: 0, squashV: 0,
      heading, scale: sc, seed: rnd() * 10, hatched: false,
      blobs: [],
    };
    // Cloud form: a big puff with satellites, in units of `size`.
    const dirs = [[0, 0, 0, 1.15], [0.8, 0.25, 0.2, 0.78], [-0.75, 0.15, -0.25, 0.8], [0.15, 0.55, -0.55, 0.72], [-0.2, -0.35, 0.6, 0.7]];
    const ch = Math.cos(heading), sh = Math.sin(heading);
    BODY_BLOBS.forEach(([bx, by, bz, br], i) => {
      const [cx, cy, cz, cr] = dirs[i];
      // sheep-space offset rotated into the world by heading
      const lx = bx - BODY_CENTER[0], ly = by - BODY_CENTER[1], lz = bz - BODY_CENTER[2];
      piece.blobs.push({
        cloud: new V3(cx + rr(-0.1, 0.1), cy + rr(-0.1, 0.1), cz + rr(-0.1, 0.1)), cr,
        wool: new V3(lx * ch + lz * sh, ly, -lx * sh + lz * ch).multiplyScalar(sc), wr: br * sc,
        wob: new V3(), wobV: new V3(rr(-1, 1), rr(-1, 1), rr(-1, 1)).multiplyScalar(2.5),
        pos: new V3(), r: 0,
      });
    });
    this.pieces.push(piece);
    return piece;
  }

  // Drops a piece straight away (used by tests and the intro).
  dropPiece(pos, size = 0.75) {
    const pc = this.makePiece(pos, new V3(), size, 30);
    pc.state = 'fall';
    pc.releaseSize = size;
    return pc;
  }

  finishTear(cl, nd, sv, piece) {
    nd.alive = false; nd.grabbed = false; nd.regrow = 6; this.neck = null;
    // The cloud recoils, squashes and wobbles.
    const dir = tB.copy(sv).normalize();
    cl.qv += 2.4;
    cl.offV.addScaledVector(dir, -0.45 * cl.unit);
    for (const o of cl.nodes) {
      if (!o.alive) continue;
      const k = 1 / (1 + o.p.distanceTo(piece.p) / cl.unit * 0.3);
      o.v.addScaledVector(dir, -0.9 * cl.unit * k);
      o.v.x += rr(-1, 1) * 0.25 * cl.unit * k;
      o.v.y += rr(-1, 1) * 0.25 * cl.unit * k;
    }
    this.onTear?.();
  }

  update(dt, time, ray, groundHit) {
    if (this.grab && !this.grab.piece) {
      this.finger.copy(ray.origin).addScaledVector(ray.direction, this.grab.t);
      this.hasFinger = true;
    }
    this.updateClouds(dt, time);
    if (this.grab && !this.grab.piece && this.hasFinger) {
      const nd = this.grab.node;
      if (this.finger.distanceTo(nd.tw) > nd.tear) this.tearOff(ray);
    }
    this.updatePieces(dt, time, ray, groundHit);
  }

  updateClouds(dt, time) {
    const K = 38, D = 3.3, KC = 30, KF = 165, h = dt / 2;
    this.neck = null;
    for (const cl of this.clouds) {
      cl.c.x += WIND_DIR.x * 0.9 * dt;
      if (cl.c.x < -240) {
        cl.c.x += 480;
        for (const n of cl.nodes) { n.p.x += 480; }
      }
      cl.alpha = 1 - smooth(170, 225, Math.abs(cl.c.x)) * (cl.c.z > -400 ? 1 : 0);
      for (let s = 0; s < 2; s++) {
        cl.qv += (-70 * cl.q - 4.2 * cl.qv) * h; cl.q += cl.qv * h;
        cl.offV.addScaledVector(cl.off, -30 * h).multiplyScalar(1 - 3 * h);
        cl.off.addScaledVector(cl.offV, h);
        for (const nd of cl.nodes) this.nodeTarget(cl, nd, time);
        for (const nd of cl.nodes) {
          if (!nd.alive) continue;
          const held = nd.grabbed && this.hasFinger;
          const ks = held ? 8 : K;
          let ax = (nd.tw.x - nd.p.x) * ks, ay = (nd.tw.y - nd.p.y) * ks, az = (nd.tw.z - nd.p.z) * ks;
          for (const o of nd.nb) {
            if (!o.alive) continue;
            const dx = (o.p.x - nd.p.x) - (o.tw.x - nd.tw.x);
            const dy = (o.p.y - nd.p.y) - (o.tw.y - nd.tw.y);
            const dz = (o.p.z - nd.p.z) - (o.tw.z - nd.tw.z);
            let w = held ? 0.2 : 1;
            if (o.grabbed) { const len = Math.hypot(dx, dy, dz), cap = 0.6 * o.r; if (len > cap) w *= cap / len; }
            ax += dx * KC * w; ay += dy * KC * w; az += dz * KC * w;
          }
          if (held) {
            ax += (this.finger.x - nd.p.x) * KF; ay += (this.finger.y - nd.p.y) * KF; az += (this.finger.z - nd.p.z) * KF;
          }
          const dd = held ? 16 : D;
          nd.v.x += (ax - nd.v.x * dd) * h; nd.v.y += (ay - nd.v.y * dd) * h; nd.v.z += (az - nd.v.z * dd) * h;
        }
        for (const nd of cl.nodes) if (nd.alive) nd.p.addScaledVector(nd.v, h);
      }
      for (const n of cl.nodes) {
        if (!n.alive) {
          n.regrow -= dt;
          if (n.regrow <= 0) { n.alive = true; n.p.copy(n.tw); n.v.set(0, 0, 0); n.g = 0.05; n.gv = 0; cl.qv -= 0.6; }
          continue;
        }
        n.gv += (40 * (1 - n.g) - 6 * n.gv) * dt; n.g += n.gv * dt;
        if (n.grabbed) {
          const st = Math.min(1, n.p.distanceTo(n.tw) / n.tear);
          this.neck = { cloud: cl, node: n, a: n.tw.clone(), b: n.p.clone(), st };
        }
      }
    }
  }

  updatePieces(dt, time, ray, groundHit) {
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const pc = this.pieces[i];
      pc.t += dt;
      pc.jigV += (-160 * pc.jig - 6 * pc.jigV) * dt; pc.jig += pc.jigV * dt;
      pc.squashV += (-120 * pc.squash - 9 * pc.squashV) * dt; pc.squash += pc.squashV * dt;

      if (pc.state === 'held') {
        const o = ray.origin, d = ray.direction;
        const hit = groundHit(o, d);
        const hold = Math.min(34, Math.max(14, hit - 4));
        pc.dist += (hold - pc.dist) * (1 - Math.exp(-dt * 7.5));
        pc.size = pc.size0 * pc.dist / pc.dist0;
        tA.copy(o).addScaledVector(d, pc.dist);
        const gy = terrainHeight(tA.x, tA.z) + pc.size * 1.1;
        if (tA.y < gy) tA.y = gy;
        pc.v.x += ((tA.x - pc.p.x) * 115 - pc.v.x * 12) * dt;
        pc.v.y += ((tA.y - pc.p.y) * 115 - pc.v.y * 12) * dt;
        pc.v.z += ((tA.z - pc.p.z) * 115 - pc.v.z * 12) * dt;
        pc.p.addScaledVector(pc.v, dt);
      } else if (pc.state === 'fall') {
        // Condense: shape moves to the fleece spheres, density firms up.
        pc.shape = easeInOut(clamp(pc.t / 1.0, 0, 1));
        pc.f = smooth(0.1, 1.15, pc.t);
        pc.size = pc.releaseSize + (pc.scale * 0.5 - pc.releaseSize) * pc.shape;
        if (pc.landTarget) {
          const k = 1 - Math.exp(-dt * 4.5);
          pc.p.x += (pc.landTarget.x - pc.p.x) * k;
          pc.p.z += (pc.landTarget.z - pc.p.z) * k;
          pc.p.y += (terrainHeight(pc.landTarget.x, pc.landTarget.z) + 5.5 - pc.p.y) * (1 - Math.exp(-dt * 2.2)) * (1 - pc.shape);
        }
        pc.v.y -= 15 * dt;
        pc.v.x += WIND_DIR.x * 0.8 * dt; pc.v.z += WIND_DIR.y * 0.8 * dt;
        pc.v.multiplyScalar(1 - 1.1 * dt);
        pc.p.addScaledVector(pc.v, dt);
        const bottom = (1 - pc.shape) * pc.size * 1.05 + pc.shape * BODY_CENTER[1] * pc.scale;
        const gy = terrainHeight(pc.p.x, pc.p.z);
        if (pc.p.y - bottom <= gy) {
          pc.p.y = gy + bottom;
          pc.squashV -= Math.min(6, Math.abs(pc.v.y) * 0.5 + 2.5);
          pc.v.set(0, 0, 0);
          pc.state = 'landed';
        }
      } else if (pc.state === 'landed') {
        pc.shape = easeInOut(clamp(pc.t / 1.0, 0, 1));
        pc.f = Math.max(pc.f, smooth(0.1, 1.15, pc.t));
        pc.f = Math.min(1, pc.f + dt * 1.5);
        pc.size = pc.releaseSize + (pc.scale * 0.5 - pc.releaseSize) * pc.shape;
        const gy = terrainHeight(pc.p.x, pc.p.z);
        const bottom = (1 - pc.shape) * pc.size * 1.05 + pc.shape * BODY_CENTER[1] * pc.scale;
        pc.p.y += (gy + bottom - pc.p.y) * Math.min(1, dt * 12);
        if (!pc.hatched && pc.shape >= 1 && pc.f >= 0.995 && Math.abs(pc.squash) < 0.05) {
          pc.hatched = true;
          pc.hatchT = 0;
          this.onHatch?.(pc);
        }
        if (pc.hatched) {
          pc.hatchT += dt;
          pc.alpha = 1 - smooth(0.0, 0.14, pc.hatchT);
          if (pc.alpha <= 0.001) { this.pieces.splice(i, 1); continue; }
        }
      }
      this.layoutPiece(pc, time);
    }
  }

  layoutPiece(pc, time) {
    const s = pc.shape;
    const spd = pc.v.length();
    const stretch = Math.min(spd * 0.02, 0.35) * (1 - s);
    let ax = 0, ay = 1, az = 0;
    if (spd > 0.01) { ax = pc.v.x / spd; ay = pc.v.y / spd; az = pc.v.z / spd; }
    const sq = pc.squash;
    // Match the sheep's terrain slope tilt as the piece finishes condensing.
    terrainNormal(pc.p.x, pc.p.z, tC);
    tC.lerp(UP, 0.4).normalize();
    qTilt.setFromUnitVectors(UP, tC);
    const tiltAmt = smooth(0.5, 1.0, s);
    for (const b of pc.blobs) {
      b.wobV.addScaledVector(b.wob, -90 * 0.016).multiplyScalar(1 - 5 * 0.016);
      b.wob.addScaledVector(b.wobV, 0.016);
      // cloud-form position
      tA.copy(b.cloud).multiplyScalar(pc.size);
      const dot = tA.x * ax + tA.y * ay + tA.z * az;
      const g1 = stretch + pc.jig * 0.12, g2 = 1 - 0.4 * stretch - 0.06 * pc.jig;
      tA.set(
        (tA.x - ax * dot) * g2 + ax * dot * (1 + g1),
        (tA.y - ay * dot) * g2 + ay * dot * (1 + g1),
        (tA.z - az * dot) * g2 + az * dot * (1 + g1),
      );
      tA.addScaledVector(b.wob, pc.size * 0.06 * (1 - s));
      // fleece-form position (tilted to match the meadow slope)
      tB.copy(b.wool);
      if (tiltAmt > 0.001) tB.applyQuaternion(qTilt);
      b.pos.copy(tA).lerp(tB, s);
      b.pos.y *= 1 + sq * 0.9;
      b.pos.x *= 1 - sq * 0.45;
      b.pos.z *= 1 - sq * 0.45;
      b.pos.add(pc.p);
      b.r = b.cr * pc.size * (1 - s) + b.wr * s;
      b.r *= 1 - sq * 0.15;
    }
  }

  // ---------- GPU packing ----------
  pack(u) {
    const objA = u.uObjA.value, objB = u.uObjB.value, objC = u.uObjC.value, objD = u.uObjD.value, blobs = u.uBlobs.value;
    let o = 0, b = 0;
    for (const cl of this.clouds) {
      if (cl.alpha < 0.01 || o >= MAX_OBJ) continue;
      const start = b;
      const cx = cl.c.x + cl.off.x, cy = cl.c.y + cl.off.y, cz = cl.c.z + cl.off.z;
      let maxR = 0;
      for (const nd of cl.nodes) {
        if (!nd.alive || b >= MAX_BLOBS) continue;
        let r = nd.r * Math.max(0.05, nd.g);
        if (nd.grabbed) r *= 1 - 0.18 * Math.min(1, nd.p.distanceTo(nd.tw) / nd.tear);
        blobs[b++].set(nd.p.x, nd.p.y, nd.p.z, r);
        maxR = Math.max(maxR, Math.hypot(nd.p.x - cx, nd.p.y - cy, nd.p.z - cz) + r);
      }
      const isNeck = this.neck && this.neck.cloud === cl;
      if (isNeck) {
        const n = this.neck;
        const st = n.st;
        const rA = n.node.r * 0.7, rB = n.node.r * 0.62, rM = n.node.r * (0.5 - 0.36 * st);
        u.uNeckA.value.set(n.a.x, n.a.y, n.a.z, rA);
        u.uNeckB.value.set(n.b.x, n.b.y, n.b.z, rB);
        u.uNeckInfo.value.set(o, rM, 1, 0);
      }
      objA[o].set(cx, cy, cz, maxR + cl.unit * 0.9);
      objB[o].set(start, b - start, cl.alpha, 0);
      objC[o].set(cl.unit, cl.unit * 0.95, 0.3, cl.seed);
      objD[o].set(cl.baseY, 1, 0, 0);
      o++;
    }
    if (!this.neck) u.uNeckInfo.value.set(-1, 0, 0, 0);
    for (const pc of this.pieces) {
      if (o >= MAX_OBJ) break;
      const start = b;
      let maxR = 0;
      for (const bl of pc.blobs) {
        if (b >= MAX_BLOBS) break;
        blobs[b++].set(bl.pos.x, bl.pos.y, bl.pos.z, bl.r);
        maxR = Math.max(maxR, bl.pos.distanceTo(pc.p) + bl.r);
      }
      const s = pc.shape;
      const k = pc.size * 0.9 * (1 - s) + 0.17 * pc.scale * s;
      objA[o].set(pc.p.x, pc.p.y, pc.p.z, maxR + k * 0.5 + pc.size * 0.6 * (1 - s) + 0.05);
      objB[o].set(start, b - start, pc.alpha, pc.f);
      objC[o].set(pc.size, k, 0.85 - 0.35 * s, pc.seed);
      objD[o].set(-1e4, 0, Math.cos(pc.heading), Math.sin(pc.heading));
      o++;
    }
    u.uObjCount.value = o;
  }

  // Soft shadows for pieces close to the ground, drawn into the dynamic shadow map.
  shadowCasters(out) {
    for (const pc of this.pieces) {
      const gy = terrainHeight(pc.p.x, pc.p.z);
      const hgt = pc.p.y - gy;
      const near = 1 - smooth(2, 18, hgt);
      if (near <= 0.01) continue;
      const strength = near * (0.25 + 0.6 * pc.f) * pc.alpha;
      out.push({ x: pc.p.x, z: pc.p.z, w: pc.size * (1 - pc.shape) * 1.6 + 0.62 * pc.scale * pc.shape, len: 3.4 * pc.scale, a: strength, heading: pc.heading });
    }
  }
}
