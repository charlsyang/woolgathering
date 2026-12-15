import * as THREE from 'three';
import { terrainHeight } from '../world/heightfield.js';

export function groundHit(o, d) {
  let t0 = 1, t;
  for (t = 2; t < 600; t += t < 60 ? 1 : 4) {
    const y = o.y + d.y * t;
    if (y < terrainHeight(o.x + d.x * t, o.z + d.z * t)) {
      let a = t0, b = t;
      for (let i = 0; i < 10; i++) {
        const m = (a + b) / 2;
        if (o.y + d.y * m < terrainHeight(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m;
      }
      return a;
    }
    t0 = t;
  }
  return Infinity;
}

// Pointer handling: grab clouds, steer parallax, report hover.
export class Pointer {
  constructor(canvas, camera, { onDown, onUp, onMove, onLeave }) {
    this.canvas = canvas;
    this.camera = camera;
    this.ndc = new THREE.Vector2();
    this.ray = new THREE.Raycaster();
    this.activeId = null;
    this.onDown = onDown;
    this.onUp = onUp;
    this.onMove = onMove;
    this.onLeave = onLeave;

    canvas.addEventListener('pointerdown', (e) => {
      if (this.activeId !== null) return;
      this.set(e);
      if (this.onDown(this.currentRay(), this.ndc, e)) {
        this.activeId = e.pointerId;
        try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        canvas.style.cursor = 'grabbing';
      }
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', (e) => {
      this.set(e);
      this.onMove?.(this.ndc, this.activeId !== null, e.pointerType, e);
    });
    canvas.addEventListener('pointerleave', () => {
      if (this.activeId === null) canvas.style.cursor = '';
      this.onLeave?.();
    });
    const release = (e) => {
      if (e.pointerId !== this.activeId) return;
      this.activeId = null;
      canvas.style.cursor = '';
      this.onUp();
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  releaseActive() {
    if (this.activeId === null) return;
    const id = this.activeId;
    this.activeId = null;
    try { this.canvas.releasePointerCapture(id); } catch { /* ignore */ }
    this.canvas.style.cursor = '';
  }

  set(e) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }

  currentRay() {
    this.ray.setFromCamera(this.ndc, this.camera);
    return this.ray.ray;
  }
}
