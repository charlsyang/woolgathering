out vec3 vW;
out vec3 vN;
void main() {
  vW = position;
  vN = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}
