in vec3 aColor;
in float aWool;
in float aShell;
uniform float uFurLen;
uniform float uInflate;
uniform vec3 uRoot;
out vec3 vN;
out vec3 vW;
out vec3 vCol;
out vec3 vLocal;
out float vWool;
out float vShell;
out vec2 vLight;

void main() {
  float furScale = aWool > 0.5 ? (1.0 - 0.65 * smoothstep(0.35, 1.0, uInflate)) : 1.0;
  vec3 p = position + normal * aShell * uFurLen * furScale;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vCol = aColor;
  vLocal = position;
  vWool = aWool;
  vShell = aShell;
  vLight = texture(uTerrainLight, terrainUV(uRoot.xz)).rg;
  gl_Position = projectionMatrix * viewMatrix * w;
}
