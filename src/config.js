import * as THREE from 'three';

const deg = THREE.MathUtils.degToRad;

// Low golden-hour sun, off to the right and slightly ahead of the camera,
// so grass glows from behind and the hills throw long shadows.
const SUN_ELEVATION = deg(10.5);
const SUN_AZIMUTH = deg(64); // measured from the view direction (-z) toward +x
export const SUN_DIR = new THREE.Vector3(
  Math.cos(SUN_ELEVATION) * Math.sin(SUN_AZIMUTH),
  Math.sin(SUN_ELEVATION),
  -Math.cos(SUN_ELEVATION) * Math.cos(SUN_AZIMUTH),
).normalize();

// Linear HDR colours. The final pass tone-maps.
export const SUN_COLOR = new THREE.Vector3(1.0, 0.72, 0.46).multiplyScalar(3.4);
export const SKY_AMBIENT = new THREE.Vector3(0.36, 0.44, 0.72).multiplyScalar(0.62);
export const GROUND_BOUNCE = new THREE.Vector3(0.36, 0.42, 0.16).multiplyScalar(0.35);

// Wind blows right to left and a little toward the camera, so gust fronts
// sweep across the frame.
export const WIND_DIR = new THREE.Vector2(-0.88, 0.47).normalize();

export const CAMERA = {
  fov: 34,
  near: 0.1,
  far: 4000,
  eyeHeight: 1.05,
  pitch: deg(0.6),
  focusDistance: 24,
  // Thin-lens style blur: CoC (px at 1080p) = aperture * |1 - focus / depth|
  aperture: 3.6,
  maxCoc: 15,
  parallax: new THREE.Vector2(0.55, 0.22),
};

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

export const QUALITY = coarse
  ? { grass: 140000, msaa: 0, cloudSteps: 34, lightSteps: 4, cloudScale: 0.5, maxDpr: 1.5, shells: 4 }
  : { grass: 280000, msaa: 4, cloudSteps: 42, lightSteps: 5, cloudScale: 0.5, maxDpr: 1.5, shells: 7 };

export const IS_COARSE = coarse;
