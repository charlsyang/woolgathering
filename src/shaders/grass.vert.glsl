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
  float t = clamp(aBlade.y, 0.0, 1.0);
  vec3 root = iRoot;
  float H = iShape.x * uBladeScale;

  // Blades are scattered over a wider arc than the camera sees. Reject a blade
  // whose root, padded by the farthest a gust can carry its tip, is outside the
  // frustum before doing any of the bend math.
  {
    float pad = 3.0 * H + 0.5;
    vec4 c = projectionMatrix * viewMatrix * vec4(root, 1.0);
    float px = pad * projectionMatrix[0][0], py = pad * projectionMatrix[1][1], cw = c.w + pad;
    if (c.x - px > cw || c.x + px < -cw || c.y - py > cw || c.y + py < -cw || c.w < -pad) {
      gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
      return;
    }
  }
  float W = iShape.y;
  vec2 bladeSide = vec2(cos(iShape.z), sin(iShape.z));
  float lean = clamp(iShape.w * mix(0.65, 1.25, uWildness * 0.5 + 0.25), 0.1, 1.05);
  vec2 radial = vec2(cos(iMotion.x), sin(iMotion.x));
  float seed = iMotion.y;
  float clumpPhase = iMotion.w;

  // Layered gust fronts + clump lag & breathing
  float clumpLag = sin(clumpPhase * 1.37) * 0.55;
  float g = gustAt(root.xz + uWindDir * clumpLag, uTime);
  float peak = pow(max(g, 1e-4), 2.1);
  float breath = sin(uTime * (0.86 + sin(clumpPhase) * 0.14) + clumpPhase) * 0.5 + 0.5;
  float wind = clamp((0.10 + g * 0.64 + breath * 0.10) * uWindScale, 0.03, 2.2);

  float ts = max(t, 1e-4);
  float arch = pow(ts, 1.38);
  float curve = t * t;
  float tipw = pow(ts, 2.15);
  float taper = pow(max(1.0 - t, 1e-4), 0.68);
  vec2 crossW = vec2(-uWindDir.y, uWindDir.x);

  // Per-blade organic sideways curl so neighboring blades break apart naturally
  float curlAngle = (sin(seed * 27.3) * 0.34 * arch + sin(seed * 13.7) * 0.12 * tipw) * uWildness;
  float cc = cos(curlAngle), cs = sin(curlAngle);
  vec2 rawBend = radial * (1.28 * lean + 0.08 - wind * 0.22) + uWindDir * (0.06 + wind * 0.72);
  vec2 bendBase = length(rawBend) > 1e-4 ? normalize(rawBend) : uWindDir;
  vec2 bendDir = vec2(bendBase.x * cc - bendBase.y * cs, bendBase.x * cs + bendBase.y * cc);

  float flutter = sin(seed * 41.0 + uTime * (4.8 + seed * 2.4) + t * 3.1)
                + 0.48 * sin(seed * 17.0 - uTime * (7.1 + seed) + t * 5.0);
  float reachLean = lean * (0.58 + 0.14 * uWildness);
  float reachWind = wind * (0.18 + 0.26 * peak);
  float reach = H * (0.04 * t + reachLean * arch + reachWind * curve);

  vec3 p = root;
  p.xz += bendDir * reach;
  p.xz += crossW * flutter * H * (0.014 + g * 0.042) * uWindScale * tipw;
  float lift = max(0.08, 1.0 - lean * 0.56 * arch - wind * 0.20 * tipw - peak * 0.38 * tipw);
  p.y += H * t * lift;
  p.xz += bladeSide * side * W * taper;

  // Tangent from the analytic derivative of the bend (with safe cross-product fallback).
  float dReach = H * (0.04 + reachLean * 1.38 * pow(ts, 0.38) + reachWind * 2.0 * t);
  vec3 rawTan = vec3(bendDir.x * dReach, max(H * lift, 1e-3), bendDir.y * dReach);
  vec3 tangent = normalize(rawTan);
  vec3 sideV = vec3(bladeSide.x, 0.0, bladeSide.y);
  vec3 rawN = cross(sideV, tangent);
  vec3 n = dot(rawN, rawN) > 1e-6 ? normalize(rawN) : vec3(0.0, 1.0, 0.0);
  vec3 bentN = n + sideV * side * 0.38;
  vN = dot(bentN, bentN) > 1e-6 ? normalize(bentN) : vec3(0.0, 1.0, 0.0);

  vW = p;
  vT = t;
  vShade = iMotion.z;
  vGust = g * 0.78 + wind * 0.15;
  vLight = groundLight(root.xz);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
