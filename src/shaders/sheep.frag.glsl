precision highp sampler3D;
uniform sampler3D uNoise;
uniform float uFade;
uniform float uInflate;
uniform float uNoiseSeed;
in vec3 vN;
in vec3 vW;
in vec3 vCol;
in vec3 vLocal;
in float vWool;
in float vShell;
in vec2 vLight;
layout(location = 0) out vec4 outColor;

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  if (ign(gl_FragCoord.xy) > uFade) discard;
  float strand = 1.0;
  float curl = 1.0;
  if (vShell > 0.0) {
    vec4 n = texture(uNoise, vLocal * 3.2 + uNoiseSeed);
    vec4 n2 = texture(uNoise, vLocal * 9.0 + uNoiseSeed * 1.7);
    strand = n.b * 0.45 + n.a * 0.25 + n2.a * 0.3;
    if (strand < 0.3 + vShell * 0.55) discard;
  } else if (vWool > 0.5) {
    vec4 n = texture(uNoise, vLocal * 3.2 + uNoiseSeed);
    curl = smoothstep(0.25, 0.75, n.b * 0.6 + n.a * 0.4);
  }

  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vW);
  vec3 L = uSunDir;
  float sunVis = vLight.x;
  float ao = 0.45 + 0.55 * vLight.y;
  float ndl = dot(N, L);
  float nv = clamp(dot(N, V), 0.0, 1.0);
  vec3 col;

  if (vWool > 0.5) {
    // Fleece: soft wrap light, warm scattering at the terminator, a glowing
    // rim where the low sun grazes the fibres. During inflation, curl creases
    // soften and the fleece nudges gently toward the emerging cloud's tone.
    float shellAo = vShell > 0.0 ? mix(0.62, 1.05, vShell) : mix(0.42, 0.7, curl);
    shellAo = mix(shellAo, 0.86, uInflate * 0.65);
    float wrap = clamp((ndl + mix(0.35, 0.52, uInflate)) / mix(1.35, 1.52, uInflate), 0.0, 1.0);
    float scatter = clamp(wrap - max(ndl, 0.0), 0.0, 1.0);
    float rim = pow(1.0 - nv, 3.0);
    float behind = pow(clamp(dot(-V, L), 0.0, 1.0), 2.0);
    vec3 alb = mix(vCol, vec3(0.75, 0.68, 0.58), uInflate * 0.45);
    vec3 amb = mix(uGroundBounce * 1.1, uSkyAmbient * 1.1, N.y * 0.5 + 0.5);
    col = alb * (amb * ao * shellAo + uSunColor * sunVis * wrap * shellAo);
    col += alb * uSunColor * sunVis * scatter * vec3(0.32, 0.14, 0.05);
    col += uSunColor * sunVis * rim * (0.12 + behind * 0.6) * vec3(1.0, 0.84, 0.62) * shellAo;
  } else {
    float wrap = clamp((ndl + 0.2) / 1.2, 0.0, 1.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 40.0) * 0.25;
    vec3 amb = mix(uGroundBounce, uSkyAmbient, N.y * 0.5 + 0.5);
    col = vCol * (amb * ao + uSunColor * sunVis * wrap) + uSunColor * sunVis * spec * 0.4;
    col += uSunColor * sunVis * pow(1.0 - nv, 4.0) * 0.06;
  }
  col = applyHaze(col, vW, cameraPosition);
  outColor = vec4(col, 1.0);
}
