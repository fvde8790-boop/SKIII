// 키보드 + 터치 입력
// 지상: ←→ 조향 / ↓ 웅크리기(가속) / Space 점프 / Shift 부스트
// 공중: ←→ 스핀 / ↑↓ 플립 / Space(누르고 있기) 그랩

export class Input {
  constructor() {
    this.keys = new Set();
    this.jumpBuf = 0;
    this.enabled = true;
    this.onPause = null;
    const MAP = {
      ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
      ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
      Space: 'jump', ShiftLeft: 'boost', ShiftRight: 'boost', KeyB: 'boost',
    };
    window.addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === 'Escape' && !e.repeat) { this.onPause?.(); return; }
      const k = MAP[e.code];
      if (!k) return;
      e.preventDefault();
      if (k === 'jump' && !this.keys.has('jump')) this.jumpBuf = 0.18;
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => { const k = MAP[e.code]; if (k) this.keys.delete(k); });
    window.addEventListener('blur', () => this.keys.clear());

    // 터치 버튼: [data-key]
    document.querySelectorAll('[data-key]').forEach((el) => {
      const k = el.dataset.key;
      const down = (e) => { e.preventDefault(); if (k === 'jump' && !this.keys.has('jump')) this.jumpBuf = 0.18; this.keys.add(k); el.classList.add('on'); };
      const up = (e) => { e.preventDefault(); this.keys.delete(k); el.classList.remove('on'); };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  read(dt) {
    if (!this.enabled) { this.jumpBuf = 0; return { steer: 0, tuck: false, boost: false, jump: false, spin: 0, flip: 0, grab: false }; }
    const K = this.keys;
    const steer = (K.has('right') ? 1 : 0) - (K.has('left') ? 1 : 0);
    const flip = (K.has('up') ? 1 : 0) - (K.has('down') ? 1 : 0);
    const jump = this.jumpBuf > 0;
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    return { steer, spin: steer, flip, tuck: K.has('down'), boost: K.has('boost'), jump, grab: K.has('jump') };
  }

  clear() { this.keys.clear(); this.jumpBuf = 0; document.querySelectorAll('[data-key].on').forEach((e) => e.classList.remove('on')); }
}
