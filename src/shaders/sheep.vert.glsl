in vec3 aColor;
in float aWool;
in float aShell;
uniform float uFurLen;
uniform vec3 uRoot;
out vec3 vN;
out vec3 vW;
out vec3 vCol;
out vec3 vLocal;
out float vWool;
out float vShell;
out vec2 vLight;

void main() {
  vec3 p = position + normal * aShell * uFurLen;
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
