// One sheep fleece, defined as smooth-unioned spheres (metres, sheep space,
// +z forward, feet at y = 0). The falling cloud piece morphs into exactly
// these spheres, and the sheep mesh is built from the same field, so the
// hand-off from vapour to fleece lines up.
export const BODY_BLOBS = [
  [0.0, 0.5, -0.28, 0.235],
  [0.0, 0.5, 0.0, 0.265],
  [0.0, 0.51, 0.26, 0.235],
  [0.0, 0.6, -0.1, 0.2],
  [0.0, 0.58, 0.18, 0.2],
];
export const BODY_K = 0.16;
export const BODY_CENTER = [0.0, 0.51, 0.0];

export const SHEEP_SCALE = 1.25;

// Where head and legs attach (sheep space).
export const HEAD_PIVOT = [0.0, 0.6, 0.39];
export const LEG_HIPS = [[0.12, 0.28, 0.25], [-0.12, 0.28, 0.25], [0.12, 0.28, -0.24], [-0.12, 0.28, -0.24]];
export const LEG_LENGTH = 0.28;

export function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

export function bodyField(x, y, z) {
  let d = 1e9;
  for (const [bx, by, bz, r] of BODY_BLOBS) {
    d = smin(d, Math.hypot(x - bx, y - by, z - bz) - r, BODY_K);
  }
  return d;
}
