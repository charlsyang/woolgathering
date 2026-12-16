in vec3 vW;
in vec3 vN;
layout(location = 0) out vec4 outColor;

float microRelief(vec2 p) {
  // Multi-scale grassy tussocks and slope creases for raking golden-hour light.
  float a = vnoise(p * 0.14);
  float b = vnoise(p * 0.38 + vec2(11.3, 4.7));
  float c = vnoise(p * 1.15 + vec2(3.1, 19.4));
  return a * 0.5 + b * 0.32 + c * 0.18;
}

void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  float d = distance(vW, cameraPosition);
  vec2 gl = groundLight(vW.xz);
  float sunVis = gl.x;
  float ao = gl.y;

  // Perturb hill normals with fine grassy tussock relief so distant slopes
  // catch raking sunlight instead of reading as smooth clay.
  float hillMask = smoothstep(35.0, 95.0, d);
  if (hillMask > 0.01) {
    float eps = mix(0.25, 0.9, smoothstep(80.0, 420.0, d));
    float h0 = microRelief(vW.xz);
    float hx = microRelief(vW.xz + vec2(eps, 0.0));
    float hz = microRelief(vW.xz + vec2(0.0, eps));
    vec2 grad = vec2(hx - h0, hz - h0) / eps;
    float bump = hillMask * mix(0.55, 0.32, smoothstep(140.0, 500.0, d));
    N = normalize(vec3(N.x - grad.x * bump, N.y, N.z - grad.y * bump));
  }

  // Albedo. Past ~42 m the grass thins and the ground shows through, so only
  // there do we pay for the lush/dry/grain/streak noise.
  float clumps = vnoise(vW.xz * 0.12) * 0.55 + vnoise(vW.xz * 0.27 + 4.0) * 0.45;
  float fine = 0.0;
  float under = 1.0 - smoothstep(42.0, 86.0, d);
  vec3 lushFloor = vec3(0.055, 0.145, 0.026) * mix(0.85, 1.15, clumps);
  vec3 ground = lushFloor;
  if (under < 1.0) {
    float lush = fbm2(vW.xz * 0.03);
    fine = vnoise(vW.xz * 0.45) * 0.55 + vnoise(vW.xz * 1.85) * 0.45;
    float streak = vnoise(vec2(dot(vW.xz, uWindDir) * 0.16, dot(vW.xz, vec2(-uWindDir.y, uWindDir.x)) * 0.65));
    float dry = smoothstep(0.48, 0.78, fbm2(vW.xz * 0.012 + 40.0));
    vec3 green = mix(vec3(0.03, 0.075, 0.018), vec3(0.075, 0.15, 0.032), lush);
    green = mix(green, vec3(0.19, 0.17, 0.065), dry * 0.55);
    green *= mix(0.76, 1.18, fine) * mix(0.72, 1.22, clumps) * mix(0.88, 1.12, streak);
    ground = mix(green, lushFloor, under);
  }
  vec3 alb = gradeMeadow(ground);

  // Subtle sunlit rocky outcrops on steep hill shoulders (inspired by meadow-birds-by-purelivn.jpg).
  // The mask is zero inside 75 m, so skip the noise there.
  float steep = 0.0;
  if (d > 75.0) {
    float rockNoise = fbm2(vW.xz * 0.045 + vec2(3.0, 11.0));
    steep = smoothstep(0.88, 0.72, vN.y) * smoothstep(0.52, 0.74, rockNoise);
    steep *= smoothstep(75.0, 140.0, d);
    vec3 rockCol = mix(vec3(0.24, 0.2, 0.16), vec3(0.46, 0.36, 0.27), fine) * mix(0.75, 1.15, clumps);
    alb = mix(alb, rockCol, steep);
  }

  float ndl = dot(N, uSunDir);
  float wrap = clamp((ndl + 0.26) / 1.26, 0.0, 1.0);
  float facing = clamp(dot(N, V), 0.0, 1.0);
  float velvet = pow(max(1.0 - facing, 1e-4), 2.2) * (1.0 - steep);
  float toward = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 2.0);

  // Wind sheen: gusts flatten the blades and flash their pale sides.
  // sheenFade is zero inside 18 m.
  if (d > 18.0) {
    float g = gustAt(vW.xz, uTime);
    float sheenFade = smoothstep(18.0, 70.0, d) * (1.0 - steep);
    alb *= 1.0 + g * 0.42 * sheenFade;
    alb = mix(alb, vec3(0.28, 0.34, 0.11), g * 0.16 * sheenFade);
  }

  // Soften local micro-shadowing in the close focus meadow so hummocks read
  // as gentle luminous shade instead of dark black patches.
  float meadowVis = mix(0.52 + 0.48 * sunVis, sunVis, smoothstep(52.0, 85.0, d));
  vec3 sun = uSunColor * meadowVis * (wrap * 0.92 + velvet * wrap * 0.42 + toward * 0.3 * wrap);
  vec3 amb = mix(uGroundBounce, uSkyAmbient, N.y * 0.5 + 0.5) * (0.45 + 0.55 * ao);
  vec3 col = alb * (sun + amb);
  col = applyHaze(col, vW, cameraPosition);
  outColor = vec4(col, 1.0);
}
