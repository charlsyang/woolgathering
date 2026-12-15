import * as THREE from 'three';
import { rnd, rr, clamp, smooth } from '../utils/random.js';
import { terrainHeight, terrainNormal } from '../world/heightfield.js';
import { WIND_DIR, IS_COARSE } from '../config.js';
import { BODY_BLOBS, BODY_CENTER, SHEEP_SCALE } from '../sheep/sheepShape.js';

const V3 = THREE.Vector3;
export const MAX_OBJ = 26;
export const MAX_BLOBS = 208;
const tA = new V3(), tB = new V3(), tC = new V3(), UP = new V3(0, 1, 0);
const qTilt = new THREE.Quaternion();

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Multi-depth volumetric cloudscape:
// - Near hero cumulus (closer, crisper high-frequency billows, denser)
// - Mid cumulus banks of varied sizes and heights
// - Ethereal, looser misty/smoky connecting veils weaving between denser clouds
// - Far distant cloud decks with broader, softer silhouettes and stronger haze
//
// Pulling a node stretches a cottony neck; tearing off transitions smoothly
// with an inherited noise seed and a retracting wisp tail. Held pieces keep
// physical world size in the meadow airspace so perspective scales naturally
// with z-depth, and tighten/condense progressively as they near the ground.
export class CloudField {
  constructor({ onHatch, onTear, onGrab, onStretch, onRelease, onLand, onRegrow } = {}) {
    this.clouds = [];
    this.pieces = [];
    this.grab = null;
    this.finger = new V3();
    this.hasFinger = false;
    this.onHatch = onHatch;
    this.onTear = onTear;
    this.onGrab = onGrab;
    this.onStretch = onStretch;
    this.onRelease = onRelease;
    this.onLand = onLand;
    this.onRegrow = onRegrow;
    this.neck = null;
    this.stub = null; // retracting parent-side bridge stub right after a snap

    // 1) Near / foreground-sky cumulus: closer to camera, finer billow texture
    this.makeCloud(-52, 35, -162, 0.86, { shape: 'tower', looseness: 0.0, density: 1.15, noiseFreq: 0.42, drift: 1.15 });
    this.makeCloud(84, 34, -172, 0.58, { shape: 'puff', looseness: 0.12, density: 0.92, noiseFreq: 0.46, drift: 1.1 });

    // 2) Mid-distance sculpted cumulus banks (varied size, height & density)
    this.makeCloud(32, 54, -252, 1.12, { shape: 'bank', looseness: 0.04, density: 1.08, noiseFreq: 0.32, drift: 0.9 });
    this.makeCloud(-142, 56, -268, 1.18, { shape: 'drift', looseness: 0.14, density: 0.9, noiseFreq: 0.30, drift: 0.85 });
    this.makeCloud(164, 44, -238, 0.84, { shape: 'puff', looseness: 0.18, density: 0.86, noiseFreq: 0.33, drift: 0.95 });

    // 3) Ethereal, barely-there misty wisps softly linking the denser clouds
    this.makeCloud(-12, 46, -216, 1.08, { shape: 'veil', looseness: 0.94, density: 0.10, noiseFreq: 0.24, flatBase: 0, stretchX: 0.32, drift: 1.05, pickable: false });
    this.makeCloud(68, 52, -242, 1.22, { shape: 'veil', looseness: 0.96, density: 0.085, noiseFreq: 0.22, flatBase: 0, stretchX: 0.30, drift: 0.92, pickable: false });
    this.makeCloud(-98, 54, -250, 1.15, { shape: 'veil', looseness: 0.92, density: 0.095, noiseFreq: 0.24, flatBase: 0, stretchX: 0.34, drift: 0.95, pickable: false });

    // 4) Far / high distant cloud banks (broader texture, softer aerial perspective)
    this.makeCloud(-24, 122, -510, 2.0, { shape: 'bank', looseness: 0.28, density: 0.72, noiseFreq: 0.21, drift: 0.55 });
    this.makeCloud(160, 108, -560, 2.2, { shape: 'drift', looseness: 0.38, density: 0.62, noiseFreq: 0.19, drift: 0.5 });
    this.makeCloud(-195, 118, -540, 2.1, { shape: 'veil', looseness: 0.95, density: 0.09, noiseFreq: 0.17, flatBase: 0, stretchX: 0.34, drift: 0.48, pickable: false });
  }

  makeCloud(x, y, z, scale, opts = {}) {
    const {
      shape = 'bank',
      looseness = 0.0,
      density = 1.0,
      noiseFreq = 0.32,
      flatBase = 1.0,
      stretchX = 1.0,
      drift = 0.9,
      pickable = true,
    } = opts;
    const unit = 6.6 * scale;
    const cl = {
      c: new V3(x, y, z), off: new V3(), offV: new V3(), q: 0, qv: 0,
      unit, nodes: [], alpha: 1, seed: rnd() * 10, baseY: y - unit * 0.52,
      looseness, density, noiseFreq, flatBase, stretchX, drift, pickable,
      wrapHalf: z < -380 ? 440 : 250,
    };
    const add = (nx, ny, nz, r) => cl.nodes.push({
      rest: new V3(nx, ny, nz).multiplyScalar(unit), r: r * unit,
      p: new V3(), v: new V3(), tw: new V3(),
      g: 1, gv: 0, alive: true, grabbed: false, regrow: 0, ph: rnd() * 6.283, nb: [], tear: 0,
    });

    if (shape === 'tower') {
      // Sculptural cumulus congestus: broad deck with an asymmetrical billowing turret
      add(-3.1, 0.02, rr(-0.3, 0.3), rr(0.88, 1.05));
      add(-1.65, -0.05, rr(-0.3, 0.3), rr(1.25, 1.42));
      add(-0.05, -0.06, rr(-0.3, 0.3), rr(1.36, 1.52));
      add(1.55, 0.0, rr(-0.3, 0.3), rr(1.18, 1.34));
      add(3.05, 0.08, rr(-0.3, 0.3), rr(0.82, 0.98));
      add(-1.2, rr(1.0, 1.22), rr(-0.25, 0.25), rr(1.18, 1.36));
      add(0.45, rr(0.88, 1.1), rr(-0.25, 0.25), rr(1.06, 1.22));
      add(2.0, rr(0.55, 0.72), rr(-0.25, 0.25), rr(0.78, 0.94));
      add(-0.65, rr(1.82, 2.08), rr(-0.2, 0.2), rr(0.95, 1.12));
      add(-1.65, rr(1.42, 1.65), rr(-0.2, 0.2), rr(0.72, 0.88));
      add(-0.4, 0.48, 1.15, 1.05);
      add(0.85, 0.45, -1.1, 1.02);
    } else if (shape === 'bank') {
      // Wide, sweeping multi-lobe cumulus bank
      add(-3.8, 0.08, rr(-0.3, 0.3), rr(0.75, 0.92));
      add(-2.3, 0.0, rr(-0.3, 0.3), rr(1.12, 1.28));
      add(-0.7, -0.05, rr(-0.3, 0.3), rr(1.3, 1.46));
      add(0.95, -0.05, rr(-0.3, 0.3), rr(1.36, 1.52));
      add(2.55, 0.0, rr(-0.3, 0.3), rr(1.15, 1.3));
      add(3.95, 0.08, rr(-0.3, 0.3), rr(0.78, 0.94));
      add(-1.4, rr(0.68, 0.86), rr(-0.25, 0.25), rr(0.96, 1.14));
      add(0.35, rr(0.98, 1.2), rr(-0.25, 0.25), rr(1.18, 1.34));
      add(1.85, rr(0.86, 1.06), rr(-0.25, 0.25), rr(1.04, 1.18));
      add(1.0, rr(1.62, 1.85), rr(-0.2, 0.2), rr(0.86, 1.02));
      add(0.6, 0.42, 1.15, 1.06);
      add(-0.9, 0.38, -1.1, 1.02);
    } else if (shape === 'puff') {
      // Compact, buoyant fair-weather cumulus tuft
      add(-1.7, 0.05, rr(-0.25, 0.25), rr(0.88, 1.04));
      add(-0.3, -0.04, rr(-0.25, 0.25), rr(1.18, 1.34));
      add(1.15, 0.02, rr(-0.25, 0.25), rr(1.08, 1.22));
      add(2.35, 0.1, rr(-0.25, 0.25), rr(0.72, 0.88));
      add(-0.55, rr(0.75, 0.95), rr(-0.2, 0.2), rr(0.95, 1.1));
      add(0.8, rr(0.65, 0.85), rr(-0.2, 0.2), rr(0.85, 1.0));
      add(0.1, 0.32, 0.95, 0.92);
      add(-0.2, 0.3, -0.95, 0.9);
    } else if (shape === 'veil') {
      // Long, loose smoky/misty connecting veil bridging denser clouds
      add(-4.4, rr(-0.25, 0.25), rr(-0.4, 0.4), rr(1.05, 1.25));
      add(-2.4, rr(-0.15, 0.35), rr(-0.4, 0.4), rr(1.3, 1.5));
      add(-0.3, rr(-0.1, 0.4), rr(-0.4, 0.4), rr(1.38, 1.58));
      add(1.85, rr(-0.2, 0.3), rr(-0.4, 0.4), rr(1.28, 1.48));
      add(3.9, rr(-0.25, 0.25), rr(-0.4, 0.4), rr(1.0, 1.22));
      add(-1.1, rr(0.45, 0.75), rr(-0.3, 0.3), rr(0.95, 1.15));
      add(1.3, rr(0.35, 0.65), rr(-0.3, 0.3), rr(0.92, 1.12));
    } else {
      // Elongated fair-weather drift cloud
      add(-3.5, 0.05, rr(-0.3, 0.3), rr(0.78, 0.94));
      add(-1.95, 0.0, rr(-0.3, 0.3), rr(1.1, 1.26));
      add(-0.3, -0.04, rr(-0.3, 0.3), rr(1.24, 1.38));
      add(1.35, 0.0, rr(-0.3, 0.3), rr(1.14, 1.28));
      add(2.95, 0.06, rr(-0.3, 0.3), rr(0.8, 0.96));
      add(-0.95, rr(0.7, 0.88), rr(-0.25, 0.25), rr(0.94, 1.1));
      add(0.68, rr(0.76, 0.96), rr(-0.25, 0.25), rr(0.98, 1.14));
      add(2.05, rr(0.48, 0.66), rr(-0.25, 0.25), rr(0.76, 0.9));
      add(-0.1, rr(1.26, 1.45), rr(-0.2, 0.2), rr(0.8, 0.94));
      add(0.3, 0.35, 1.05, 0.95);
      add(-0.6, 0.35, -1.05, 0.95);
    }

    for (const a of cl.nodes) {
      a.tear = 2.05 * a.r;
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
      if (!cl.pickable || cl.alpha < 0.5) continue;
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
    this.onGrab?.(hit.node.p);
    return true;
  }

  endGrab() {
    const g = this.grab;
    if (!g) return;
    if (g.piece) {
      const pc = g.piece;
      pc.state = 'fall';
      pc.fallT = 0;
      pc.fAtRelease = pc.f;
      pc.shapeAtRelease = pc.shape;
      pc.releaseSize = pc.size;
      const sp = pc.v.length(), cap = 10;
      if (sp > cap) pc.v.multiplyScalar(cap / sp);
      // If released while still far back near the cloud, guide it gently onto
      // the sunlit sloping focus meadow so the player can watch it condense.
      if (pc.p.z < -52) {
        const tz = rr(-46, -20);
        const tx = clamp(pc.p.x * (tz / pc.p.z), -Math.abs(tz) * 0.42, Math.abs(tz) * 0.42);
        pc.landTarget = new V3(tx, 0, tz);
      } else {
        pc.landTarget = null;
      }
      this.onRelease?.(pc.p);
    } else {
      g.node.grabbed = false;
      this.onStretch?.(0, g.node.p, false);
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

  tearOff() {
    const { node: nd, cloud: cl } = this.grab;
    const sv = tA.copy(nd.p).sub(nd.tw).clone();
    const pullDir = sv.lengthSq() > 1e-4 ? sv.clone().normalize() : new V3(0, -1, 0);
    // Exact radius of the pulled lobe on the frame right before snap
    const snapR = nd.r * 0.82;
    const parentCenter = new V3().copy(cl.c).add(cl.off);
    // Spawn the torn piece matching 1:1 with the pulled lobe's size, position,
    // noise origin, and noise scale — zero pop, zero jump — elongated along the
    // pull axis so it snaps back elastically into a round puff.
    const piece = this.makePiece(nd.p, nd.v, snapR, this.grab.t, {
      seed: cl.seed,
      looseness: cl.looseness,
      noiseFreq: cl.noiseFreq,
      density: cl.density,
      noiseOffset: nd.p.clone().sub(parentCenter),
      noiseUnit0: cl.unit,
      tearAxis: pullDir,
      elast: 0.92,
      elastV: -1.8,
    });
    // Leave the upper half of the snapped bridge on the parent cloud to whip
    // elastically back into the parent's belly.
    this.stub = {
      cloud: cl,
      rest: nd.rest.clone(),
      a: nd.tw.clone(),
      b: nd.tw.clone().lerp(nd.p, 0.48),
      v: sv.clone().multiplyScalar(-1.6),
      rA: nd.r * 0.68,
      rB: nd.r * 0.22,
      life: 0.42,
      max: 0.42,
    };
    this.grab.piece = piece;
    this.finishTear(cl, nd, sv, piece);
  }

  makePiece(pos, vel, size, dist, opts = {}) {
    const heading = (rnd() < 0.5 ? 1 : -1) * Math.PI / 2 + rr(-0.55, 0.55);
    const sc = SHEEP_SCALE * rr(0.9, 1.08);
    const tearAxis = (opts.tearAxis ?? new V3(0, -1, 0)).clone().normalize();
    const tailDir = tearAxis.clone().negate();
    const piece = {
      p: pos.clone(), v: vel.clone().multiplyScalar(0.3),
      size, size0: size, heldSize: 1.48 * rr(0.92, 1.08),
      dist, dist0: dist,
      state: 'held', t: 0, fallT: 0, f: 0, shape: 0, alpha: 1,
      fAtRelease: 0, shapeAtRelease: 0, releaseSize: size,
      looseness: opts.looseness ?? 0.2,
      baseLooseness: opts.looseness ?? 0.2,
      noiseFreq: opts.noiseFreq ?? 0.35,
      density: opts.density ?? 1.0,
      noiseOffset: opts.noiseOffset ?? new V3(),
      noiseUnit0: opts.noiseUnit0 ?? size,
      tearAxis,
      tailDir,
      elast: opts.elast ?? 0,
      elastV: opts.elastV ?? 0,
      jig: 0, jigV: 1.4, squash: 0, squashV: 0,
      heading, scale: sc, seed: opts.seed ?? rnd() * 10, hatched: false,
      blobs: [],
    };
    // Calibrated so the 5 smooth-unioned spheres at elast=0 have an exact
    // visual radius of ~1.00 * size (matching the single pulled lobe 1:1!).
    const dirs = [
      [0, 0, 0, 0.78],
      [tailDir.x * 0.38, tailDir.y * 0.38, tailDir.z * 0.38, 0.44],
      [tearAxis.x * 0.24 - 0.22, tearAxis.y * 0.24 + 0.10, tearAxis.z * 0.24 - 0.14, 0.48],
      [tailDir.x * 0.20 + 0.24, tailDir.y * 0.20 - 0.10, tailDir.z * 0.20 + 0.16, 0.46],
      [0.08, 0.24, -0.26, 0.44],
    ];
    const ch = Math.cos(heading), sh = Math.sin(heading);
    BODY_BLOBS.forEach(([bx, by, bz, br], i) => {
      const [cx, cy, cz, cr] = dirs[i];
      const lx = bx - BODY_CENTER[0], ly = by - BODY_CENTER[1], lz = bz - BODY_CENTER[2];
      piece.blobs.push({
        cloud: new V3(cx + rr(-0.08, 0.08), cy + rr(-0.08, 0.08), cz + rr(-0.08, 0.08)), cr,
        wool: new V3(lx * ch + lz * sh, ly, -lx * sh + lz * ch).multiplyScalar(sc), wr: br * sc,
        wob: new V3(), wobV: new V3(rr(-1, 1), rr(-1, 1), rr(-1, 1)).multiplyScalar(2.2),
        pos: new V3(), r: 0,
      });
    });
    this.pieces.push(piece);
    return piece;
  }

  dropPiece(pos, size = 1.2) {
    const pc = this.makePiece(pos, new V3(), size, 30);
    pc.state = 'fall';
    pc.releaseSize = size;
    return pc;
  }

  beginSheepInflate(pos, heading, scale, seed) {
    const size0 = scale * 0.5;
    const pc = this.makePiece(pos, new V3(), size0, 24, {
      seed,
      looseness: 0.20,
      noiseFreq: 0.36,
      density: 1.0,
      noiseUnit0: size0,
      tearAxis: new V3(0, 1, 0),
      elast: 0,
      elastV: 0,
    });
    pc.heading = heading;
    pc.scale = scale;
    const ch = Math.cos(heading), sh = Math.sin(heading);
    BODY_BLOBS.forEach(([bx, by, bz, br], i) => {
      const lx = bx - BODY_CENTER[0], ly = by - BODY_CENTER[1], lz = bz - BODY_CENTER[2];
      pc.blobs[i].wool.set(lx * ch + lz * sh, ly, -lx * sh + lz * ch).multiplyScalar(scale);
      pc.blobs[i].wr = br * scale;
      pc.blobs[i].wob.set(0, 0, 0);
      pc.blobs[i].wobV.set(0, 0, 0);
    });
    pc.state = 'inflate';
    pc.shape = 1;
    pc.f = 1;
    pc.alpha = 0;
    pc.looseness = 0;
    pc.baseLooseness = 0.30;
    pc.woolSwell = 1.107;
    pc.heldSize = 1.16 * rr(0.96, 1.04);
    pc.jig = 0;
    pc.jigV = 0;
    this.layoutPiece(pc);
    return pc;
  }

  syncSheepInflate(pc, cx, cy, cz, u, lift, inflating, dt = 0.016) {
    if (!pc) return;
    pc.p.set(cx, cy + lift, cz);
    const handoffU = 0.15;
    const handoffSwell = 1.0 + 1.15 * Math.pow(handoffU, 1.25);
    if (u < handoffU) {
      pc.alpha = 0;
      pc.shape = 1;
      pc.f = 1;
      pc.looseness = 0;
      pc.density = 1.0;
      pc.woolSwell = handoffSwell;
      pc.size = pc.size0 * handoffSwell;
      this.layoutPiece(pc);
      return;
    }

    // Single continuous monotonic curve (zero mid-motion stall):
    // firmness stays crisp early (f^3 in shader) while swelling into a defined
    // cloud, then fluidly blooms into a lighter, slightly translucent diffuse
    // cloud right into the poof burst.
    const v = clamp((u - handoffU) / (1 - handoffU), 0, 1);

    pc.woolSwell = handoffSwell + 0.34 * Math.pow(v, 1.05);
    pc.shape = clamp(1.0 - Math.pow(v, 1.25), 0, 1);
    pc.f = clamp(1.0 - Math.pow(v, 1.65), 0, 1);
    pc.looseness = 0.30 * Math.pow(v, 1.75);
    pc.density = 1.0 - 0.38 * Math.pow(v, 1.5);
    pc.alpha = 1.0 - 0.16 * Math.pow(v, 1.6);

    const startSize = pc.size0 * handoffSwell;
    const endSize = pc.heldSize * 1.16;
    pc.size = startSize + (endSize - startSize) * Math.pow(v, 1.15);

    if (inflating && v > 0.72) {
      const quiver = smooth(0.72, 1.0, v) * 6.5 * dt;
      for (const b of pc.blobs) {
        b.wobV.x += rr(-1, 1) * quiver;
        b.wobV.y += rr(-1, 1) * quiver;
        b.wobV.z += rr(-1, 1) * quiver;
      }
    }
    this.layoutPiece(pc);
  }

  removePiece(pc) {
    if (!pc) return;
    const idx = this.pieces.indexOf(pc);
    if (idx >= 0) this.pieces.splice(idx, 1);
  }

  poofPiece(pc) {
    if (!pc) return;
    this.layoutPiece(pc);
    const center = pc.p.clone();
    const parentSeed = pc.seed;
    const parentSize = pc.size;
    const parentFreq = pc.noiseFreq;
    const parentLoose = pc.looseness;
    const parentDens = pc.density;
    const parentAlpha = pc.alpha;
    this.removePiece(pc);

    // If many dissolving puffs are already active, gently accelerate the oldest
    // ones so we always stay comfortably within the GPU object budget.
    const existingDissolve = this.pieces.filter((p) => p.state === 'dissolve');
    if (existingDissolve.length > 8) {
      for (let i = 0; i < existingDissolve.length - 8; i++) {
        existingDissolve[i].dissolveRate = Math.max(existingDissolve[i].dissolveRate || 1, 2.4);
      }
    }

    // Disintegrate into a randomized count (3..6) of asymmetric, volume-conserving
    // cloud chunks packed inside the parent's silhouette (shared 3D noise origin
    // & seed) so every pop fractures uniquely without losing total mass.
    const count = 3 + Math.floor(rnd() * 4); // 3, 4, 5, or 6 parts
    const rawVols = [];
    let volSum = 0;
    for (let i = 0; i < count; i++) {
      const w = i === 0 ? rr(0.95, 1.55) : rr(0.26, 1.15);
      rawVols.push(w);
      volSum += w;
    }
    // Shuffle so larger chunks land in unpredictable positions
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = rawVols[i]; rawVols[i] = rawVols[j]; rawVols[j] = tmp;
    }
    const targetVol = rr(0.88, 0.98);
    const sizeFracs = rawVols.map((w) => clamp(Math.cbrt((w / volSum) * targetVol), 0.35, 0.78));

    // Generate varied 3D directions with mild repulsion so chunks spread organically
    const dirs = [];
    const baseAng = rnd() * 6.283;
    for (let i = 0; i < count; i++) {
      const ang = baseAng + (i + rr(-0.34, 0.34)) * (6.283 / count);
      const yBias = rr(-0.32, 0.95);
      // Slightly favor horizontal (X) & upward (Y) spread over deep Z overlap
      dirs.push(new V3(Math.cos(ang) * rr(0.75, 1.15), yBias, Math.sin(ang) * rr(0.42, 0.78)).normalize());
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < count; i++) {
        for (let j = i + 1; j < count; j++) {
          const dx = dirs[i].x - dirs[j].x;
          const dy = dirs[i].y - dirs[j].y;
          const dz = dirs[i].z - dirs[j].z;
          const d = Math.hypot(dx, dy, dz);
          if (d < 0.85 && d > 1e-4) {
            const push = (0.85 - d) * 0.35 / d;
            dirs[i].x += dx * push; dirs[i].y += dy * push; dirs[i].z += dz * push;
            dirs[j].x -= dx * push; dirs[j].y -= dy * push; dirs[j].z -= dz * push;
            dirs[i].normalize();
            dirs[j].normalize();
          }
        }
      }
    }

    for (let i = 0; i < count; i++) {
      const dir = dirs[i];
      const sizeFrac = sizeFracs[i];
      // Larger chunks sit slightly closer to center; smaller fragments toward the outer rim
      const offFrac = clamp(0.24 + (0.78 - sizeFrac) * 0.65 + rr(-0.06, 0.06), 0.20, 0.52);
      const offset = dir.clone().multiplyScalar(parentSize * offFrac);
      const spawnPos = center.clone().add(offset);

      const puffSize = parentSize * sizeFrac;
      // Smaller fragments burst a bit brisker; heavier chunks drift lazily
      const burstDir = dir.clone();
      burstDir.y = Math.max(burstDir.y, 0.08) + rr(0.05, 0.24);
      burstDir.normalize();
      const massSpeed = 1.6 + (0.82 - sizeFrac) * 3.4;
      const speed = massSpeed * rr(0.82, 1.24);
      const vel = burstDir.clone().multiplyScalar(speed);
      vel.x += WIND_DIR.x * rr(0.35, 1.45);
      vel.y += rr(0.25, 0.95);
      vel.z += WIND_DIR.y * rr(0.35, 1.45);

      const alpha0 = parentAlpha * rr(0.90, 0.97);
      const density0 = parentDens * rr(0.74, 0.86);

      const puff = {
        p: spawnPos,
        v: vel,
        size: puffSize,
        size0: puffSize,
        heldSize: puffSize,
        dist: 24,
        dist0: 24,
        state: 'dissolve',
        t: 0,
        fallT: 0,
        life: 0,
        maxLife: rr(1.55, 2.85) * (0.82 + sizeFrac * 0.35),
        dissolveRate: 1,
        windMul: rr(0.75, 1.55),
        f: 0,
        shape: 0,
        alpha: alpha0,
        alpha0,
        fAtRelease: 0,
        shapeAtRelease: 0,
        releaseSize: puffSize,
        looseness: parentLoose,
        baseLooseness: parentLoose,
        noiseFreq: parentFreq * rr(0.92, 1.12),
        density: density0,
        density0,
        // Inherit exact 3D noise frame & seed from the parent cloud (zero texture snap!)
        noiseOffset: offset.clone(),
        noiseUnit0: parentSize,
        tearAxis: burstDir.clone(),
        tailDir: burstDir.clone().negate(),
        elast: rr(0.12, 0.42),
        elastV: rr(-1.8, -1.0),
        jig: 0,
        jigV: rr(0.6, 1.6),
        squash: rr(-0.14, 0.04),
        squashV: rr(0.8, 1.8),
        heading: rnd() * 6.283,
        scale: SHEEP_SCALE,
        seed: parentSeed,
        hatched: true,
        blobs: [],
      };

      // Randomize each chunk's silhouette: 2..4 asymmetric smooth-unioned spheres
      const blobCount = sizeFrac > 0.58 ? (rnd() < 0.55 ? 4 : 3) : (rnd() < 0.4 ? 2 : 3);
      const a1 = rnd() * 6.283, e1 = rr(-0.55, 0.55);
      const d1x = Math.cos(a1) * Math.cos(e1);
      const d1y = Math.sin(e1);
      const d1z = Math.sin(a1) * Math.cos(e1);
      const miniSpecs = [
        [rr(-0.06, 0.06), rr(-0.06, 0.06), rr(-0.06, 0.06), rr(0.66, 0.80)],
        [d1x * rr(0.28, 0.46), d1y * rr(0.24, 0.42) + rr(-0.06, 0.12), d1z * rr(0.28, 0.46), rr(0.40, 0.56)],
      ];
      if (blobCount >= 3) {
        const a2 = a1 + rr(1.7, 4.4), e2 = rr(-0.45, 0.55);
        miniSpecs.push([
          Math.cos(a2) * Math.cos(e2) * rr(0.26, 0.48),
          Math.sin(e2) * rr(0.22, 0.40) + rr(-0.04, 0.14),
          Math.sin(a2) * Math.cos(e2) * rr(0.26, 0.48),
          rr(0.36, 0.52),
        ]);
      }
      if (blobCount >= 4) {
        const a3 = a1 + rr(0.8, 5.4), e3 = rr(-0.4, 0.6);
        miniSpecs.push([
          Math.cos(a3) * Math.cos(e3) * rr(0.24, 0.46),
          Math.sin(e3) * rr(0.24, 0.42),
          Math.sin(a3) * Math.cos(e3) * rr(0.24, 0.46),
          rr(0.32, 0.46),
        ]);
      }
      for (const [cx, cy2, cz, cr] of miniSpecs) {
        puff.blobs.push({
          cloud: new V3(cx, cy2, cz),
          cr,
          wool: new V3(),
          wr: cr * puffSize,
          wob: new V3(),
          wobV: new V3(rr(-1, 1), rr(-1, 1), rr(-1, 1)).multiplyScalar(rr(1.2, 2.4)),
          pos: new V3(),
          r: cr * puffSize,
        });
      }
      this.layoutPiece(puff);
      this.pieces.push(puff);
    }
  }

  finishTear(cl, nd, sv, piece) {
    nd.alive = false; nd.grabbed = false; nd.regrow = 6.5; this.neck = null;
    const dir = tB.copy(sv).normalize();
    cl.qv += 2.3;
    cl.offV.addScaledVector(dir, -0.42 * cl.unit);
    for (const o of cl.nodes) {
      if (!o.alive) continue;
      const k = 1 / (1 + o.p.distanceTo(piece.p) / cl.unit * 0.3);
      o.v.addScaledVector(dir, -0.85 * cl.unit * k);
      o.v.x += rr(-1, 1) * 0.22 * cl.unit * k;
      o.v.y += rr(-1, 1) * 0.22 * cl.unit * k;
    }
    this.onTear?.(piece.p);
  }

  update(dt, time, ray, groundHit) {
    if (this.grab && !this.grab.piece) {
      this.finger.copy(ray.origin).addScaledVector(ray.direction, this.grab.t);
      this.hasFinger = true;
    }
    this.updateClouds(dt, time);
    if (this.stub) {
      this.stub.life -= dt;
      const sb = this.stub;
      if (sb.life <= 0) {
        this.stub = null;
      } else {
        // Keep stub root riding with the drifting/recoiling parent cloud
        sb.a.copy(sb.cloud.c).add(sb.cloud.off).add(sb.rest);
        sb.v.x += ((sb.a.x - sb.b.x) * 85 - sb.v.x * 8) * dt;
        sb.v.y += ((sb.a.y - sb.b.y) * 85 - sb.v.y * 8) * dt;
        sb.v.z += ((sb.a.z - sb.b.z) * 85 - sb.v.z * 8) * dt;
        sb.b.addScaledVector(sb.v, dt);
      }
    }
    if (this.grab && !this.grab.piece && this.hasFinger) {
      const nd = this.grab.node;
      const stretch = Math.min(1, nd.p.distanceTo(nd.tw) / (nd.tear * 0.90));
      this.onStretch?.(stretch, nd.p, true);
      // Tear based on the actual stretched lobe distance so fast flicks still
      // visibly stretch the cotton bridge out before snapping free.
      if (nd.p.distanceTo(nd.tw) > nd.tear * 0.90) this.tearOff();
    } else {
      this.onStretch?.(0, null, false);
    }
    this.updatePieces(dt, time, ray, groundHit);
  }

  updateClouds(dt, time) {
    const K = 38, D = 3.3, KC = 30, KF = 165, h = dt / 2;
    this.neck = null;
    for (const cl of this.clouds) {
      cl.c.x += WIND_DIR.x * cl.drift * dt;
      if (cl.c.x < -cl.wrapHalf) {
        cl.c.x += cl.wrapHalf * 2;
        for (const n of cl.nodes) n.p.x += cl.wrapHalf * 2;
      }
      const fadeStart = cl.wrapHalf * 0.72, fadeEnd = cl.wrapHalf * 0.96;
      cl.alpha = 1 - smooth(fadeStart, fadeEnd, Math.abs(cl.c.x));
      for (let s = 0; s < 2; s++) {
        cl.qv += (-70 * cl.q - 4.2 * cl.qv) * h; cl.q += cl.qv * h;
        cl.offV.addScaledVector(cl.off, -30 * h).multiplyScalar(1 - 3 * h);
        cl.off.addScaledVector(cl.offV, h);
        for (const nd of cl.nodes) this.nodeTarget(cl, nd, time);
        for (const nd of cl.nodes) {
          if (!nd.alive) continue;
          const held = nd.grabbed && this.hasFinger;
          const ks = held ? 7 : K;
          let ax = (nd.tw.x - nd.p.x) * ks, ay = (nd.tw.y - nd.p.y) * ks, az = (nd.tw.z - nd.p.z) * ks;
          for (const o of nd.nb) {
            if (!o.alive) continue;
            const dx = (o.p.x - nd.p.x) - (o.tw.x - nd.tw.x);
            const dy = (o.p.y - nd.p.y) - (o.tw.y - nd.tw.y);
            const dz = (o.p.z - nd.p.z) - (o.tw.z - nd.tw.z);
            let w = held ? 0.22 : 1;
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
          if (n.regrow <= 0) {
            n.alive = true; n.p.copy(n.tw); n.v.set(0, 0, 0); n.g = 0.05; n.gv = 0; cl.qv -= 0.6;
            this.onRegrow?.(n.p);
          }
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
      // Underdamped elastic snap-back spring: elongated -> squashed overshoot -> round puff
      pc.elastV += (-58 * pc.elast - 4.2 * pc.elastV) * dt;
      pc.elast += pc.elastV * dt;
      pc.jigV += (-150 * pc.jig - 6 * pc.jigV) * dt; pc.jig += pc.jigV * dt;
      pc.squashV += (-120 * pc.squash - 9 * pc.squashV) * dt; pc.squash += pc.squashV * dt;

      if (pc.state === 'held') {
        const o = ray.origin, d = ray.direction;
        const hit = groundHit(o, d);
        // Natural 3D placement: when aimed at the sky, swoop into elevated
        // mid-air (~56m); when aimed over the meadow, place at the actual
        // terrain depth (15m close foreground .. 52m upper meadow slope).
        const targetDist = hit < 68 ? clamp(hit - 3.5, 14, 52) : 56;
        pc.dist += (targetDist - pc.dist) * (1 - Math.exp(-dt * 4.8));
        tA.copy(o).addScaledVector(d, pc.dist);
        const gy = terrainHeight(tA.x, tA.z);
        if (tA.y < gy + 1.2) tA.y = gy + 1.2;

        pc.v.x += ((tA.x - pc.p.x) * 105 - pc.v.x * 12) * dt;
        pc.v.y += ((tA.y - pc.p.y) * 105 - pc.v.y * 12) * dt;
        pc.v.z += ((tA.z - pc.p.z) * 105 - pc.v.z * 12) * dt;
        pc.p.addScaledVector(pc.v, dt);

        // Altitude-driven definition: loose and cloud-like high up, gradually
        // tightening & condensing as the player brings it close to the meadow.
        const alt = Math.max(0, pc.p.y - terrainHeight(pc.p.x, pc.p.z));
        const nearGround = 1 - smooth(1.6, 13.0, alt);
        const targetF = nearGround * 0.55;
        const targetShape = nearGround * 0.45;
        pc.f += (targetF - pc.f) * (1 - Math.exp(-dt * 5.0));
        pc.shape += (targetShape - pc.shape) * (1 - Math.exp(-dt * 5.0));
        pc.looseness = pc.baseLooseness * (1 - nearGround * 0.85);

        // Seamless swoop from sky-depth into meadow airspace:
        // Keep angular size 100% continuous while leaving the cloud (zero sudden
        // ballooning on fast pulls!), then hold a physical world size once inside
        // the meadow (dist <= 56m) so closer = bigger, further = smaller!
        const dMeadow = 56;
        const inSky = smooth(dMeadow, Math.max(dMeadow + 10, pc.dist0), pc.dist);
        const condensed = pc.heldSize * (1 - nearGround * 0.36);
        const skyContinuous = pc.size0 * (pc.dist / Math.max(pc.dist0, 1));
        pc.size = condensed + (skyContinuous - condensed) * inSky;
      } else if (pc.state === 'fall') {
        pc.fallT += dt;
        const u = clamp(pc.fallT / 0.95, 0, 1);
        pc.shape = pc.shapeAtRelease + (1 - pc.shapeAtRelease) * easeInOut(u);
        pc.f = pc.fAtRelease + (1 - pc.fAtRelease) * smooth(0.05, 1.05, pc.fallT);
        pc.looseness = pc.baseLooseness * (1 - pc.f);
        pc.size = pc.releaseSize + (pc.scale * 0.5 - pc.releaseSize) * easeInOut(u);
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
          const impact = Math.min(1.2, Math.abs(pc.v.y) / 9 + 0.45);
          pc.p.y = gy + bottom;
          pc.squashV -= Math.min(5.5, Math.abs(pc.v.y) * 0.45 + 2.2);
          pc.v.set(0, 0, 0);
          pc.state = 'landed';
          this.onLand?.(pc.p, impact);
        }
      } else if (pc.state === 'landed') {
        pc.fallT += dt;
        const u = clamp(pc.fallT / 0.95, 0, 1);
        pc.shape = Math.max(pc.shape, pc.shapeAtRelease + (1 - pc.shapeAtRelease) * easeInOut(u));
        pc.f = Math.min(1, Math.max(pc.f + dt * 1.6, smooth(0.05, 1.05, pc.fallT)));
        pc.looseness = pc.baseLooseness * (1 - pc.f);
        pc.size = pc.releaseSize + (pc.scale * 0.5 - pc.releaseSize) * pc.shape;
        const gy = terrainHeight(pc.p.x, pc.p.z);
        const bottom = (1 - pc.shape) * pc.size * 1.05 + pc.shape * BODY_CENTER[1] * pc.scale;
        pc.p.y += (gy + bottom - pc.p.y) * Math.min(1, dt * 12);
        if (!pc.hatched && pc.shape >= 0.995 && pc.f >= 0.995 && Math.abs(pc.squash) < 0.06) {
          pc.hatched = true;
          this.onHatch?.(pc);
          // Hand off cleanly in one frame: the solid sheep body takes the exact
          // position and launches into its hop, so no cloud lingers underneath.
          this.pieces.splice(i, 1);
          continue;
        }
      } else if (pc.state === 'inflate') {
        // Driven in lockstep by flock.update -> syncSheepInflate (which lays out blobs)
        continue;
      } else if (pc.state === 'dissolve') {
        pc.life += dt * (pc.dissolveRate || 1);
        const progress = clamp(pc.life / pc.maxLife, 0, 1);
        pc.v.multiplyScalar(Math.exp(-dt * 1.15));
        const wm = pc.windMul || 1;
        const driftScale = (0.45 + 1.25 * progress) * wm;
        pc.p.x += (pc.v.x + WIND_DIR.x * 1.35 * driftScale) * dt;
        pc.p.y += (pc.v.y + 0.45 + 0.35 * progress) * dt;
        pc.p.z += (pc.v.z + WIND_DIR.y * 1.35 * driftScale) * dt;
        const gy = terrainHeight(pc.p.x, pc.p.z);
        const minY = gy + pc.size * 0.42;
        if (pc.p.y < minY) pc.p.y = minY;

        pc.looseness = pc.baseLooseness + (0.94 - pc.baseLooseness) * Math.pow(progress, 0.85);
        // Slightly taper size as outer vapor evaporates so separated chunks read cleanly
        pc.size = pc.size0 * (1.0 - 0.14 * Math.pow(progress, 1.2));
        pc.density = (pc.density0 ?? 0.55) * (1 - 0.68 * Math.pow(progress, 0.9));
        pc.alpha = (pc.alpha0 ?? 0.80) * (1 - smooth(0.14, 1.0, progress));
        if (progress >= 1 || pc.alpha <= 0.004) {
          this.pieces.splice(i, 1);
          continue;
        }
      }
      this.layoutPiece(pc, time);
    }
  }

  layoutPiece(pc) {
    const s = pc.shape;
    const spd = pc.v.length();
    const stretch = Math.min(spd * 0.018, 0.32) * (1 - s);
    let ax = 0, ay = 1, az = 0;
    if (spd > 0.01) { ax = pc.v.x / spd; ay = pc.v.y / spd; az = pc.v.z / spd; }
    const sq = pc.squash;
    terrainNormal(pc.p.x, pc.p.z, tC);
    tC.lerp(UP, 0.4).normalize();
    qTilt.setFromUnitVectors(UP, tC);
    const tiltAmt = smooth(0.5, 1.0, s);
    // Elastic deformation tensor along pc.tearAxis (volume-preserving stretch/squash)
    const e = clamp(pc.elast, -0.65, 1.35) * (1 - s);
    const eLong = 1 + e * 0.92;                         // up to ~2.0x elongated at snap, ~0.58x on recoil squash
    const eSide = 1 / Math.sqrt(Math.max(0.35, eLong)); // thins radially when stretched, bulges wide on recoil
    const tx = pc.tearAxis.x, ty = pc.tearAxis.y, tz = pc.tearAxis.z;
    const tailWhip = Math.max(0, e);

    for (let i = 0; i < pc.blobs.length; i++) {
      const b = pc.blobs[i];
      b.wobV.addScaledVector(b.wob, -90 * 0.016).multiplyScalar(1 - 5 * 0.016);
      b.wob.addScaledVector(b.wobV, 0.016);
      tA.copy(b.cloud).multiplyScalar(pc.size);
      // Trailing tear-tail whips back smoothly from the snapped bridge midpoint
      if (i === 1 && tailWhip > 0.01) {
        tA.addScaledVector(pc.tailDir, pc.size * 0.85 * tailWhip);
      } else if (i === 3 && tailWhip > 0.01) {
        tA.addScaledVector(pc.tailDir, pc.size * 0.32 * tailWhip);
      }
      // Apply elastic stretch/squash along the tear axis
      if (Math.abs(e) > 0.002) {
        const td = tA.x * tx + tA.y * ty + tA.z * tz;
        tA.set(
          (tA.x - tx * td) * eSide + tx * td * eLong,
          (tA.y - ty * td) * eSide + ty * td * eLong,
          (tA.z - tz * td) * eSide + tz * td * eLong,
        );
      }
      const dot = tA.x * ax + tA.y * ay + tA.z * az;
      const g1 = stretch + pc.jig * 0.1, g2 = 1 - 0.38 * stretch - 0.05 * pc.jig;
      tA.set(
        (tA.x - ax * dot) * g2 + ax * dot * (1 + g1),
        (tA.y - ay * dot) * g2 + ay * dot * (1 + g1),
        (tA.z - az * dot) * g2 + az * dot * (1 + g1),
      );
      tA.addScaledVector(b.wob, pc.size * 0.06 * (1 - s));
      const ws = pc.woolSwell || 1;
      tB.copy(b.wool).multiplyScalar(ws);
      if (tiltAmt > 0.001) tB.applyQuaternion(qTilt);
      b.pos.copy(tA).lerp(tB, s);
      b.pos.y *= 1 + sq * 0.9;
      b.pos.x *= 1 - sq * 0.45;
      b.pos.z *= 1 - sq * 0.45;
      b.pos.add(pc.p);
      // Thin the stretched tail & core radius slightly while elongated, rebound plump on squash
      const rMod = i === 1 ? (1 - 0.30 * tailWhip) : (1 - 0.16 * e);
      b.r = b.cr * pc.size * rMod * (1 - s) + b.wr * ws * s;
      b.r *= 1 - sq * 0.15;
    }
  }

  // ---------- GPU packing ----------
  pack(u) {
    const objA = u.uObjA.value, objB = u.uObjB.value, objC = u.uObjC.value;
    const objD = u.uObjD.value, objE = u.uObjE.value, objN = u.uObjN.value, blobs = u.uBlobs.value;
    let o = 0, b = 0;
    let neckActive = false;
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
      const isStub = !isNeck && this.stub && this.stub.cloud === cl;
      if (isNeck) {
        const n = this.neck;
        const st = n.st;
        const rA = n.node.r * 0.72, rB = n.node.r * 0.68, rM = n.node.r * (0.54 - 0.36 * st);
        u.uNeckA.value.set(n.a.x, n.a.y, n.a.z, rA);
        u.uNeckB.value.set(n.b.x, n.b.y, n.b.z, rB);
        u.uNeckInfo.value.set(o, rM, 1, 0);
        maxR = Math.max(maxR, Math.hypot(n.b.x - cx, n.b.y - cy, n.b.z - cz) + rB * 1.4);
        neckActive = true;
      } else if (isStub) {
        const sb = this.stub;
        const f = clamp(sb.life / sb.max, 0, 1);
        u.uNeckA.value.set(sb.a.x, sb.a.y, sb.a.z, sb.rA * f);
        u.uNeckB.value.set(sb.b.x, sb.b.y, sb.b.z, sb.rB * f);
        u.uNeckInfo.value.set(o, sb.rB * 0.8 * f, 1, 0);
        maxR = Math.max(maxR, Math.hypot(sb.b.x - cx, sb.b.y - cy, sb.b.z - cz) + sb.rB * 1.4);
        neckActive = true;
      }
      const pad = cl.unit * (0.9 + cl.looseness * 0.9);
      objA[o].set(cx, cy, cz, maxR + pad);
      objB[o].set(start, b - start, cl.alpha, 0);
      objC[o].set(cl.unit, cl.unit * (0.95 + cl.looseness * 0.45), cl.noiseFreq, cl.seed);
      objD[o].set(cl.baseY, cl.flatBase, 0, 0);
      objE[o].set(cl.looseness, cl.density, cl.stretchX, 0);
      objN[o].set(cx, cy, cz, cl.unit);
      o++;
    }
    if (!neckActive) u.uNeckInfo.value.set(-1, 0, 0, 0);
    for (const pc of this.pieces) {
      if (o >= MAX_OBJ) break;
      if (pc.alpha < 0.004) continue;
      const start = b;
      let maxR = 0;
      for (const bl of pc.blobs) {
        if (b >= MAX_BLOBS) break;
        blobs[b++].set(bl.pos.x, bl.pos.y, bl.pos.z, bl.r);
        maxR = Math.max(maxR, bl.pos.distanceTo(pc.p) + bl.r);
      }
      const s = pc.shape;
      const ws = pc.woolSwell || 1;
      const k = pc.size * (0.58 + pc.looseness * 0.25) * (1 - s) + 0.16 * pc.scale * ws * s;
      const pad = k * 0.5 + pc.size * (0.65 + pc.looseness * 0.5) * (1 - s) + 0.08;
      objA[o].set(pc.p.x, pc.p.y, pc.p.z, maxR + pad);
      objB[o].set(start, b - start, pc.alpha, pc.f);
      const freq = pc.noiseFreq + (0.62 - pc.noiseFreq) * s;
      objC[o].set(pc.size, k, freq, pc.seed);
      objD[o].set(-1e4, 0, Math.cos(pc.heading), Math.sin(pc.heading));
      objE[o].set(pc.looseness, pc.density, 1.0, 0);
      // Continuous noise frame: matches parent cloud exactly at t=0, then rides with pc.p
      const nScale = pc.noiseUnit0 * (pc.size / Math.max(pc.size0, 0.05));
      const nox = pc.p.x - pc.noiseOffset.x * (nScale / Math.max(pc.noiseUnit0, 0.05));
      const noy = pc.p.y - pc.noiseOffset.y * (nScale / Math.max(pc.noiseUnit0, 0.05));
      const noz = pc.p.z - pc.noiseOffset.z * (nScale / Math.max(pc.noiseUnit0, 0.05));
      objN[o].set(nox, noy, noz, Math.max(nScale, pc.size));
      o++;
    }
    u.uObjCount.value = o;
  }

  shadowCasters(out) {
    for (const pc of this.pieces) {
      if (pc.alpha < 0.01) continue;
      const gy = terrainHeight(pc.p.x, pc.p.z);
      const hgt = pc.p.y - gy;
      const near = 1 - smooth(2, 22, hgt);
      if (near <= 0.01) continue;
      const wispFade = pc.state === 'dissolve' ? (1 - pc.looseness * 0.75) : 1;
      const strength = near * (0.22 + 0.6 * pc.f) * pc.alpha * wispFade;
      if (strength <= 0.01) continue;
      out.push({ x: pc.p.x, z: pc.p.z, w: pc.size * (1 - pc.shape) * 1.45 + 0.62 * pc.scale * pc.shape, len: 3.4 * pc.scale, a: strength, heading: pc.heading });
    }
  }
}
