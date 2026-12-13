// Title, sheep count and a progressive hint. Kept deliberately quiet.
export class Hud {
  constructor() {
    this.count = document.getElementById('count');
    this.hint = document.getElementById('hint');
    this.level = 0;
    this.timer = null;
  }

  setCount(n) { this.count.textContent = `${n} sheep`; }

  stage(n) {
    if (n <= this.level) return;
    this.level = n;
    if (n === 1) this.hint.textContent = 'Let go, and watch it fall';
    if (n === 2) {
      this.hint.textContent = 'Every cloud is full of sheep';
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.hint.classList.add('off'), 4500);
    }
  }

  fail() {
    document.getElementById('fallback').hidden = false;
    this.hint.classList.add('off');
  }
}
