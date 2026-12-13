in vec2 aBlade;
in vec3 iRoot;
in vec4 iShape;   // height, width, facing angle, lean
in vec4 iMotion;  // outward angle, seed, shade, tall stem
out vec3 vN;
out vec3 vW;
out float vT;
out float vShade;
out float vGust;
out vec2 vLight;

void main() {
  float side = aBlade.x;
  float t = aBlade.y;
  vec3 root = iRoot;
  float H = iShape.x;
  float W = iShape.y;
  vec2 bladeSide = vec2(cos(iShape.z), sin(iShape.z));
  float lean = iShape.w;
  vec2 radial = vec2(cos(iMotion.x), sin(iMotion.x));
  float seed = iMotion.y;

  float g = gustAt(root.xz, uTime);
  float peak = g * g;
  float breath = sin(uTime * (0.8 + seed * 0.5) + seed * 23.0) * 0.5 + 0.5;
  float wind = 0.1 + g * 0.8 + breath * 0.07;

  float arch = pow(t, 1.4);
  float curve = t * t;
  float tipw = pow(t, 2.2);
  float taper = pow(max(1.0 - t, 0.0), 0.72);
  vec2 crossW = vec2(-uWindDir.y, uWindDir.x);

  float flutter = sin(seed * 41.0 + uTime * (4.6 + seed * 2.4) + t * 3.0)
                + 0.5 * sin(seed * 17.0 - uTime * (7.1 + seed) + t * 5.0);
  vec2 bendDir = normalize(radial * (lean * 1.3 + 0.05) + uWindDir * (0.06 + wind * 0.95) + 1e-4);
  float reachLean = lean * 0.62;
  float reachWind = wind * (0.22 + 0.32 * peak);
  float reach = H * (reachLean * arch + reachWind * curve);

  vec3 p = root;
  p.xz += bendDir * reach;
  p.xz += crossW * flutter * H * (0.015 + g * 0.045) * tipw;
  float lift = max(0.06, 1.0 - lean * 0.55 * arch - wind * 0.24 * tipw - peak * 0.4 * tipw);
  p.y += H * t * lift;
  p.xz += bladeSide * side * W * taper;

  // Tangent from the analytic derivative of the bend.
  float dReach = H * (reachLean * 1.4 * pow(max(t, 1e-3), 0.4) + reachWind * 2.0 * t);
  vec3 tangent = normalize(vec3(bendDir.x * dReach, H * lift, bendDir.y * dReach));
  vec3 sideV = vec3(bladeSide.x, 0.0, bladeSide.y);
  vec3 n = normalize(cross(sideV, tangent));
  // Round the blade across its width so it doesn't light like a flat card.
  vN = normalize(n + sideV * side * 0.4);

  vW = p;
  vT = t;
  vShade = iMotion.z;
  vGust = g;
  vLight = groundLight(root.xz);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
