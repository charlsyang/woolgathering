uniform float uDryMix;

in vec3 vN;
in vec3 vW;
in float vT;
in float vShade;
in float vGust;
in vec2 vLight;
layout(location = 0) out vec4 outColor;

// Natural multi-family coastal/meadow palette grounded in Marvin Schwaibold's
// OrnamentalGrass study (converted to linear HDR working space).
vec3 familyPalette(float s, float dryMix) {
  vec3 coolBlade    = vec3(0.030, 0.058, 0.036);
  vec3 naturalBlade = vec3(0.072, 0.125, 0.032);
  vec3 freshBlade   = vec3(0.140, 0.200, 0.034);
  vec3 oliveBlade   = vec3(0.098, 0.132, 0.035);
  vec3 sageBlade    = vec3(0.185, 0.220, 0.115);
  vec3 strawBlade   = vec3(0.285, 0.265, 0.115);

  vec3 col = s < 0.15 ? coolBlade
    : (s < 0.34 ? naturalBlade
    : (s < 0.54 ? freshBlade
    : (s < 0.70 ? oliveBlade
    : (s < 0.85 ? sageBlade : strawBlade))));

  float dryFamily = smoothstep(0.58, 0.92, s) * clamp(dryMix, 0.0, 1.8);
  vec3 weathered = fract(s * 13.71) < 0.54 ? strawBlade : sageBlade;
  return mix(col, weathered, clamp(dryFamily * 0.76, 0.0, 0.95));
}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = uSunDir;
  float sunVis = vLight.x;
  float ao = vLight.y;

  float strayStem = step(2.0, vShade);
  float flattened = step(1.0, vShade) * (1.0 - strayStem);
  float shade = fract(vShade);

  vec3 rootCol = vec3(0.012, 0.026, 0.010);
  vec3 shadowBlade = vec3(0.024, 0.044, 0.018);
  vec3 paleTip = vec3(0.46, 0.48, 0.26);
  vec3 silverGlint = vec3(0.86, 0.88, 0.74);

  vec3 alb = familyPalette(shade, uDryMix);
  // Trough/flattened blades stay cooler and darker so cushions read with real 3D relief
  alb = mix(alb, shadowBlade, flattened * 0.42);
  // Stray tall stems carry dry golden-straw seed tips
  vec3 seedTip = mix(vec3(0.22, 0.21, 0.08), vec3(0.42, 0.36, 0.14), shade);
  alb = mix(alb, seedTip, strayStem * smoothstep(0.45, 0.95, vT) * 0.78);
  alb *= mix(0.80, 1.16, fract(shade * 7.31));

  // Deep self-shadowed roots rising into sunlit tips
  float selfShadow = mix(0.10, 1.0, smoothstep(0.04, 0.78, vT));
  alb = mix(rootCol, alb, smoothstep(0.04, 0.46, vT));
  alb = mix(alb, shadowBlade, (1.0 - smoothstep(0.02, 0.26, vT)) * 0.22);

  float ndl = dot(N, L);
  float direct = max(ndl, 0.0);
  float through = max(-ndl, 0.0);
  float toward = pow(clamp(dot(-V, L), 0.0, 1.0), 3.0);
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 30.0);
  float silverEdge = pow(1.0 - abs(dot(N, V)), 6.5);
  float strandFlash = smoothstep(0.74, 0.97, fract(shade * 29.73));

  // Sun-bleached pale wash near the tips of directly lit blades
  float sunWash = smoothstep(0.46, 0.95, direct) * smoothstep(0.42, 1.0, vT);
  alb = mix(alb, paleTip, sunWash * 0.22 * sunVis);

  vec3 glow = alb * vec3(1.55, 1.50, 0.55);
  vec3 sunLit = uSunColor * sunVis * selfShadow;
  vec3 col = alb * (uSkyAmbient * (0.28 + 0.72 * ao) * mix(0.32, 1.0, vT) + sunLit * (direct * 0.85 + 0.15));
  col += glow * sunLit * (toward * 1.05 + through * 0.45) * (0.35 + 0.65 * vT);
  // Crisp individual strand specular & grazing silver-gold edge glints
  col += silverGlint * sunLit * spec * (0.32 + vGust * 0.14) * smoothstep(0.18, 1.0, vT);
  col += silverGlint * sunLit * strandFlash * direct * 0.24 * smoothstep(0.16, 1.0, vT);
  col += paleTip * (uSkyAmbient + sunLit * 0.25) * silverEdge * (0.08 + 0.18 * vT);
  col *= 1.0 + vGust * 0.24 * vT;
  col = applyHaze(col, vW, cameraPosition);
  outColor = vec4(col, 1.0);
}
