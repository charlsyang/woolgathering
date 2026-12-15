// Minimal floating sound toggle in the bottom-right corner.
// Stays out of the way of the golden-hour meadow while giving instant mute/unmute
// control (and keyboard shortcut M).

const ICON_ON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const ICON_OFF = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

export function createSoundToggle(audio) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sound-toggle';
  btn.title = 'Toggle sound (M)';

  const icon = document.createElement('span');
  icon.className = 'sound-toggle-icon';

  btn.append(icon);

  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.toggleMute();
  });

  audio.onStateChange(({ ready, active }) => {
    const on = ready && active;
    icon.innerHTML = on ? ICON_ON : ICON_OFF;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Mute sound' : 'Enable sound');
  });

  document.body.append(btn);
  return btn;
}
