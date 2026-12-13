import { smooth, fbm2 } from '../utils/random.js';

// The land is one analytic height function, sampled on the CPU for placement
// and baked into a texture for the GPU. The camera stands at the origin on a
// grassy foreground bank looking down -z across an undulating, hummocky
// sunlit hillside (rising irregularly toward the left), a shadowed valley,
// crossing mid-ridges and a hazy far range.

function hill(x, z, cx, cz, rx, rz, rot, h) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const dx = x - cx, dz = z - cz;
  const u = (dx * c - dz * s) / rx, v = (dx * s + dz * c) / rz;
  return h * Math.exp(-(u * u + v * v));
}

export function bankEdge(x) { return -5.8 - 0.1 * x + 0.55 * Math.sin(x * 0.28 + 0.8); }

export function terrainHeight(x, z) {
  let h = 0;

  // Uneven foreground bank dropping to the meadow along a natural wavy lip.
  const edge = bankEdge(x);
  const bank = smooth(edge - 8, edge + 2, z);
  h += bank * (1.85 + 0.05 * x + 0.22 * Math.sin(x * 0.35));

  // Broad, organically undulating focus hillside: rises higher on the left
  // with irregular knolls, dips, and tucked swales so the skyline breaks up
  // naturally instead of forming a straight ramp.
  const meadowBack = smooth(-12, -56, z) * (1 - smooth(-58, -92, z));
  const leftSlope = smooth(24, -34, x);
  h += meadowBack * (1.1 + 3.0 * leftSlope);

  // Irregular rolling knolls and shaded swales across the focus meadow & crest
  h += hill(x, z, -30, -52, 22, 16, 0.3, 3.2);     // left upper shoulder knoll
  h += hill(x, z, -12, -46, 13, 11, -0.2, 1.35);   // mid-left crest rise
  h += hill(x, z, -19, -30, 11, 9, 0.4, 0.95);     // foreground-left grassy mound
  h += hill(x, z, -4, -31, 10, 8, 0.1, -0.85);     // gentle central grassy hollow
  h += hill(x, z, 6, -49, 14, 11, -0.3, 1.65);     // right-of-center crest swell
  h += hill(x, z, 17, -36, 12, 9, 0.2, 0.85);      // mid-right sunlit knoll
  h += hill(x, z, 25, -50, 15, 11, -0.15, -0.75);  // right shoulder dip

  // Multi-scale organic meadow hummocks & grassy tussock relief in the focus area
  const meadowMask = smooth(-6, -15, z) * (1 - smooth(-56, -78, z));
  h += meadowMask * (fbm2(x * 0.075 + 4.2, z * 0.075 - 2.1, 3) - 0.48) * 2.1;
  h += meadowMask * (fbm2(x * 0.18 - 3.7, z * 0.18 + 6.4, 2) - 0.5) * 0.62;

  // Drop into the shadowed valley behind the focus meadow.
  h -= 9.2 * smooth(-58, -96, z);

  // Crossing mid-ridges above the focus hillside.
  h += hill(x, z, -110, -148, 86, 44, 0.36, 28);
  h += hill(x, z, 112, -168, 98, 52, -0.4, 28);
  h += hill(x, z, -14, -238, 155, 58, 0.06, 29);
  h += hill(x, z, 200, -300, 128, 70, -0.2, 38);
  h += hill(x, z, -220, -290, 122, 64, 0.3, 36);

  // Far range.
  const far = smooth(-330, -580, z);
  h += far * (68 + 20 * Math.sin(x * 0.007 + 1.1) + 10 * Math.sin(x * 0.019 + 0.3) + 5 * Math.sin(x * 0.043 + 2.0));

  // Small relief, stronger on the distant hills, with ridged gullies on the slopes.
  const hills = smooth(-75, -200, z);
  h += (fbm2(x * 0.045, z * 0.045, 3) - 0.5) * (0.55 + 3.0 * hills);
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
