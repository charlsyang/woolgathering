in vec3 vN;
in vec3 vW;
in float vT;
in float vShade;
in float vGust;
in vec2 vLight;
layout(location = 0) out vec4 outColor;

vec3 bladePalette(float s) {
  vec3 deep = vec3(0.028, 0.075, 0.018);
  vec3 lush = vec3(0.055, 0.135, 0.03);
  vec3 fresh = vec3(0.12, 0.2, 0.045);
  vec3 straw = vec3(0.3, 0.25, 0.1);
  if (s < 0.3) return mix(deep, lush, s / 0.3);
  if (s < 0.8) return mix(lush, fresh, (s - 0.3) / 0.5);
  return mix(fresh, straw, (s - 0.8) / 0.2);
}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = uSunDir;
  float sunVis = vLight.x;
  float ao = vLight.y;

  vec3 alb = bladePalette(vShade);
  alb *= mix(0.85, 1.12, fract(vShade * 7.31));
  // The sward shades itself toward the roots.
  float selfShadow = mix(0.12, 1.0, smoothstep(0.0, 0.8, vT));
  alb = mix(alb * vec3(0.7, 0.8, 0.6), alb, smoothstep(0.0, 0.5, vT));

  float ndl = dot(N, L);
  float direct = max(ndl, 0.0) * 0.85 + 0.15;
  float toward = pow(clamp(dot(-V, L), 0.0, 1.0), 3.0);
  float through = max(-ndl, 0.0);
  float spec = pow(max(dot(N, normalize(L + V)), 0.0), 36.0);
  float rim = pow(1.0 - abs(dot(N, V)), 5.0);

  vec3 glow = alb * vec3(1.6, 1.55, 0.6);
  vec3 sunLit = uSunColor * sunVis * selfShadow;
  vec3 col = alb * (uSkyAmbient * (0.3 + 0.7 * ao) * mix(0.35, 1.0, vT) + sunLit * direct);
  col += glow * sunLit * (toward * 1.1 + through * 0.45) * (0.35 + 0.65 * vT);
  col += sunLit * spec * 0.14 * vT;
  col += vec3(0.75, 0.8, 0.6) * uSkyAmbient * rim * 0.35 * vT;
  col *= 1.0 + vGust * 0.28 * vT;
  col = applyHaze(col, vW, cameraPosition);
  outColor = vec4(col, 1.0);
}
