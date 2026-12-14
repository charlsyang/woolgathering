// Hidden-by-default live tuning drawer (press T or open with ?tune=1).
// Supports grouped slider sections and action buttons while keeping the main
// canvas completely unobstructed and text-free until invoked.
export function createTuner(sections, extraActions = []) {
  const panel = document.createElement('aside');
  panel.className = 'tuner';
  panel.hidden = !new URLSearchParams(location.search).has('tune');

  const header = document.createElement('div');
  header.className = 'tuner-head';
  const title = document.createElement('span');
  title.textContent = 'Scene Tuning';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = '×';
  closeBtn.title = 'Close (T)';
  closeBtn.addEventListener('click', () => { panel.hidden = true; });
  header.append(title, closeBtn);
  panel.append(header);

  const inputs = [];
  const defaults = {};

  for (const sec of sections) {
    const secHead = document.createElement('div');
    secHead.className = 'tuner-section';
    secHead.textContent = sec.title;
    panel.append(secHead);

    for (const c of sec.controls) {
      defaults[c.key] = c.get();
      const row = document.createElement('label');
      row.className = 'tuner-row';
      const meta = document.createElement('div');
      meta.className = 'tuner-meta';
      const lbl = document.createElement('span');
      lbl.textContent = c.label;
      const val = document.createElement('span');
      val.className = 'tuner-val';
      val.textContent = c.get().toFixed(2);
      meta.append(lbl, val);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = String(c.min);
      slider.max = String(c.max);
      slider.step = String(c.step);
      slider.value = String(c.get());
      slider.addEventListener('input', () => {
        const v = parseFloat(slider.value);
        c.set(v);
        val.textContent = v.toFixed(2);
      });
      row.append(meta, slider);
      panel.append(row);
      inputs.push({ c, slider, val });
    }
  }

  if (extraActions.length) {
    const extra = document.createElement('div');
    extra.className = 'tuner-actions';
    for (const act of extraActions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = act.label;
      btn.addEventListener('click', act.onClick);
      extra.append(btn);
    }
    panel.append(extra);
  }

  const actions = document.createElement('div');
  actions.className = 'tuner-actions';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Reset';
  resetBtn.addEventListener('click', () => {
    for (const { c, slider, val } of inputs) {
      const v = defaults[c.key];
      c.set(v);
      slider.value = String(v);
      val.textContent = v.toFixed(2);
    }
  });
  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.textContent = 'Copy JSON';
  copyBtn.addEventListener('click', async () => {
    const out = {};
    for (const { c } of inputs) out[c.key] = Number(c.get().toFixed(3));
    try {
      await navigator.clipboard.writeText(JSON.stringify(out, null, 2));
      copyBtn.textContent = 'Copied';
      setTimeout(() => { copyBtn.textContent = 'Copy JSON'; }, 1200);
    } catch {
      console.log(JSON.stringify(out, null, 2));
    }
  });
  actions.append(resetBtn, copyBtn);
  panel.append(actions);

  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.append(panel);

  window.addEventListener('keydown', (e) => {
    if (e.key === 't' || e.key === 'T') {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      panel.hidden = !panel.hidden;
    }
  });

  return panel;
}
