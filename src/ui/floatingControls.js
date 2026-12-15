// Shared bottom-right stack for minimal floating icon controls
// (e.g. mobile gyro prompt stacked above the sound toggle).

let container = null;

export function getFloatingControls() {
  if (container && container.isConnected) return container;
  container = document.createElement('div');
  container.className = 'floating-controls';
  document.body.append(container);
  return container;
}
