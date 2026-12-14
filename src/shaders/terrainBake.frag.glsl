precision highp float;
uniform sampler2D uHeight;
uniform vec4 uBounds;
uniform vec3 uSun;
in vec2 vUv;
out vec4 outColor;

float H(vec2 xz) { return texture(uHeight, (xz - uBounds.xy) / uBounds.zw).r; }

void main() {
  vec2 xz = uBounds.xy + vUv * uBounds.zw;
  float h0 = H(xz) + 0.25;

  // Soft shadow: march toward the sun, penumbra widens with distance.
  // Local micro-hummocks in the close meadow cast gentler luminous shade
  // rather than harsh black spots, while major hills cast full valley shadows.
  vec2 sd = normalize(uSun.xz);
  float slope = uSun.y / length(uSun.xz);
  float vis = 1.0;
  float t = 1.0;
  for (int i = 0; i < 110; i++) {
    vec2 p = xz + sd * t;
    float ray = h0 + slope * t;
    float pen = 0.45 + 0.032 * t;
    float s = smoothstep(-pen, pen, ray - H(p));
    float localFloor = mix(0.55, 0.0, smoothstep(8.0, 28.0, t));
    vis = min(vis, max(s, localFloor));
    t += 0.8 + t * 0.045;
    if (t > 1200.0 || vis < 0.01) break;
  }

  // Ambient occlusion from the horizon in 8 directions.
  float open = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.785398 + 0.31;
    vec2 dir = vec2(cos(a), sin(a));
    float m = 0.0;
    for (int j = 1; j <= 7; j++) {
      float r = float(j * j) * 1.6;
      m = max(m, (H(xz + dir * r) - h0) / r);
    }
    open += 1.0 - atan(m) / 1.5708;
  }
  open /= 8.0;
  outColor = vec4(vis, open, 0.0, 1.0);
}
