precision highp float;
uniform float uLayer;
uniform float uSize;
in vec2 vUv;
out vec4 outColor;

// Tileable Perlin-Worley noise for cloud shapes and wool detail.
vec3 hash33(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float gradNoise(vec3 x, float freq) {
  vec3 p = floor(x);
  vec3 w = fract(x);
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  vec3 ga = hash33(mod(p + vec3(0, 0, 0), freq));
  vec3 gb = hash33(mod(p + vec3(1, 0, 0), freq));
  vec3 gc = hash33(mod(p + vec3(0, 1, 0), freq));
  vec3 gd = hash33(mod(p + vec3(1, 1, 0), freq));
  vec3 ge = hash33(mod(p + vec3(0, 0, 1), freq));
  vec3 gf = hash33(mod(p + vec3(1, 0, 1), freq));
  vec3 gg = hash33(mod(p + vec3(0, 1, 1), freq));
  vec3 gh = hash33(mod(p + vec3(1, 1, 1), freq));
  float va = dot(ga, w - vec3(0, 0, 0));
  float vb = dot(gb, w - vec3(1, 0, 0));
  float vc = dot(gc, w - vec3(0, 1, 0));
  float vd = dot(gd, w - vec3(1, 1, 0));
  float ve = dot(ge, w - vec3(0, 0, 1));
  float vf = dot(gf, w - vec3(1, 0, 1));
  float vg = dot(gg, w - vec3(0, 1, 1));
  float vh = dot(gh, w - vec3(1, 1, 1));
  return va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va)
    + u.x * u.y * (va - vb - vc + vd) + u.y * u.z * (va - vc - ve + vg)
    + u.z * u.x * (va - vb - ve + vf) + u.x * u.y * u.z * (-va + vb + vc - vd + ve - vf - vg + vh);
}

float worley(vec3 uv, float freq) {
  vec3 id = floor(uv);
  vec3 p = fract(uv);
  float minDist = 1e4;
  for (float x = -1.0; x <= 1.0; ++x)
  for (float y = -1.0; y <= 1.0; ++y)
  for (float z = -1.0; z <= 1.0; ++z) {
    vec3 offset = vec3(x, y, z);
    vec3 h = hash33(mod(id + offset, vec3(freq))) * 0.5 + 0.5;
    h += offset;
    vec3 d = p - h;
    minDist = min(minDist, dot(d, d));
  }
  return 1.0 - minDist;
}

float perlinFbm(vec3 p, float freq, int octaves) {
  float G = exp2(-0.85);
  float amp = 1.0;
  float noise = 0.0;
  for (int i = 0; i < octaves; ++i) {
    noise += amp * gradNoise(p * freq, freq);
    freq *= 2.0;
    amp *= G;
  }
  return noise;
}

float worleyFbm(vec3 p, float freq) {
  return worley(p * freq, freq) * 0.625 + worley(p * freq * 2.0, freq * 2.0) * 0.25 + worley(p * freq * 4.0, freq * 4.0) * 0.125;
}

float remap(float x, float a, float b, float c, float d) {
  return (((x - a) / (b - a)) * (d - c)) + c;
}

void main() {
  vec3 p = vec3(vUv, (uLayer + 0.5) / uSize);
  float pfbm = mix(1.0, perlinFbm(p, 4.0, 7), 0.5);
  pfbm = abs(pfbm * 2.0 - 1.0);
  float w1 = worleyFbm(p, 4.0);
  float w2 = worleyFbm(p, 8.0);
  float w3 = worleyFbm(p, 16.0);
  float pw = remap(pfbm, 0.0, 1.0, w1, 1.0);
  outColor = vec4(clamp(pw, 0.0, 1.0), w1, w2, w3);
}
