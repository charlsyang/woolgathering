in float aPart;
in vec3 iRoot;
in vec4 iParams; // stem height, head radius, seed, pink tint
out vec2 vQ;
out float vPart;
out vec3 vW;
out vec3 vN;
out vec2 vLight;
out float vT;
out vec2 vSeed;

void main() {
  float H = iParams.x;
  float S = iParams.y;
  float seed = iParams.z;
  float g = gustAt(iRoot.xz, uTime);
  float wind = 0.1 + g * 0.85;
  vec2 own = vec2(sin(seed * 31.0), cos(seed * 31.0)) * 0.14;
  vec2 bend = uWindDir * (0.04 + wind * 0.32) + own;
  bend += vec2(-uWindDir.y, uWindDir.x) * sin(uTime * (3.0 + seed * 2.0) + seed * 40.0) * 0.04 * (0.3 + g);
  float bl = length(bend);

  float t = aPart < 0.5 ? position.y : 1.0;
  vec3 p = iRoot + vec3(bend.x, 0.0, bend.y) * H * t * t;
  p.y += H * t * (1.0 - 0.3 * bl * t);
  vec3 toCam = normalize(cameraPosition - p);
  float camDist = length(cameraPosition - iRoot);

  if (aPart < 0.5) {
    vec3 sideV = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
    p += sideV * position.x * 0.0022 * (1.0 + camDist * 0.04);
    vN = toCam;
    vQ = vec2(position.x, t);
  } else {
    // Heads tilt with the stem, toward the light and a little toward us.
    vec3 n = normalize(vec3(bend.x * 1.6, 1.0, bend.y * 1.6) + toCam * 0.5 + uSunDir * 0.25);
    vec3 a = normalize(cross(n, vec3(0.0, 0.0, 1.0)));
    vec3 b = cross(n, a);
    p += (a * position.x + b * position.y) * S;
    vN = n;
    vQ = position.xy;
  }
  vPart = aPart;
  vT = t;
  vW = p;
  vSeed = vec2(seed, iParams.w);
  vLight = groundLight(iRoot.xz);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
