// Minimal floating sound toggle in the bottom-right corner.
// Stays out of the way of the golden-hour meadow while giving instant mute/unmute
// control (and keyboard shortcut M).

import { createElement, Volume2, VolumeX } from 'lucide';
import { getFloatingControls } from './floatingControls.js';

const ICON_ATTRS = {
  width: 18,
  height: 18,
  'stroke-width': 1.8,
  'aria-hidden': 'true',
};

export function createSoundToggle(audio) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'floating-icon-btn sound-toggle';
  btn.title = 'Toggle sound (M)';

  const iconOn = createElement(Volume2, ICON_ATTRS);
  const iconOff = createElement(VolumeX, ICON_ATTRS);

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
    icon.replaceChildren(on ? iconOn : iconOff);
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Mute sound' : 'Enable sound');
  });

  getFloatingControls().append(btn);
  return btn;
}
