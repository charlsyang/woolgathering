// Quick composition probe: prints what each screen row of the fixed camera sees.
import { terrainHeight } from '../src/world/heightfield.js';

const fov = Number(process.argv[2] || 34), pitch = Number(process.argv[3] || 0.6), eye = 1.05;
const camY = terrainHeight(0, 0) + eye;
console.log('ground at camera', terrainHeight(0, 0).toFixed(2), 'eye', camY.toFixed(2));
for (const xs of [-0.8, 0, 0.8]) {
  console.log(`--- screen x ${xs}`);
  for (let row = 0; row <= 20; row++) {
    const v = 1 - row / 10; // +1 top .. -1 bottom
    const a = (pitch + v * fov / 2) * Math.PI / 180;
    const ax = Math.atan(xs * Math.tan(fov / 2 * Math.PI / 180) * 1.78);
    const dx = Math.sin(ax), dz = -Math.cos(ax);
    let t = 0.2, hit = null;
    while (t < 2500) {
      const y = camY + Math.tan(a) * t;
      const x = dx * t, z = dz * t;
      if (y < terrainHeight(x, z)) { hit = { t, x, z, y }; break; }
      t += 0.05 + t * 0.01;
    }
    console.log(`${(v * 100).toFixed(0).padStart(4)}%`, hit ? `dist ${hit.t.toFixed(1).padStart(7)}  z ${hit.z.toFixed(0).padStart(5)}  h ${hit.y.toFixed(1)}` : 'sky');
  }
}
