import * as THREE from 'three';
import { createElement, Rotate3d } from 'lucide';
import { getFloatingControls } from '../ui/floatingControls.js';

const DEG = THREE.MathUtils.DEG2RAD;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const SCREEN_NORMAL = new THREE.Vector3(0, 0, 1);

// Tilt angles (degrees) mapping to tanh(1) ≈ 0.76 of full parallax range.
const TILT_RANGE_X = Math.sin(20 * DEG);
const TILT_RANGE_Y = Math.sin(18 * DEG);

// Slow auto-recentering time constants (seconds) so posture shifts / body turns
// adapt smoothly while normal ±25° tilts stay responsive and steady.
const RECENTER_TAU_SLOW = 12.0;
const RECENTER_TAU_FAST = 3.5;
const RECENTER_FAST_ANGLE = 37 * DEG;

function screenAngleRad() {
  const angle = window.screen?.orientation?.angle ?? window.orientation ?? 0;
  return (Number(angle) || 0) * DEG;
}

function createTiltIcon() {
  return createElement(Rotate3d, {
    width: 18,
    height: 18,
    'stroke-width': 1.8,
    'aria-hidden': 'true',
  });
}

// Mobile gyroscope parallax controller.
// Uses quaternion-based relative orientation in screen coordinates so it works
// identically in any holding posture (flat, seated, upright, lying down) and
// any screen rotation (portrait or landscape) without Euler gimbal lock.
export class GyroParallax {
  constructor({ enabled = false, onTilt } = {}) {
    this.onTilt = onTilt;
    this.active = false;
    this.listening = false;
    this.hasReading = false;
    this.lastEventTime = 0;

    this.qNow = new THREE.Quaternion();
    this.qRef = new THREE.Quaternion();
    this.hasRef = false;
    this.offset = new THREE.Vector2();

    // Reusable scratch math objects (zero per-frame allocation)
    this._euler = new THREE.Euler(0, 0, 0, 'ZXY');
    this._qDev = new THREE.Quaternion();
    this._qScr = new THREE.Quaternion();
    this._qRel = new THREE.Quaternion();
    this._normal = new THREE.Vector3();

    this._promptEl = null;

    this._onOrientation = (e) => this._handleOrientation(e);
    this._onReset = () => this.recenter();
    this._onVisibility = () => {
      if (!document.hidden) this.recenter();
    };

    if (!enabled) return;
    if (typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') return;
    if (window.isSecureContext === false) return;

    const needsPermission = typeof window.DeviceOrientationEvent.requestPermission === 'function';
    this._startListening();
    if (needsPermission) {
      this._showPrompt();
    }
  }

  _startListening() {
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('deviceorientation', this._onOrientation);
    window.addEventListener('orientationchange', this._onReset);
    window.screen?.orientation?.addEventListener?.('change', this._onReset);
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  stop() {
    if (this.listening) {
      this.listening = false;
      window.removeEventListener('deviceorientation', this._onOrientation);
      window.removeEventListener('orientationchange', this._onReset);
      window.screen?.orientation?.removeEventListener?.('change', this._onReset);
      document.removeEventListener('visibilitychange', this._onVisibility);
    }
    this.active = false;
    this.hasReading = false;
    this.hasRef = false;
    this._removePrompt();
  }

  recenter() {
    this.hasRef = false;
  }

  _handleOrientation(e) {
    if (e.beta === null && e.gamma === null) return;

    const alpha = (e.alpha ?? 0) * DEG;
    const beta = (e.beta ?? 0) * DEG;
    const gamma = (e.gamma ?? 0) * DEG;

    this._euler.set(beta, gamma, alpha, 'ZXY');
    this._qDev.setFromEuler(this._euler);
    this._qScr.setFromAxisAngle(Z_AXIS, -screenAngleRad());
    this.qNow.copy(this._qDev).multiply(this._qScr);

    const now = performance.now();
    if (!this.hasRef || (this.lastEventTime > 0 && now - this.lastEventTime > 1000)) {
      this.qRef.copy(this.qNow);
      this.hasRef = true;
    }
    this.lastEventTime = now;
    this.hasReading = true;

    if (!this.active) {
      this.active = true;
      this._removePrompt();
    }
  }

  update(dt) {
    if (!this.active || !this.hasReading || !this.hasRef) return;

    // Gradually adapt the resting posture reference so turning or shifting
    // posture never pegs the parallax against an edge.
    const angle = this.qRef.angleTo(this.qNow);
    const tau = angle > RECENTER_FAST_ANGLE ? RECENTER_TAU_FAST : RECENTER_TAU_SLOW;
    this.qRef.slerp(this.qNow, 1 - Math.exp(-dt / tau));

    // Relative rotation in screen frame: where the screen normal points
    // relative to the resting posture.
    this._qRel.copy(this.qRef).invert().multiply(this.qNow);
    this._normal.copy(SCREEN_NORMAL).applyQuaternion(this._qRel);

    // Negate screen-normal shift so tilting the phone feels like looking
    // through a real 3D window into the meadow.
    const nx = Math.tanh(-this._normal.x / TILT_RANGE_X);
    const ny = Math.tanh(-this._normal.y / TILT_RANGE_Y);

    this.offset.set(nx, ny);
    this.onTilt?.(nx, ny);
  }

  _showPrompt() {
    if (this._promptEl) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'floating-icon-btn gyro-toggle';
    btn.title = 'Enable tilt parallax';
    btn.setAttribute('aria-label', 'Enable tilt parallax');
    btn.append(createTiltIcon());

    // Keep touches on the button from reaching the WebGL canvas underneath.
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      try {
        const res = window.DeviceOrientationEvent.requestPermission();
        if (res && typeof res.then === 'function') {
          res.then((state) => {
            if (state === 'granted') {
              // Re-attach after grant so iOS Safari is guaranteed to start
              // delivering orientation events.
              if (this.listening) {
                window.removeEventListener('deviceorientation', this._onOrientation);
                window.addEventListener('deviceorientation', this._onOrientation);
              } else {
                this._startListening();
              }
              this.recenter();
              this._removePrompt();
            } else {
              this.stop();
            }
          }).catch(() => {
            this.stop();
          });
        } else {
          this._startListening();
          this._removePrompt();
        }
      } catch {
        this.stop();
      }
    });

    getFloatingControls().prepend(btn);
    this._promptEl = btn;
  }

  _removePrompt() {
    const el = this._promptEl;
    if (!el) return;
    this._promptEl = null;
    el.classList.add('is-hidden');
    window.setTimeout(() => el.remove(), 220);
  }
}
