import { smooth, fbm2 } from '../utils/random.js';

// The land is one analytic height function, sampled on the CPU for placement
// and baked into a texture for the GPU. The camera stands at the origin on a
// grassy bank looking down -z, across a meadow, a shadowed valley, two
// crossing hill ridges and a hazy far range.

function hill(x, z, cx, cz, rx, rz, rot, h) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const dx = x - cx, dz = z - cz;
  const u = (dx * c - dz * s) / rx, v = (dx * s + dz * c) / rz;
  return h * Math.exp(-(u * u + v * v));
}

export function bankEdge(x) { return -6.0 - 0.1 * x; }

export function terrainHeight(x, z) {
  let h = 0;

  // The bank we stand on, dropping to the meadow along a diagonal lip.
  const edge = bankEdge(x);
  const bank = smooth(edge - 9, edge + 2, z);
  h += bank * (2.2 + 0.05 * x);

  // Meadow swells.
  h += 0.5 * Math.sin(x * 0.07 + 0.5) * Math.cos(z * 0.06 - 0.3);
  h += 0.3 * Math.sin(x * 0.15 - z * 0.1 + 1.2);

  // A low crest at the back of the meadow, then a drop into the valley.
  h += 1.4 * Math.exp(-(((z + 42) / 15) ** 2)) * (0.75 + 0.25 * Math.sin(x * 0.03));
  h -= 8.0 * smooth(-50, -85, z);

  // Mid ridges, crossing from both sides.
  h += hill(x, z, -100, -138, 82, 40, 0.38, 22);
  h += hill(x, z, 110, -168, 96, 50, -0.42, 25);
  h += hill(x, z, -20, -235, 150, 55, 0.05, 25);
  h += hill(x, z, 200, -300, 125, 70, -0.2, 36);
  h += hill(x, z, -220, -290, 120, 62, 0.3, 32);

  // Far range.
  const far = smooth(-330, -580, z);
  h += far * (62 + 20 * Math.sin(x * 0.007 + 1.1) + 10 * Math.sin(x * 0.019 + 0.3) + 5 * Math.sin(x * 0.043 + 2.0));

  // Small relief, stronger on the hills, with ridged gullies on the slopes.
  const hills = smooth(-70, -200, z);
  h += (fbm2(x * 0.045, z * 0.045, 3) - 0.5) * (0.9 + 3.0 * hills);
  const rg = 1 - Math.abs(fbm2(x * 0.018 + 5, z * 0.03 - 3, 4) * 2 - 1);
  h += hills * rg * rg * 4.5;
  return h;
}

export function terrainNormal(x, z, out) {
  const e = 0.35;
  const nx = terrainHeight(x - e, z) - terrainHeight(x + e, z);
  const nz = terrainHeight(x, z - e) - terrainHeight(x, z + e);
  const ny = 2 * e;
  const l = Math.hypot(nx, ny, nz);
  out.x = nx / l; out.y = ny / l; out.z = nz / l;
  return out;
}

export const TERRAIN_BOUNDS = { minX: -650, minZ: -1100, sizeX: 1300, sizeZ: 1160 };
