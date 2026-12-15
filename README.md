# Woolgathering

An interactive WebGL2 golden-hour meadow built with Three.js and custom GLSL shaders. Pull pieces off drifting volumetric clouds and drop them onto the hills — each puff condenses into a dense, fluffy fleece and pops out its head and legs to join the flock.

## Run locally

```sh
npm install
npm run dev
```

Open `http://localhost:5280/`.

```sh
npm run build    # production build -> dist/
npm run preview  # preview production build
```

## Project structure

- `index.html` & `src/main.js` — entry point, render loop, and responsive canvas setup
- `src/config.js` — golden-hour lighting, wind, fixed camera + parallax, and quality presets
- `src/world/` — layered analytical heightfield, terrain lighting/AO bake, clumped instanced grass, daisies, sky, and dynamic sheep/cloud shadows
- `src/clouds/` — 3D Perlin-Worley volume noise generator, spring-physics tearable cloud field, and volumetric raymarching renderer (Beer's Law, multi-octave Henyey-Greenstein scattering, directional light marching, IGN dithering)
- `src/sheep/` — shared smooth-minimum implicit body field, single-shell sculpted fleece with layered fur shells, and flock AI with cloud-to-sheep hatch animation
- `src/post/pipeline.js` — HDR render pipeline with depth-aware cloud upsampling, golden-angle circular bokeh depth of field, bloom, and ACES filmic tone mapping
- `src/shaders/` — GLSL3 vertex and fragment shaders
- `scripts/gpu-profile.js` — per-pass GPU cost microbenchmark and A/B harness; eval it in the page of a dev build (see the header comment)
- `docs/` — original prompt brief and reference photography
- `legacy/` — original single-file HTML prototype
