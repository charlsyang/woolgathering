uniform float uWindScale;
uniform float uBladeScale;
uniform float uWildness;

in vec2 aBlade;
in vec3 iRoot;
in vec4 iShape;   // height, width, facing angle, lean
in vec4 iMotion;  // outward angle, seed, shadePacked, clumpPhase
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
  float H = iShape.x * uBladeScale;
  float W = iShape.y;
  vec2 bladeSide = vec2(cos(iShape.z), sin(iShape.z));
  float lean = clamp(iShape.w * mix(0.65, 1.25, uWildness * 0.5 + 0.25), 0.1, 1.05);
  vec2 radial = vec2(cos(iMotion.x), sin(iMotion.x));
  float seed = iMotion.y;
  float clumpPhase = iMotion.w;

  // Layered gust fronts + clump lag & breathing (after Marvin's OrnamentalGrass)
  float clumpLag = sin(clumpPhase * 1.37) * 0.55;
  float g = gustAt(root.xz + uWindDir * clumpLag, uTime);
  float peak = pow(g, 2.1);
  float breath = sin(uTime * (0.86 + sin(clumpPhase) * 0.14) + clumpPhase) * 0.5 + 0.5;
  float wind = clamp((0.10 + g * 0.64 + breath * 0.10) * uWindScale, 0.03, 2.2);

  float arch = pow(t, 1.38);
  float curve = t * t;
  float tipw = pow(t, 2.15);
  float taper = pow(max(1.0 - t, 0.0), 0.68);
  vec2 crossW = vec2(-uWindDir.y, uWindDir.x);

  // Per-blade chaotic twist & curl so neighboring blades break apart organically
  float curlAngle = (sin(seed * 27.3) * 0.34 * arch + sin(seed * 13.7) * 0.12 * tipw) * uWildness;
  float cc = cos(curlAngle), cs = sin(curlAngle);
  vec2 bendBase = normalize(radial * (1.28 * lean + 0.08 - wind * 0.22) + uWindDir * (0.06 + wind * 0.72) + 1e-4);
  vec2 bendDir = vec2(bendBase.x * cc - bendBase.y * cs, bendBase.x * cs + bendBase.y * cc);

  float flutter = sin(seed * 41.0 + uTime * (4.8 + seed * 2.4) + t * 3.1)
                + 0.48 * sin(seed * 17.0 - uTime * (7.1 + seed) + t * 5.0);
  float reachLean = lean * (0.58 + 0.14 * uWildness);
  float reachWind = wind * (0.18 + 0.26 * peak);
  float reach = H * (0.04 * t + reachLean * arch + reachWind * curve);

  vec3 p = root;
  p.xz += bendDir * reach;
  p.xz += crossW * flutter * H * (0.014 + g * 0.042) * uWindScale * tipw;
  float lift = max(0.05, 1.0 - lean * 0.56 * arch - wind * 0.20 * tipw - peak * 0.38 * tipw);
  p.y += H * t * lift;
  p.xz += bladeSide * side * W * taper;

  // Tangent from the analytic derivative of the bend.
  float dReach = H * (0.04 + reachLean * 1.38 * pow(max(t, 1e-3), 0.38) + reachWind * 2.0 * t);
  vec3 tangent = normalize(vec3(bendDir.x * dReach, H * lift, bendDir.y * dReach));
  vec3 sideV = vec3(bladeSide.x, 0.0, bladeSide.y);
  vec3 n = normalize(cross(sideV, tangent));
  vN = normalize(n + sideV * side * 0.38);

  vW = p;
  vT = t;
  vShade = iMotion.z;
  vGust = g * 0.78 + wind * 0.15;
  vLight = groundLight(root.xz);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
