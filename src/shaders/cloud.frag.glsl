precision highp sampler3D;
#define MAX_OBJ 18
#define MAX_BLOBS 176

uniform sampler2D uDepth;
uniform sampler3D uNoise;
uniform mat4 uProjInv;
uniform mat4 uViewInv;
uniform float uNear;
uniform float uFar;
uniform int uObjCount;
uniform vec4 uObjA[MAX_OBJ]; // centre xyz, bound radius
uniform vec4 uObjB[MAX_OBJ]; // blob start, blob count, alpha, firmness
uniform vec4 uObjC[MAX_OBJ]; // size, smooth k, noiseFreq, seed
uniform vec4 uObjD[MAX_OBJ]; // base altitude, flatBase (0..1), cos heading, sin heading
uniform vec4 uObjE[MAX_OBJ]; // looseness (0..1), densityMult, stretchX
uniform vec4 uObjN[MAX_OBJ]; // noise origin xyz, noise unit scale
uniform vec4 uBlobs[MAX_BLOBS];
uniform vec4 uNeckA;
uniform vec4 uNeckB;
uniform vec4 uNeckInfo;      // object index, mid radius, active
uniform int uSteps;
uniform int uLightSteps;
uniform float uVeilOpacity;
uniform float uCloudLoose;
uniform float uCloudSpread;
uniform float uCloudTurb;
uniform float uCloudFlat;
uniform float uCloudStretch;
uniform float uFrame;
uniform vec3 uCamPos;

in vec2 vUv;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outDepth;

float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

float sdRoundCone(vec3 p, vec3 a, vec3 b, float r1, float r2) {
  vec3 ba = b - a;
  float l2 = max(dot(ba, ba), 1e-5);
  float rr = r1 - r2;
  float a2 = max(l2 - rr * rr, 1e-5);
  float il2 = 1.0 / l2;
  vec3 pa = p - a;
  float y = dot(pa, ba);
  float z = y - l2;
  vec3 xv = pa * l2 - ba * y;
  float x2 = dot(xv, xv);
  float y2 = y * y * l2;
  float z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(max(x2 + z2, 0.0)) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(max(x2 + y2, 0.0)) * il2 - r1;
  return (sqrt(max(x2 * a2 * il2, 0.0)) + y * rr) * il2 - r1;
}

float objSdf(int o, vec3 p) {
  vec4 B = uObjB[o];
  int s = int(B.x);
  int n = int(B.y);
  float k = uObjC[o].y;
  float d = 1e5;
  for (int i = 0; i < 16; i++) {
    if (i >= n) break;
    vec4 b = uBlobs[s + i];
    d = smin(d, length(p - b.xyz) - b.w, k);
  }
  if (uNeckInfo.z > 0.5 && int(uNeckInfo.x) == o) {
    vec3 m = mix(uNeckA.xyz, uNeckB.xyz, 0.55);
    float neck = min(sdRoundCone(p, uNeckA.xyz, m, uNeckA.w, uNeckInfo.y),
                     sdRoundCone(p, m, uNeckB.xyz, uNeckInfo.y, uNeckB.w));
    d = smin(d, neck, k * 0.65);
  }
  return d;
}

// Density of object o at p.
// - Dense cumulus: crisp billowy Perlin-Worley erosion on a flat base.
// - Ethereal misty veils (looseness -> 1): soft unbounded edges, stretched
//   wind-sheared wispy filaments that connect denser clouds like fog/smoke.
// - Condensing cloud pieces (firm -> 1): smoothly tighten into dense fleece.
float density(int o, vec3 p, bool detail) {
  vec4 C = uObjC[o];
  vec4 E = uObjE[o];
  float size = C.x;
  float firm = uObjB[o].w;
  float isVeil = step(0.85, E.x);
  // Apply live looseness & diversity spread to sky clouds (never to condensing sheep)
  float baseLoose = E.x;
  float spreadLoose = clamp(baseLoose * mix(0.45, 1.55, uCloudSpread * 0.5) + uCloudLoose * (1.0 - isVeil), 0.0, 0.96);
  float loose = mix(spreadLoose, baseLoose, smoothstep(0.0, 0.35, firm));
  float sdf = objSdf(o, p);
  float margin = mix(mix(0.85, 1.5, loose), 0.12, firm) * size;
  if (sdf > margin) return 0.0;

  vec3 local = (p - uObjN[o].xyz) / max(uObjN[o].w, 0.05);
  vec3 drift = vec3(uTime * mix(0.008, 0.018, loose), 0.0, uTime * 0.003);
  float sx = mix(E.z / max(uCloudStretch, 0.35), 1.0, firm);
  vec3 stretched = vec3(local.x * sx, local.y * mix(1.0, 1.45, loose), local.z);
  vec3 q = stretched * C.z + C.w * 7.31 + drift;
  vec4 n = texture(uNoise, q);
  float base = -sdf / size;
  float wf = n.g * 0.625 + n.b * 0.25 + n.a * 0.125;

  // Stronger organic turbulence breaks up smooth dumpling contours into ragged clouds
  float turbScale = mix(uCloudTurb, 1.0, firm);
  float turb = mix(0.98, 1.55, loose) * turbScale;
  float cloud = base * mix(1.0, 0.58, loose) + (n.r - mix(0.50, 0.56, loose)) * turb + (wf - 0.5) * mix(0.34, 0.52, loose) * turbScale;
  if (detail) {
    vec4 n2 = texture(uNoise, q * mix(3.8, 2.7, loose) + vec3(0.0, uTime * 0.012, 0.0));
    float det = n2.g * 0.6 + n2.b * 0.4;
    cloud -= (1.0 - det) * mix(0.36, 0.52, loose) * turbScale * (1.0 - smoothstep(0.0, mix(0.50, 0.78, loose), cloud));
  }
  if (loose > 0.22) {
    // Soften and feather loose/diffuse clouds so edges break apart organically
    float wisp = smoothstep(mix(0.04, 0.18, loose), 0.92, cloud);
    cloud = mix(cloud, pow(max(wisp, 1e-4), mix(1.2, 1.85, loose)) * mix(0.92, 0.62, loose), smoothstep(0.22, 0.9, loose));
  }
  float flatAmt = uObjD[o].y * uCloudFlat;
  if (flatAmt > 0.01) {
    float flatMask = 1.0;
    if (uNeckInfo.z > 0.5 && int(uNeckInfo.x) == o) {
      vec3 midN = mix(uNeckA.xyz, uNeckB.xyz, 0.55);
      float dPull = min(length(p - uNeckB.xyz), length(p - midN));
      float rPull = max(uNeckA.w, uNeckB.w) * 1.45;
      flatMask = smoothstep(rPull * 0.7, rPull * 1.9, dPull);
    }
    float hRel = (p.y - uObjD[o].x) / size;
    cloud -= smoothstep(0.30, -0.25, hRel) * 0.72 * flatAmt * flatMask;
  }
  if (firm > 0.001) {
    vec3 woolLocal = (p - uObjA[o].xyz) / size;
    vec2 cs = uObjD[o].zw;
    vec3 sp = vec3(woolLocal.x * cs.x - woolLocal.z * cs.y, woolLocal.y, woolLocal.x * cs.y + woolLocal.z * cs.x);
    vec4 nw = texture(uNoise, sp * 1.1 + C.w);
    vec4 nw2 = texture(uNoise, sp * 2.9 + C.w * 1.3);
    float curls = nw.b * 0.45 + nw2.b * 0.35 + nw2.a * 0.2;
    float wool = base * 1.6 + (curls - 0.55) * 0.2;
    cloud = mix(cloud, wool, smoothstep(0.0, 0.85, firm));
  }
  float veilGain = mix(1.0, uVeilOpacity, isVeil);
  // Density diversity spread amplifies difference between dense & diffuse clouds
  float densDiversified = mix(1.0, E.y, uCloudSpread);
  float densFinal = isVeil > 0.5 ? E.y * veilGain : max(0.14, densDiversified);
  float scale = mix(1.0, 26.0, firm * firm * firm) * mix(densFinal, 1.0, firm);
  return clamp(cloud, 0.0, 1.0) * scale;
}

float hg(float mu, float g) {
  float gg = g * g;
  return (1.0 - gg) / pow(max(1.0 + gg - 2.0 * g * mu, 1e-4), 1.5);
}

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

bool sphereHit(vec3 ro, vec3 rd, vec4 s, out float t0, out float t1) {
  vec3 oc = ro - s.xyz;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - s.w * s.w;
  float h = b * b - c;
  if (h < 0.0) return false;
  h = sqrt(h);
  t0 = -b - h;
  t1 = -b + h;
  return t1 > 0.0;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 v = uProjInv * vec4(ndc, 1.0, 1.0);
  vec3 rd = normalize((uViewInv * vec4(v.xyz / v.w, 0.0)).xyz);
  vec3 ro = uCamPos;
  vec3 fwd = -normalize(uViewInv[2].xyz);
  float cosF = dot(rd, fwd);

  float zb = texture(uDepth, vUv).r;
  float sceneT = 1e9;
  if (zb < 0.99999) {
    float zn = zb * 2.0 - 1.0;
    float viewZ = 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear));
    sceneT = viewZ / cosF;
  }

  float tn[MAX_OBJ];
  float tf[MAX_OBJ];
  int ids[MAX_OBJ];
  int count = 0;
  for (int o = 0; o < MAX_OBJ; o++) {
    if (o >= uObjCount) break;
    float a, b;
    if (sphereHit(ro, rd, uObjA[o], a, b) && a < sceneT) {
      tn[count] = max(a, 0.0);
      tf[count] = min(b, sceneT);
      ids[count] = o;
      count++;
    }
  }
  if (count == 0) {
    outColor = vec4(0.0);
    outDepth = vec4(0.0);
    return;
  }
  for (int i = 0; i < MAX_OBJ; i++) {
    if (i >= count) break;
    for (int j = i + 1; j < MAX_OBJ; j++) {
      if (j >= count) break;
      if (tn[j] < tn[i]) {
        float t = tn[i]; tn[i] = tn[j]; tn[j] = t;
        t = tf[i]; tf[i] = tf[j]; tf[j] = t;
        int k = ids[i]; ids[i] = ids[j]; ids[j] = k;
      }
    }
  }

  float mu = dot(rd, uSunDir);
  float jitter = ign(gl_FragCoord.xy + uFrame * 5.588238);
  vec3 col = vec3(0.0);
  float T = 1.0;
  float depthAcc = 0.0;

  for (int k = 0; k < MAX_OBJ; k++) {
    if (k >= count || T < 0.02) break;
    int o = ids[k];
    vec4 C = uObjC[o];
    vec4 E = uObjE[o];
    float size = C.x;
    float firm = uObjB[o].w;
    float alpha = uObjB[o].z;
    float isVeil = step(0.85, E.x);
    float loose = mix(clamp(E.x * mix(0.45, 1.55, uCloudSpread * 0.5) + uCloudLoose * (1.0 - isVeil), 0.0, 0.96), E.x, smoothstep(0.0, 0.35, firm));
    float isFlat = uObjD[o].y * uCloudFlat;
    float chord = tf[k] - tn[k];
    if (chord <= 0.0) continue;
    int objSteps = loose > 0.6 ? max(22, uSteps * 2 / 3) : uSteps;
    float ds = chord / float(objSteps);
    float t = tn[k] + ds * jitter;
    float ext = mix(mix(5.2, 0.52, loose * loose), 9.0, firm) / size;
    vec3 albedo = mix(vec3(1.0), vec3(0.8, 0.74, 0.64), firm);
    float lightStep0 = size * mix(0.2, 0.03, firm);
    float baseY = uObjD[o].x;

    for (int i = 0; i < 96; i++) {
      if (i >= objSteps || T < 0.02) break;
      vec3 p = ro + rd * t;
      float dens = density(o, p, true) * alpha;
      if (dens > 0.001) {
        float od = 0.0;
        float ls = lightStep0;
        vec3 lp = p;
        for (int j = 0; j < 8; j++) {
          if (j >= uLightSteps) break;
          lp += uSunDir * ls;
          od += density(o, lp, false) * ls;
          ls *= 1.6;
        }
        od *= ext * alpha;
        float sun = 0.0;
        float a = 1.0, b = 1.0, c = 1.0;
        for (int m = 0; m < 3; m++) {
          float gFwd = mix(mix(0.6, 0.72, loose), 0.15, firm);
          float ph = mix(hg(mu, gFwd * c), hg(mu, -0.25 * c), 0.35);
          sun += a * exp(-od * b) * ph;
          a *= 0.55; b *= 0.4; c *= 0.6;
        }
        float powder = 1.0 - exp(-dens * ext * size * 0.6);
        sun *= mix(1.0, mix(0.55, 1.0, powder), 0.7 * (1.0 - loose * 0.7)) * mix(1.0, 0.6, firm);
        float hRel = isFlat > 0.5 ? clamp((p.y - baseY) / (size * 3.0), 0.0, 1.0) : clamp((p.y - uObjA[o].y) / (size * 2.0) + 0.5, 0.0, 1.0);
        vec3 amb = mix(uGroundBounce * 1.15 + vec3(0.14, 0.09, 0.19), uSkyAmbient * 1.25, hRel);
        vec3 S = albedo * (uSunColor * sun * mix(1.3, 0.62, loose) + amb);
        float sig = dens * ext;
        float Ts = exp(-sig * ds);
        float Tprev = T;
        col += T * S * (1.0 - Ts);
        T *= Ts;
        depthAcc += t * (Tprev - T);
      }
      t += ds;
    }
  }

  float a = 1.0 - T;
  float tAvg = a > 1e-4 ? depthAcc / a : 0.0;
  if (a > 1e-4) {
    vec3 hp = ro + rd * tAvg;
    vec3 hazed = applyHaze(col / a, hp, ro);
    col = hazed * a;
  }
  outColor = vec4(col, a);
  outDepth = vec4(tAvg * cosF, a, 0.0, 1.0);
}
