uniform float uDryMix;

in vec3 vN;
in vec3 vW;
in float vT;
in float vShade;
in float vGust;
in vec2 vLight;
layout(location = 0) out vec4 outColor;

// Dreamy, vibrant emerald-meadow palette (previous version's lush greens),
// with gentle optional warm-straw variation controlled by uDryMix.
vec3 bladePalette(float s, float dryMix) {
  vec3 deep  = vec3(0.032, 0.100, 0.022);
  vec3 lush  = vec3(0.068, 0.185, 0.032);
  vec3 fresh = vec3(0.145, 0.275, 0.045);
  vec3 straw = vec3(0.285, 0.255, 0.095);
  vec3 col;
  if (s < 0.32) col = mix(deep, lush, s / 0.32);
  else if (s < 0.84) col = mix(lush, fresh, (s - 0.32) / 0.52);
  else col = mix(fresh, straw, (s - 0.84) / 0.16 * clamp(dryMix, 0.0, 1.8));
  return col;
}

void main() {
  vec3 N = dot(vN, vN) > 1e-6 ? normalize(vN) : vec3(0.0, 1.0, 0.0);
  vec3 toCam = cameraPosition - vW;
  vec3 V = dot(toCam, toCam) > 1e-6 ? normalize(toCam) : vec3(0.0, 0.0, 1.0);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = uSunDir;
  float sunVis = vLight.x;
  float ao = vLight.y;

  float strayStem = step(2.0, vShade);
  float flattened = step(1.0, vShade) * (1.0 - strayStem);
  float shade = fract(vShade);

  vec3 alb = bladePalette(shade, uDryMix);
  // Subtle cool-green depth in cushion troughs without ever turning black
  alb = mix(alb, alb * vec3(0.84, 0.90, 0.88), flattened * 0.32);
  // Subtle golden tips on stray tall meadow stems
  alb = mix(alb, vec3(0.26, 0.27, 0.09), strayStem * smoothstep(0.55, 1.0, vT) * 0.42 * clamp(uDryMix, 0.0, 1.5));
  alb *= mix(0.88, 1.12, fract(shade * 7.31));
  alb = gradeMeadow(alb);

  // Soft root shading controlled by live meadow shadow depth
  float rootFloor = mix(0.56, 0.14, clamp(uMeadowShadow, 0.0, 1.0));
  float selfShadow = mix(rootFloor, 1.0, smoothstep(0.0, 0.78, vT));
  alb = mix(alb * vec3(0.76, 0.86, 0.68), alb, smoothstep(0.0, 0.48, vT));

  float ndl = dot(N, L);
  float direct = max(ndl, 0.0) * 0.82 + 0.18;
  float toward = pow(clamp(dot(-V, L), 0.0, 1.0), 3.0);
  float through = max(-ndl, 0.0);
  vec3 hv = L + V;
  vec3 H = dot(hv, hv) > 1e-6 ? normalize(hv) : N;
  float spec = pow(max(dot(N, H), 0.0), 34.0);
  float rim = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 5.0);

  vec3 glow = alb * vec3(1.45, 1.50, 0.58);
  vec3 sunLit = uSunColor * sunVis * selfShadow;
  float ambFloor = mix(0.66, 0.24, clamp(uMeadowShadow, 0.0, 1.0));
  vec3 skyFill = (uSkyAmbient * 1.05 + uGroundBounce * 0.38) * (ambFloor + (1.0 - ambFloor) * ao) * mix(0.52, 1.0, vT);
  vec3 col = alb * (skyFill + sunLit * direct);
  col += glow * sunLit * (toward * 0.92 + through * 0.40) * (0.35 + 0.65 * vT);
  col += sunLit * spec * 0.15 * vT;
  col += vec3(0.75, 0.85, 0.62) * uSkyAmbient * rim * 0.35 * vT;
  col *= 1.0 + vGust * 0.25 * vT;
  col = applyHaze(col, vW, cameraPosition);
  outColor = vec4(col, 1.0);
}
