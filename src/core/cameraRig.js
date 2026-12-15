import * as THREE from 'three';
import { CAMERA } from '../config.js';
import { terrainHeight } from '../world/heightfield.js';

// Fixed framing with a little parallax: the camera drifts with the pointer
// (or mobile gyroscope tilt) while staying aimed at the focus plane, so near
// grass slides past the hills.
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.base = new THREE.Vector3(0, terrainHeight(0, 0) + CAMERA.eyeHeight, 0);
    this.target = new THREE.Vector2();
    this.current = new THREE.Vector2();
    this.look = new THREE.Vector3();
    this.idle = 0;
    this.smoothing = 2.2;
  }

  pointer(nx, ny) {
    this.target.set(nx, ny);
    this.idle = 0;
    this.smoothing = 2.2;
  }

  tilt(nx, ny) {
    this.target.set(
      THREE.MathUtils.clamp(nx, -1, 1),
      THREE.MathUtils.clamp(ny, -1, 1),
    );
    this.idle = 0;
    this.smoothing = 6.5;
  }

  update(dt, time) {
    this.idle += dt;
    const k = 1 - Math.exp(-dt * this.smoothing);
    // gentle breathing drift when the pointer is still or absent
    const bx = this.target.x + Math.sin(time * 0.13) * 0.12;
    const by = this.target.y + Math.sin(time * 0.17 + 1.3) * 0.08;
    this.current.x += (bx - this.current.x) * k;
    this.current.y += (by - this.current.y) * k;
    const cam = this.camera;
    if (this.override) {
      const o = typeof this.override === 'function' ? this.override() : this.override;
      cam.position.set(...o.pos);
      cam.lookAt(...o.look);
      if (o.fov && cam.fov !== o.fov) { cam.fov = o.fov; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
      return;
    }
    cam.position.set(
      this.base.x + this.current.x * CAMERA.parallax.x,
      this.base.y + this.current.y * CAMERA.parallax.y,
      this.base.z,
    );
    const d = CAMERA.focusDistance;
    this.look.set(this.base.x, this.base.y + Math.tan(CAMERA.pitch) * d, this.base.z - d);
    cam.lookAt(this.look);
    cam.updateMatrixWorld();
  }
}
