import { smooth, fbm2 } from '../utils/random.js';

// The land is one analytic height function, sampled on the CPU for placement
// and baked into a texture for the GPU. The camera stands at the origin on a
// grassy foreground bank looking down -z across a broad, sunlit sloping
// focus meadow (rising gently into the mid-left), a shadowed valley, two
// crossing hill ridges and a hazy far range.

function hill(x, z, cx, cz, rx, rz, rot, h) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const dx = x - cx, dz = z - cz;
  const u = (dx * c - dz * s) / rx, v = (dx * s + dz * c) / rz;
  return h * Math.exp(-(u * u + v * v));
}

export function bankEdge(x) { return -5.8 - 0.1 * x; }

export function terrainHeight(x, z) {
  let h = 0;

  // The foreground bank we stand on, dropping to the meadow along a diagonal lip.
  const edge = bankEdge(x);
  const bank = smooth(edge - 8, edge + 2, z);
  h += bank * (1.85 + 0.05 * x);

  // Broad, inviting focus meadow: rises smoothly deeper into the frame and
  // sweeps higher on the left, sloping gently down toward the right before
  // dropping into the shadowed valley behind z ≈ -62.
  const meadowBack = smooth(-12, -56, z) * (1 - smooth(-58, -92, z));
  const leftSlope = smooth(24, -34, x); // 0 on right, 1 on left
  h += meadowBack * (1.2 + 3.4 * leftSlope);
  // Broad crest shoulder curving higher on the left
  h += hill(x, z, -30, -54, 34, 24, 0.25, 2.5);
  h += hill(x, z, 6, -50, 32, 20, -0.15, 0.9);

  // Gentle organic meadow undulations.
  h += 0.45 * Math.sin(x * 0.065 + 0.5) * Math.cos(z * 0.055 - 0.3);
  h += 0.25 * Math.sin(x * 0.14 - z * 0.09 + 1.2);

  // Drop into the shadowed valley behind the focus meadow.
  h -= 9.0 * smooth(-58, -96, z);

  // Mid ridges, crossing from both sides above the focus hillside.
  h += hill(x, z, -110, -148, 86, 44, 0.36, 28);
  h += hill(x, z, 112, -168, 98, 52, -0.4, 28);
  h += hill(x, z, -14, -238, 155, 58, 0.06, 29);
  h += hill(x, z, 200, -300, 128, 70, -0.2, 38);
  h += hill(x, z, -220, -290, 122, 64, 0.3, 36);

  // Far range.
  const far = smooth(-330, -580, z);
  h += far * (68 + 20 * Math.sin(x * 0.007 + 1.1) + 10 * Math.sin(x * 0.019 + 0.3) + 5 * Math.sin(x * 0.043 + 2.0));

  // Small relief, stronger on the hills, with ridged gullies on the slopes.
  const hills = smooth(-75, -200, z);
  h += (fbm2(x * 0.045, z * 0.045, 3) - 0.5) * (0.75 + 3.0 * hills);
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
