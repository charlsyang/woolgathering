import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { valueNoise3 } from '../utils/random.js';
import { bodyField, smin, BODY_CENTER, LEG_LENGTH } from './sheepShape.js';

// Every sheep part carries: position, normal, aColor (albedo), aWool (1 =
// fleece, 0 = skin) and aShell (0 = solid surface, >0 = fur shell layer).

function woolDisp(x, y, z) {
  const n1 = valueNoise3(x * 11 + 3.1, y * 11, z * 11);
  const n2 = valueNoise3(x * 26, y * 26 + 7.7, z * 26);
  return 0.02 * (n1 - 0.5) + 0.009 * (n2 - 0.5) + 0.006;
}

// Project a sphere onto an implicit surface, ray by ray from a centre point.
// Works for star-shaped bodies, gives clean topology with no seams.
function projectSphere(detail, centre, field, rMax = 1.2) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position;
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    let lo = 0.0, hi = rMax;
    for (let k = 0; k < 24; k++) {
      const m = (lo + hi) * 0.5;
      if (field(centre[0] + d.x * m, centre[1] + d.y * m, centre[2] + d.z * m) < 0) lo = m; else hi = m;
    }
    const r = (lo + hi) * 0.5;
    p.setXYZ(i, centre[0] + d.x * r, centre[1] + d.y * r, centre[2] + d.z * r);
  }
  g.computeVertexNormals();
  return g;
}

function setAttrs(g, colorFn, wool, shell) {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3), w = new Float32Array(n), s = new Float32Array(n);
  const c = new THREE.Color();
  const p = g.attributes.position;
  for (let i = 0; i < n; i++) {
    colorFn(p.getX(i), p.getY(i), p.getZ(i), c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    w[i] = wool; s[i] = shell;
  }
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aWool', new THREE.BufferAttribute(w, 1));
  g.setAttribute('aShell', new THREE.BufferAttribute(s, 1));
  return g;
}

function merge(list) {
  let vc = 0, ic = 0;
  for (const g of list) { vc += g.attributes.position.count; ic += g.index.count; }
  const names = ['position', 'normal', 'aColor', 'aWool', 'aShell'];
  const sizes = [3, 3, 3, 1, 1];
  const arrays = sizes.map((s) => new Float32Array(vc * s));
  const idx = new Uint32Array(ic);
  let vo = 0, io = 0;
  for (const g of list) {
    names.forEach((nm, k) => arrays[k].set(g.attributes[nm].array, vo * sizes[k]));
    for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.array[i] + vo;
    vo += g.attributes.position.count; io += g.index.count;
  }
  const out = new THREE.BufferGeometry();
  names.forEach((nm, k) => out.setAttribute(nm, new THREE.BufferAttribute(arrays[k], sizes[k])));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

const WOOL = new THREE.Color(0.8, 0.74, 0.64);

function woolColor(x, y, z, c) {
  const n = valueNoise3(x * 4 + 11, y * 4, z * 4);
  const belly = THREE.MathUtils.smoothstep(y, 0.25, 0.55);
  c.copy(WOOL).multiplyScalar((0.88 + 0.16 * n) * (0.78 + 0.22 * belly));
  c.g *= 0.985; c.b *= 0.95 + 0.05 * belly;
}

export function buildBody(shells) {
  const field = (x, y, z) => bodyField(x, y, z) - woolDisp(x, y, z);
  const base = setAttrs(projectSphere(22, BODY_CENTER, field), woolColor, 1, 0);
  const parts = [base];
  if (shells > 0) {
    const lo = projectSphere(12, BODY_CENTER, field);
    for (let i = 1; i <= shells; i++) {
      const g = lo.clone();
      parts.push(setAttrs(g, woolColor, 1, i / shells));
    }
  }
  return merge(parts);
}

function ellipsoid(px, py, pz, rx, ry, rz) {
  const k0 = Math.hypot(px / rx, py / ry, pz / rz);
  const k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz));
  return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
}

// Head space: origin at the neck pivot (hidden in the fleece), +z forward.
const SKULL = [0, 0.05, 0.17];
const HEAD_TILT = 0.42;

function headField(x, y, z) {
  // into skull space, pitched so the muzzle angles down
  let px = x - SKULL[0], py = y - SKULL[1], pz = z - SKULL[2];
  const c = Math.cos(HEAD_TILT), s = Math.sin(HEAD_TILT);
  const ry = py * c + pz * s, rz = -py * s + pz * c;
  py = ry; pz = rz;
  const skull = ellipsoid(px, py, pz, 0.088, 0.1, 0.11);
  const muzzle = ellipsoid(px, py + 0.035, pz - 0.1, 0.058, 0.064, 0.082);
  return smin(skull, muzzle, 0.05);
}

function toSkull(v) {
  // inverse of the tilt above, for placing features
  const c = Math.cos(HEAD_TILT), s = Math.sin(HEAD_TILT);
  const y = v[1] * c - v[2] * s, z = v[1] * s + v[2] * c;
  return [v[0] + SKULL[0], y + SKULL[1], z + SKULL[2]];
}

export function buildHead(dark, shells) {
  const face = dark ? new THREE.Color(0.035, 0.028, 0.026) : new THREE.Color(0.6, 0.52, 0.44);
  const nose = dark ? new THREE.Color(0.06, 0.045, 0.045) : new THREE.Color(0.55, 0.33, 0.3);
  const parts = [];
  const tipPos = toSkull([0, -0.035, 0.17]);
  const head = setAttrs(projectSphere(12, toSkull([0, -0.01, 0.04]), headField, 0.4), (x, y, z, c) => {
    const d = Math.hypot(x - tipPos[0], y - tipPos[1], z - tipPos[2]);
    c.copy(face).lerp(nose, 1 - THREE.MathUtils.smoothstep(d, 0.03, 0.08));
  }, 0, 0);
  parts.push(head);

  for (const side of [1, -1]) {
    const ear = new THREE.SphereGeometry(1, 12, 8);
    ear.scale(0.07, 0.016, 0.032);
    ear.rotateZ(-side * 0.35);
    ear.rotateY(side * 0.35);
    const ep = toSkull([side * 0.1, 0.045, -0.03]);
    ear.translate(ep[0], ep[1], ep[2]);
    parts.push(setAttrs(ear, (x, y, z, c) => c.copy(face).multiplyScalar(dark ? 1.3 : 0.95), 0, 0));

    const eye = new THREE.SphereGeometry(0.014, 10, 8);
    const yp = toSkull([side * 0.066, 0.03, 0.055]);
    eye.translate(yp[0], yp[1], yp[2]);
    parts.push(setAttrs(eye, (x, y, z, c) => c.setRGB(0.006, 0.005, 0.005), 0, 0));
  }

  // A tuft of fleece on the crown, and fleece around the neck so the head
  // always grows out of the body without a seam.
  const cap = toSkull([0, 0.085, -0.05]);
  const neckField = (x, y, z) => {
    const a = Math.hypot(x - cap[0], y - cap[1], z - cap[2]) - 0.072;
    const b = Math.hypot(x, y + 0.005, z - 0.02) - 0.138;
    return smin(a, b, 0.095) - woolDisp(x + 2, y, z) * 0.95;
  };
  const neckCentre = [0, 0.04, 0.04];
  parts.push(setAttrs(projectSphere(10, neckCentre, neckField, 0.5), woolColor, 1, 0));
  if (shells > 0) {
    const lo = projectSphere(6, neckCentre, neckField, 0.5);
    for (let i = 1; i <= Math.min(shells, 4); i++) parts.push(setAttrs(lo.clone(), woolColor, 1, i / Math.min(shells, 4)));
  }
  return merge(parts);
}

// Sweeps elliptical anatomical cross-sections along a limb axis with subtle
// posterior tendon narrowing so the bone/tendon silhouette reads cleanly.
function buildSweptLimb(sections, radialSegs = 16) {
  const rings = sections.length;
  const pos = [];
  const idx = [];
  for (let r = 0; r < rings; r++) {
    const [cy, cz, rx, rz, rearPinch = 0] = sections[r];
    for (let c = 0; c < radialSegs; c++) {
      const a = (c / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a); // ca -> x, sa -> +z (front)
      // Gently narrow the back half (sa < 0) to suggest the flexor / Achilles tendon
      const pinch = sa < 0 ? 1 - rearPinch * (-sa) : 1;
      pos.push(ca * rx * pinch, cy, cz + sa * rz);
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let c = 0; c < radialSegs; c++) {
      const cn = (c + 1) % radialSegs;
      const a = r * radialSegs + c;
      const b = r * radialSegs + cn;
      const d = (r + 1) * radialSegs + c;
      const e = (r + 1) * radialSegs + cn;
      idx.push(a, b, d, b, e, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// One symmetrical cloven hoof: two pointed keratin claws (digits III & IV)
// separated by an interdigital cleft, plus two small caudal dewclaws.
function buildClovenHoof(topY, soleY, centerZ, dewY, dewZ, hoofColor, skinColor) {
  const parts = [];
  const h = topY - soleY;
  for (const side of [-1, 1]) {
    // Each claw is a swept wedge: flat inner cleft wall, convex outer wall,
    // tapering forward to a neat rounded toe tip on the sole.
    const claw = new THREE.SphereGeometry(1, 10, 8);
    const p = claw.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // Flatten the bottom sole
      if (y < -0.35) y = -0.35 + (y + 0.35) * 0.15;
      // Flatten the inner interdigital wall facing x = 0
      const inner = x * side < 0;
      if (inner) x *= 0.42;
      // Taper slightly forward toward the toe (+z) and narrow near top
      const down = (1 - y) * 0.5; // 0 top .. 1 sole
      const sx = 0.0115 * (0.85 + 0.25 * down) * (1 - 0.32 * Math.max(0, z));
      const sy = h * 0.72;
      const sz = 0.023 * (0.78 + 0.38 * down);
      const fwdShift = down * 0.012;
      p.setXYZ(
        i,
        side * 0.0112 + x * sx,
        soleY + h * 0.46 + y * sy,
        centerZ + 0.011 + fwdShift + z * sz,
      );
    }
    claw.computeVertexNormals();
    parts.push(setAttrs(claw, (x, y, z, c) => {
      const wear = THREE.MathUtils.smoothstep(y, soleY, topY);
      c.copy(hoofColor).multiplyScalar(0.85 + 0.35 * wear);
    }, 0, 0));

    // Vestigial posterior dewclaw (digits II & V) tucked behind the fetlock
    const dew = new THREE.ConeGeometry(0.0052, 0.014, 6);
    dew.rotateX(Math.PI + 0.45);
    dew.translate(side * 0.0125, dewY, dewZ);
    parts.push(setAttrs(dew, (x, y, z, c) => c.copy(hoofColor).lerp(skinColor, 0.25), 0, 0));
  }
  return parts;
}

// Anatomically sculpted, 2-segment articulated ovine forelimb:
// upper forearm -> carpus ("knee") hinge -> slender cannon -> fetlock ->
// angled pastern -> cloven two-toed hoof + dewclaws.
export function buildFrontLeg(dark) {
  const skin = dark ? new THREE.Color(0.055, 0.044, 0.04) : new THREE.Color(0.42, 0.36, 0.30);
  const jointTint = dark ? new THREE.Color(0.075, 0.06, 0.055) : new THREE.Color(0.36, 0.31, 0.26);
  const hoof = dark ? new THREE.Color(0.022, 0.018, 0.016) : new THREE.Color(0.09, 0.075, 0.062);

  const jointY = -0.105;
  const jointZ = -0.012;
  const lowerLen = LEG_LENGTH + jointY; // 0.175

  const upperGeo = buildSweptLimb([
    [0.042, 0.010, 0.001, 0.001, 0.0],
    [0.036, 0.010, 0.040, 0.048, 0.05],
    [0.000, 0.002, 0.035, 0.043, 0.08],
    [-0.044, -0.006, 0.028, 0.034, 0.12],
    [-0.082, -0.011, 0.023, 0.028, 0.14],
    [jointY, jointZ + 0.003, 0.026, 0.031, 0.08], // prominent carpus ("knee")
    [jointY - 0.014, jointZ, 0.020, 0.024, 0.10],
    [jointY - 0.018, jointZ, 0.001, 0.001, 0.0],
  ], 14);
  const upper = merge([setAttrs(upperGeo, (x, y, z, c) => {
    const t = THREE.MathUtils.smoothstep(-y, 0.06, -jointY);
    c.copy(skin).lerp(jointTint, t * 0.5);
  }, 0, 0)]);

  const lowerShaft = buildSweptLimb([
    [0.016, 0.002, 0.001, 0.001, 0.0],
    [0.010, 0.002, 0.023, 0.027, 0.08],       // knee socket overlap
    [-0.016, -0.002, 0.018, 0.024, 0.18],     // proximal cannon (metacarpus)
    [-0.056, -0.004, 0.017, 0.023, 0.22],     // slender cannon + flexor tendon
    [-0.092, -0.005, 0.019, 0.025, 0.16],     // distal cannon flare
    [-0.114, -0.010, 0.023, 0.029, 0.06],     // fetlock joint (caudal sesamoids)
    [-0.132, 0.003, 0.018, 0.022, 0.10],      // pastern angled forward ~48°
    [-0.148, 0.015, 0.020, 0.024, 0.05],      // coronary band
    [-0.156, 0.018, 0.001, 0.001, 0.0],
  ], 14);
  const lowerParts = [
    setAttrs(lowerShaft, (x, y, z, c) => {
      const k = THREE.MathUtils.smoothstep(-y, 0.10, 0.15);
      c.copy(skin).lerp(jointTint, k * 0.45);
    }, 0, 0),
    ...buildClovenHoof(-0.144, -lowerLen, 0.016, -0.118, -0.028, hoof, skin),
  ];
  const lower = merge(lowerParts);
  return { upper, lower, jointY, jointZ };
}

// Anatomically sculpted, 2-segment articulated ovine hindlimb:
// muscular gaskin angled back -> prominent point of hock (tarsus/calcaneus) ->
// slender metatarsal cannon angling gently forward -> fetlock -> pastern -> cloven hoof.
export function buildHindLeg(dark) {
  const skin = dark ? new THREE.Color(0.055, 0.044, 0.04) : new THREE.Color(0.42, 0.36, 0.30);
  const jointTint = dark ? new THREE.Color(0.075, 0.06, 0.055) : new THREE.Color(0.36, 0.31, 0.26);
  const hoof = dark ? new THREE.Color(0.022, 0.018, 0.016) : new THREE.Color(0.09, 0.075, 0.062);

  const jointY = -0.096;
  const jointZ = -0.044;
  const lowerLen = LEG_LENGTH + jointY; // 0.184

  const upperGeo = buildSweptLimb([
    [0.050, 0.020, 0.001, 0.001, 0.0],
    [0.042, 0.018, 0.046, 0.064, 0.10],        // muscular upper gaskin / thigh
    [0.004, 0.005, 0.040, 0.054, 0.14],
    [-0.038, -0.015, 0.030, 0.042, 0.22],      // crus / tibia + Achilles tendon
    [-0.072, -0.034, 0.024, 0.034, 0.24],
    [jointY, jointZ - 0.005, 0.024, 0.038, 0.28], // sharp point of hock (calcaneus)
    [jointY - 0.014, jointZ + 0.002, 0.020, 0.026, 0.14],
    [jointY - 0.018, jointZ + 0.003, 0.001, 0.001, 0.0],
  ], 14);
  const upper = merge([setAttrs(upperGeo, (x, y, z, c) => {
    const t = THREE.MathUtils.smoothstep(-y, 0.05, -jointY);
    c.copy(skin).lerp(jointTint, t * 0.5);
  }, 0, 0)]);

  const lowerShaft = buildSweptLimb([
    [0.016, -0.002, 0.001, 0.001, 0.0],
    [0.010, -0.002, 0.022, 0.029, 0.16],       // hock joint overlap
    [-0.020, 0.004, 0.017, 0.024, 0.22],       // proximal metatarsus
    [-0.066, 0.013, 0.016, 0.022, 0.24],       // slender hind cannon
    [-0.104, 0.020, 0.018, 0.024, 0.18],       // distal cannon flare
    [-0.124, 0.018, 0.022, 0.028, 0.06],       // fetlock
    [-0.142, 0.031, 0.017, 0.021, 0.10],       // pastern angled forward ~48°
    [-0.157, 0.042, 0.019, 0.023, 0.05],       // coronary band
    [-0.165, 0.045, 0.001, 0.001, 0.0],
  ], 14);
  const lowerParts = [
    setAttrs(lowerShaft, (x, y, z, c) => {
      const k = THREE.MathUtils.smoothstep(-y, 0.10, 0.16);
      c.copy(skin).lerp(jointTint, k * 0.45);
    }, 0, 0),
    ...buildClovenHoof(-0.153, -lowerLen, 0.042, -0.128, 0.000, hoof, skin),
  ];
  const lower = merge(lowerParts);
  return { upper, lower, jointY, jointZ };
}
