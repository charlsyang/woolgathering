in vec2 vQ;
in float vPart;
in vec3 vW;
in vec3 vN;
in vec2 vLight;
in float vT;
in vec2 vSeed;
layout(location = 0) out vec4 outColor;

void main() {
  vec3 V = normalize(cameraPosition - vW);
  vec3 N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  float sunVis = vLight.x;
  float ao = vLight.y;
  vec3 col;
  if (vPart < 0.5) {
    vec3 alb = vec3(0.06, 0.16, 0.03);
    float lit = mix(0.25, 1.0, smoothstep(0.0, 0.8, vT));
    col = alb * (uSkyAmbient * ao + uSunColor * sunVis * 0.6) * lit;
  } else {
    float r = length(vQ);
    float a = atan(vQ.y, vQ.x);
    float petals = 13.0 + floor(vSeed.x * 6.0);
    float petal = 0.72 + 0.28 * pow(max(abs(cos(a * petals * 0.5 + vSeed.x * 6.28)), 1e-4), 0.6);
    if (r > petal) discard;
    vec3 white = mix(vec3(0.82, 0.8, 0.76), vec3(0.85, 0.62, 0.7), vSeed.y * smoothstep(0.4, 0.9, r));
    vec3 centre = vec3(0.85, 0.52, 0.04);
    vec3 alb = mix(centre, white, smoothstep(0.22, 0.3, r));
    alb *= 0.85 + 0.15 * smoothstep(0.3, 0.7, r);
    float ndl = dot(N, uSunDir);
    float through = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 2.0);
    col = alb * (uSkyAmbient * (0.5 + 0.5 * ao) * 1.2 + uSunColor * sunVis * (max(ndl, 0.0) * 0.8 + 0.2 + through * 0.6));
  }
  col = applyHaze(col, vW, cameraPosition);
  outColor = vec4(col, 1.0);
}
