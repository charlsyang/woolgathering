// Per-pass cost microbenchmark. Eval it in the page of a running dev build:
//
//   const bench = (0, eval)(await (await fetch('/scripts/gpu-profile.js')).text());
//   await bench();                       // every pass, ms per call
//   await bench({ variants: {...} });    // interleaved A/B, see below
//
// Why not frame times: on a shared GPU the rAF interval is dominated by
// queueing behind other clients (a 34x18 pass reads 25 ms), so a 2 ms change is
// invisible. Instead each pass is drawn N times back to back and one pixel is
// read back from its target to wait for the GPU, which spreads the fixed sync
// latency over N draws. Variants are interleaved A B C ... A B C ... and the
// minimum over rounds is the statistic that decides, since contention only adds.
//
// variants: { name: [apply(w), revert(w)] } -> each is timed on every pass in `only`.
async ({ n = 12, rounds = 7, only = null, variants = null, dpr = 1.5 } = {}) => {
  const w = window.__wool;
  w.hold();
  w.setDpr(dpr);
  w.step(1 / 60); // fills every intermediate target with a real frame
  const { pipeline: p, renderer: r, cloudRenderer: cr, shadows } = w;
  const scene = w.flock.group.parent;
  const buf = new Uint16Array(4);
  const read = (rt) => r.readRenderTargetPixels(rt, 0, 0, 1, 1, buf);

  const passes = {
    shadows: { rt: shadows.target, draw: () => shadows.pass.render(r, shadows.target) },
    scene: { rt: p.sceneRT, draw: () => { r.setRenderTarget(p.sceneRT); r.clear(); r.render(scene, w.camera); } },
    clouds: { rt: cr.target, draw: () => cr.render(r, w.camera, p.sceneRT.depthTexture) },
    composite: { rt: p.compRT, draw: () => p.composite.render(r, p.compRT) },
    bokeh: { rt: p.dofRT, draw: () => p.bokeh.render(r, p.dofRT) },
    bloomDown0: { rt: p.bloomRTs[0], draw: () => p.bloomDown.render(r, p.bloomRTs[0]) },
    final: { rt: p.bloomUpRTs[0], draw: () => {} }, // final writes the canvas; timed below via a copy
  };
  delete passes.final;
  const names = only ?? Object.keys(passes);

  const time = (pass) => {
    read(pass.rt);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) pass.draw();
    read(pass.rt);
    return (performance.now() - t0) / n;
  };

  const V = { base: [() => {}, () => {}], ...(variants ?? {}) };
  const out = {};
  for (const name of names) {
    const pass = passes[name];
    for (const k in V) { V[k][0](w); time({ ...pass, draw: pass.draw }); V[k][1](w); } // warm each program
    const res = Object.fromEntries(Object.keys(V).map((k) => [k, []]));
    for (let i = 0; i < rounds; i++) for (const k in V) { V[k][0](w); res[k].push(time(pass)); V[k][1](w); }
    out[name] = Object.fromEntries(Object.entries(res).map(([k, a]) => [k, { min: +Math.min(...a).toFixed(2), med: +[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(2), max: +Math.max(...a).toFixed(2) }]));
  }
  const c = r.getContext().canvas;
  return { canvas: `${c.width}x${c.height}`, dpr: r.getPixelRatio(), msPerCall: out };
}
