import * as THREE from 'three';
import { rnd, rr, clamp, smooth } from '../utils/random.js';
import { terrainHeight, terrainNormal } from '../world/heightfield.js';
import { WIND_DIR, IS_COARSE } from '../config.js';
import { BODY_BLOBS, BODY_CENTER, SHEEP_SCALE } from '../sheep/sheepShape.js';

const V3 = THREE.Vector3;
export const MAX_OBJ = 18;
export const MAX_BLOBS = 176;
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
  constructor({ onHatch, onTear }) {
    this.clouds = [];
    this.pieces = [];
    this.grab = null;
    this.finger = new V3();
    this.hasFinger = false;
    this.onHatch = onHatch;
    this.onTear = onTear;
    this.neck = null;
    this.stub = null; // retracting parent-side bridge stub right after a snap

    // Diverse, non-dumpling cloudscape across near, mid, and far depths:
    // varied silhouettes (wind-sheared anvil, wide broken shelf, loose diffuse
    // fractocumulus, double-crested billow, airy tuft) with distinct densities
    // and soft organic undersides instead of flat-bottomed triangles.
    // 1) Near / foreground-sky clouds (closer, finer billow texture)
    this.makeCloud(-58, 37, -166, 0.88, { shape: 'sheared', looseness: 0.10, density: 1.12, noiseFreq: 0.42, flatBase: 0.35, stretchX: 0.78, drift: 1.12 });
    this.makeCloud(86, 36, -172, 0.62, { shape: 'tuft', looseness: 0.42, density: 0.64, noiseFreq: 0.46, flatBase: 0.0, stretchX: 0.82, drift: 1.15 });

    // 2) Mid-distance sculpted + loose diffuse clouds (strong shape & density diversity)
    this.makeCloud(26, 56, -248, 1.14, { shape: 'double', looseness: 0.14, density: 1.05, noiseFreq: 0.32, flatBase: 0.28, stretchX: 0.84, drift: 0.90 });
    this.makeCloud(-14, 44, -214, 0.95, { shape: 'wisp', looseness: 0.62, density: 0.44, noiseFreq: 0.36, flatBase: 0.0, stretchX: 0.56, drift: 1.02 });
    this.makeCloud(-138, 55, -264, 1.18, { shape: 'shelf', looseness: 0.26, density: 0.84, noiseFreq: 0.29, flatBase: 0.22, stretchX: 0.62, drift: 0.86 });
    this.makeCloud(158, 46, -236, 0.92, { shape: 'wisp', looseness: 0.54, density: 0.52, noiseFreq: 0.34, flatBase: 0.0, stretchX: 0.65, drift: 0.96 });

    // 3) Barely-there ethereal misty veils softly drifting between clouds
    this.makeCloud(-36, 49, -228, 1.12, { shape: 'veil', looseness: 0.94, density: 0.095, noiseFreq: 0.24, flatBase: 0.0, stretchX: 0.32, drift: 1.04, pickable: false });
    this.makeCloud(72, 53, -246, 1.24, { shape: 'veil', looseness: 0.96, density: 0.085, noiseFreq: 0.22, flatBase: 0.0, stretchX: 0.30, drift: 0.92, pickable: false });

    // 4) Far / high distant cloud decks (broad wind-swept bands & soft haze)
    this.makeCloud(-30, 126, -515, 2.05, { shape: 'shelf', looseness: 0.38, density: 0.64, noiseFreq: 0.20, flatBase: 0.18, stretchX: 0.54, drift: 0.55 });
    this.makeCloud(152, 110, -560, 2.25, { shape: 'sheared', looseness: 0.48, density: 0.54, noiseFreq: 0.18, flatBase: 0.12, stretchX: 0.58, drift: 0.50 });
    this.makeCloud(-195, 118, -540, 2.1, { shape: 'veil', looseness: 0.95, density: 0.09, noiseFreq: 0.17, flatBase: 0.0, stretchX: 0.34, drift: 0.48, pickable: false });
  }

  // Regenerate cloud shapes, densities & looseness with a fresh random arrangement
  shuffle() {
    if (this.grab) this.endGrab();
    this.clouds.length = 0;
    this.neck = null;
    this.stub = null;
    const shapes = ['sheared', 'double', 'shelf', 'wisp', 'tuft'];
    const pick = () => shapes[Math.floor(Math.random() * shapes.length)];
    const r = (a, b) => a + (b - a) * Math.random();
    this.makeCloud(r(-75, -38), r(33, 44), r(-180, -152), r(0.76, 0.98), { shape: pick(), looseness: r(0.06, 0.32), density: r(0.82, 1.18), noiseFreq: r(0.38, 0.46), flatBase: r(0.0, 0.35), stretchX: r(0.62, 0.92), drift: 1.12 });
    this.makeCloud(r(62, 102), r(32, 46), r(-190, -158), r(0.55, 0.85), { shape: pick(), looseness: r(0.22, 0.58), density: r(0.48, 0.92), noiseFreq: r(0.40, 0.48), flatBase: r(0.0, 0.22), stretchX: r(0.58, 0.92), drift: 1.10 });
    this.makeCloud(r(8, 48), r(48, 62), r(-270, -230), r(0.95, 1.28), { shape: pick(), looseness: r(0.08, 0.42), density: r(0.68, 1.12), noiseFreq: r(0.28, 0.36), flatBase: r(0.0, 0.32), stretchX: r(0.55, 0.88), drift: 0.90 });
    this.makeCloud(r(-32, 14), r(38, 52), r(-230, -198), r(0.82, 1.10), { shape: 'wisp', looseness: r(0.48, 0.72), density: r(0.35, 0.58), noiseFreq: r(0.30, 0.40), flatBase: 0.0, stretchX: r(0.46, 0.68), drift: 1.02 });
    this.makeCloud(r(-155, -115), r(48, 64), r(-280, -245), r(1.0, 1.3), { shape: pick(), looseness: r(0.18, 0.48), density: r(0.62, 1.0), noiseFreq: r(0.26, 0.34), flatBase: r(0.0, 0.25), stretchX: r(0.52, 0.82), drift: 0.86 });
    this.makeCloud(r(135, 175), r(42, 56), r(-255, -220), r(0.75, 1.05), { shape: pick(), looseness: r(0.32, 0.64), density: r(0.42, 0.82), noiseFreq: r(0.30, 0.38), flatBase: 0.0, stretchX: r(0.54, 0.82), drift: 0.96 });
    this.makeCloud(r(-55, -10), r(45, 56), -228, 1.12, { shape: 'veil', looseness: 0.94, density: 0.095, noiseFreq: 0.24, flatBase: 0.0, stretchX: 0.32, drift: 1.04, pickable: false });
    this.makeCloud(r(50, 90), r(48, 60), -246, 1.24, { shape: 'veil', looseness: 0.96, density: 0.085, noiseFreq: 0.22, flatBase: 0.0, stretchX: 0.30, drift: 0.92, pickable: false });
    this.makeCloud(r(-50, 10), r(115, 138), -515, r(1.85, 2.25), { shape: 'shelf', looseness: r(0.30, 0.52), density: r(0.52, 0.76), noiseFreq: 0.20, flatBase: r(0.0, 0.2), stretchX: r(0.48, 0.68), drift: 0.55 });
    this.makeCloud(r(125, 180), r(102, 124), -560, r(2.0, 2.4), { shape: 'sheared', looseness: r(0.36, 0.60), density: r(0.44, 0.68), noiseFreq: 0.18, flatBase: r(0.0, 0.15), stretchX: r(0.50, 0.72), drift: 0.50 });
    this.makeCloud(-195, 118, -540, 2.1, { shape: 'veil', looseness: 0.95, density: 0.09, noiseFreq: 0.17, flatBase: 0.0, stretchX: 0.34, drift: 0.48, pickable: false });
  }

  makeCloud(x, y, z, scale, opts = {}) {
    const {
      shape = 'double',
      looseness = 0.15,
      density = 1.0,
      noiseFreq = 0.32,
      flatBase = 0.25,
      stretchX = 0.8,
      drift = 0.9,
      pickable = true,
    } = opts;
    const unit = 6.6 * scale;
    const cl = {
      c: new V3(x, y, z), off: new V3(), offV: new V3(), q: 0, qv: 0,
      unit, nodes: [], alpha: 1, seed: rnd() * 10, baseY: y - unit * 0.68,
      looseness, density, noiseFreq, flatBase, stretchX, drift, pickable,
      wrapHalf: z < -380 ? 440 : 250,
    };
    const add = (nx, ny, nz, r) => cl.nodes.push({
      rest: new V3(nx, ny, nz).multiplyScalar(unit), r: r * unit,
      p: new V3(), v: new V3(), tw: new V3(),
      g: 1, gv: 0, alive: true, grabbed: false, regrow: 0, ph: rnd() * 6.283, nb: [], tear: 0,
    });

    if (shape === 'sheared') {
      // Wind-swept asymmetric cumulus: leaning head on one side, ragged trailing tail on the other,
      // uneven undulating belly (breaks the symmetric triangle/dumpling silhouette!)
      add(-3.6, rr(0.35, 0.65), rr(-0.3, 0.3), rr(0.75, 0.95));
      add(-2.1, rr(-0.25, 0.15), rr(-0.35, 0.35), rr(1.18, 1.38));
      add(-0.6, rr(-0.45, -0.05), rr(-0.35, 0.35), rr(1.26, 1.44));
      add(0.95, rr(-0.15, 0.25), rr(-0.35, 0.35), rr(1.08, 1.26));
      add(2.45, rr(0.25, 0.55), rr(-0.3, 0.3), rr(0.82, 1.0));
      add(3.85, rr(0.55, 0.85), rr(-0.25, 0.25), rr(0.58, 0.74));
      // Tall swept turret offset strongly to the left + leaning top
      add(-1.95, rr(0.95, 1.25), rr(-0.25, 0.25), rr(1.15, 1.32));
      add(-2.55, rr(1.75, 2.05), rr(-0.2, 0.2), rr(0.86, 1.04));
      add(-0.65, rr(1.15, 1.42), rr(-0.25, 0.25), rr(0.92, 1.10));
      // Soft hanging belly puff & front/back volume
      add(-1.2, rr(-0.72, -0.45), 0.75, rr(0.76, 0.92));
      add(0.4, 0.45, -1.05, rr(0.88, 1.05));
    } else if (shape === 'double') {
      // Double-crested saddle cumulus: two distinct offset billow heads with a dipped waist
      // and soft irregular bottom lobes (no central pyramid peak!)
      add(-3.4, rr(-0.2, 0.2), rr(-0.3, 0.3), rr(0.88, 1.06));
      add(-1.95, rr(-0.4, -0.05), rr(-0.3, 0.3), rr(1.22, 1.38));
      add(-0.35, rr(-0.25, 0.1), rr(-0.3, 0.3), rr(0.98, 1.14)); // thinner waist/saddle
      add(1.35, rr(-0.45, -0.1), rr(-0.3, 0.3), rr(1.28, 1.44));
      add(2.95, rr(-0.1, 0.25), rr(-0.3, 0.3), rr(0.96, 1.14));
      add(4.2, rr(0.25, 0.55), rr(-0.25, 0.25), rr(0.64, 0.82));
      // Left crest
      add(-2.15, rr(0.85, 1.15), rr(-0.25, 0.25), rr(1.05, 1.22));
      // Right taller crest
      add(1.65, rr(0.95, 1.25), rr(-0.25, 0.25), rr(1.16, 1.32));
      add(2.25, rr(1.65, 1.92), rr(-0.2, 0.2), rr(0.82, 0.98));
      // Hanging underside depth
      add(0.9, rr(-0.68, -0.4), 0.95, rr(0.82, 0.96));
      add(-1.5, 0.25, -1.05, rr(0.90, 1.06));
    } else if (shape === 'shelf') {
      // Long, low-slung undulating stratocumulus ribbon — broad, flat-ish, multi-humped
      add(-4.5, rr(0.1, 0.45), rr(-0.35, 0.35), rr(0.72, 0.90));
      add(-2.9, rr(-0.25, 0.15), rr(-0.35, 0.35), rr(1.02, 1.18));
      add(-1.2, rr(-0.35, 0.05), rr(-0.35, 0.35), rr(1.12, 1.28));
      add(0.55, rr(-0.2, 0.2), rr(-0.35, 0.35), rr(1.06, 1.22));
      add(2.25, rr(-0.3, 0.1), rr(-0.35, 0.35), rr(1.10, 1.26));
      add(3.9, rr(-0.05, 0.3), rr(-0.35, 0.35), rr(0.86, 1.02));
      add(5.2, rr(0.25, 0.55), rr(-0.3, 0.3), rr(0.62, 0.78));
      add(-1.7, rr(0.55, 0.80), rr(-0.25, 0.25), rr(0.84, 1.00));
      add(1.65, rr(0.62, 0.88), rr(-0.25, 0.25), rr(0.88, 1.04));
      add(0.1, 0.15, 0.95, rr(0.86, 1.0));
      add(-0.8, 0.1, -0.95, rr(0.82, 0.96));
    } else if (shape === 'wisp') {
      // Loosely-formed, broken, airy fractocumulus drifting in uneven ragged clusters
      add(-3.4, rr(-0.35, 0.45), rr(-0.5, 0.5), rr(0.88, 1.10));
      add(-1.5, rr(0.05, 0.65), rr(-0.5, 0.5), rr(1.06, 1.26));
      add(0.45, rr(-0.45, 0.25), rr(-0.5, 0.5), rr(0.95, 1.18));
      add(2.35, rr(0.15, 0.75), rr(-0.5, 0.5), rr(1.02, 1.22));
      add(3.95, rr(-0.15, 0.45), rr(-0.4, 0.4), rr(0.75, 0.96));
      add(-0.55, rr(0.75, 1.15), rr(-0.35, 0.35), rr(0.78, 0.98));
      add(1.45, rr(-0.65, -0.25), rr(-0.35, 0.35), rr(0.72, 0.92));
    } else if (shape === 'tuft') {
      // Irregular, airy floating cumulus tuft — lopsided, soft bottom, no flat shelf
      add(-1.85, rr(0.15, 0.45), rr(-0.3, 0.3), rr(0.78, 0.95));
      add(-0.35, rr(-0.28, 0.08), rr(-0.3, 0.3), rr(1.08, 1.24));
      add(1.15, rr(-0.08, 0.28), rr(-0.3, 0.3), rr(0.92, 1.10));
      add(2.35, rr(0.30, 0.60), rr(-0.25, 0.25), rr(0.66, 0.82));
      add(-0.85, rr(0.65, 0.92), rr(-0.25, 0.25), rr(0.82, 0.98));
      add(0.55, rr(0.55, 0.85), rr(-0.25, 0.25), rr(0.74, 0.90));
      add(0.1, -0.15, 0.85, rr(0.76, 0.92));
    } else {
      // Ethereal misty veil connecting clouds
      add(-4.4, rr(-0.35, 0.35), rr(-0.4, 0.4), rr(1.05, 1.25));
      add(-2.4, rr(-0.2, 0.4), rr(-0.4, 0.4), rr(1.3, 1.5));
      add(-0.3, rr(-0.15, 0.45), rr(-0.4, 0.4), rr(1.38, 1.58));
      add(1.85, rr(-0.25, 0.35), rr(-0.4, 0.4), rr(1.28, 1.48));
      add(3.9, rr(-0.3, 0.3), rr(-0.4, 0.4), rr(1.0, 1.22));
      add(-1.1, rr(0.45, 0.78), rr(-0.3, 0.3), rr(0.95, 1.15));
      add(1.3, rr(0.35, 0.68), rr(-0.3, 0.3), rr(0.92, 1.12));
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
    this.onTear?.();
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
      // Tear based on the actual stretched lobe distance so fast flicks still
      // visibly stretch the cotton bridge out before snapping free.
      if (nd.p.distanceTo(nd.tw) > nd.tear * 0.90) this.tearOff();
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
          pc.p.y = gy + bottom;
          pc.squashV -= Math.min(5.5, Math.abs(pc.v.y) * 0.45 + 2.2);
          pc.v.set(0, 0, 0);
          pc.state = 'landed';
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
      tB.copy(b.wool);
      if (tiltAmt > 0.001) tB.applyQuaternion(qTilt);
      b.pos.copy(tA).lerp(tB, s);
      b.pos.y *= 1 + sq * 0.9;
      b.pos.x *= 1 - sq * 0.45;
      b.pos.z *= 1 - sq * 0.45;
      b.pos.add(pc.p);
      // Thin the stretched tail & core radius slightly while elongated, rebound plump on squash
      const rMod = i === 1 ? (1 - 0.30 * tailWhip) : (1 - 0.16 * e);
      b.r = b.cr * pc.size * rMod * (1 - s) + b.wr * s;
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
      const start = b;
      let maxR = 0;
      for (const bl of pc.blobs) {
        if (b >= MAX_BLOBS) break;
        blobs[b++].set(bl.pos.x, bl.pos.y, bl.pos.z, bl.r);
        maxR = Math.max(maxR, bl.pos.distanceTo(pc.p) + bl.r);
      }
      const s = pc.shape;
      const k = pc.size * (0.58 + pc.looseness * 0.25) * (1 - s) + 0.16 * pc.scale * s;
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
      const gy = terrainHeight(pc.p.x, pc.p.z);
      const hgt = pc.p.y - gy;
      const near = 1 - smooth(2, 22, hgt);
      if (near <= 0.01) continue;
      const strength = near * (0.22 + 0.6 * pc.f) * pc.alpha;
      out.push({ x: pc.p.x, z: pc.p.z, w: pc.size * (1 - pc.shape) * 1.45 + 0.62 * pc.scale * pc.shape, len: 3.4 * pc.scale, a: strength, heading: pc.heading });
    }
  }
}
