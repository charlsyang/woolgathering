// Shared scene uniforms and helpers. Prepended to most world shaders.
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uGroundBounce;
uniform vec2 uWindDir;
uniform sampler2D uTerrainLight;   // r: sun visibility, g: ambient occlusion
uniform sampler2D uDynShadow;      // r: 1 = lit, darkened under sheep shadows
uniform vec4 uTerrainBounds;       // minX, minZ, sizeX, sizeZ
uniform vec4 uDynBounds;           // minX, minZ, sizeX, sizeZ
uniform float uMeadowBright;
uniform float uMeadowSat;
uniform float uMeadowWarmth;
uniform float uMeadowShadow;
uniform vec3 uMeadowColor;
uniform float uMeadowColorMix;
uniform float uMeadowColorGain;

#define PI 3.14159265

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.3); a *= 0.5; }
  return s;
}

vec2 terrainUV(vec2 xz) { return (xz - uTerrainBounds.xy) / uTerrainBounds.zw; }

// x: sun visibility (terrain + sheep shadows), y: ambient occlusion
vec2 groundLight(vec2 xz) {
  vec2 l = texture(uTerrainLight, terrainUV(xz)).rg;
  vec2 duv = (xz - uDynBounds.xy) / uDynBounds.zw;
  if (all(greaterThan(duv, vec2(0.0))) && all(lessThan(duv, vec2(1.0)))) {
    vec2 dyn = texture(uDynShadow, duv).rg;
    l.x *= dyn.r;
    l.y *= dyn.g;
  }
  return l;
}

// Gust strength 0..1. Sharp fronts travel downwind across the meadow,
// modulated across their width, with finer ripples riding on top.
float gustAt(vec2 p, float t) {
  vec2 w = uWindDir;
  vec2 s = vec2(-w.y, w.x);
  float along = dot(p, w);
  float across = dot(p, s);
  float warp = vnoise(vec2(across * 0.035, t * 0.04)) * 9.0;
  float ph = (along - t * 3.6 + warp) / 21.0;
  float f = fract(ph);
  float dist = min(f, 1.0 - f) * 21.0;
  float front = 1.0 - smoothstep(0.6, 5.5, dist);
  float region = 0.3 + 0.7 * smoothstep(0.2, 0.75, vnoise(vec2(across * 0.03 + 7.0, along * 0.012 - t * 0.07)));
  float ph2 = (dot(p, normalize(w + s * 0.45)) - t * 2.7) / 13.0;
  float f2 = fract(ph2 + 0.37);
  float front2 = (1.0 - smoothstep(0.4, 3.5, min(f2, 1.0 - f2) * 13.0)) * 0.45;
  float ripple = vnoise(vec2(along * 0.22 - t * 2.4, across * 0.09));
  return clamp(front * region + front2 * region + ripple * 0.18, 0.0, 1.0);
}

// Golden-hour sky. Warm peach toward the sun, lilac away from it, deep blue overhead.
vec3 skyColor(vec3 d) {
  float y = d.y;
  float mu = dot(d, uSunDir);
  float sunSide = smoothstep(-0.4, 1.0, dot(normalize(d.xz + vec2(1e-4, 0.0)), normalize(uSunDir.xz)));
  vec3 zenith = vec3(0.17, 0.36, 0.82);
  vec3 mid = vec3(0.42, 0.62, 0.98);
  vec3 horizonSun = vec3(1.25, 0.86, 0.62);
  vec3 horizonAway = vec3(0.86, 0.80, 0.98);
  vec3 hz = mix(horizonAway, horizonSun, sunSide);
  float yy = max(y, 1e-4);
  vec3 c = mix(hz, mid, smoothstep(0.0, 0.28, pow(yy, 0.8)));
  c = mix(c, zenith, smoothstep(0.18, 0.9, yy));
  float m = max(mu, 0.0);
  c += vec3(1.0, 0.62, 0.32) * pow(m, 6.0) * 0.55;
  c += vec3(1.0, 0.82, 0.55) * pow(m, 40.0) * 1.1;
  // below the horizon, a soft warm floor for haze lookups
  c = mix(c, hz * 0.92, smoothstep(0.0, -0.2, y));
  return c;
}

// Live meadow color grading shared by grass blades and underlying hills.
vec3 gradeMeadow(vec3 alb) {
  float luma = dot(alb, vec3(0.2126, 0.7152, 0.0722));
  vec3 c = mix(vec3(luma), alb, uMeadowSat);
  // Warmth shifts smoothly between cool deep emerald (-) and warm golden-olive (+)
  vec3 warmTint = vec3(1.0 + uMeadowWarmth * 0.42, 1.0 + uMeadowWarmth * 0.08, 1.0 - uMeadowWarmth * 0.45);
  c *= max(warmTint, vec3(0.25)) * uMeadowBright;
  if (uMeadowColorMix > 0.001) {
    float cLuma = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float pLuma = max(dot(uMeadowColor, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
    vec3 recolored = (uMeadowColor / pLuma) * cLuma;
    c = mix(c, recolored * 0.92 + c * 0.08, uMeadowColorMix);
  }
  c *= uMeadowColorGain;
  return max(c, vec3(0.0));
}

// Aerial perspective: distance haze that picks up sky colour and sun glow.
vec3 applyHaze(vec3 col, vec3 worldPos, vec3 camPos) {
  vec3 v = worldPos - camPos;
  float dist = length(v);
  vec3 dir = v / max(dist, 1e-3);
  float h = max(worldPos.y + 6.0, 0.0);
  float dens = 0.0015 * exp(-h * 0.012);
  float amt = 1.0 - exp(-dist * dens);
  vec3 hz = skyColor(normalize(vec3(dir.x, 0.09, dir.z))) * 0.92;
  hz += vec3(1.0, 0.7, 0.45) * pow(max(dot(dir, uSunDir), 0.0), 8.0) * 0.4;
  return mix(col, hz, amt);
}
