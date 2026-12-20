// 키보드 + 터치 입력 (키 재설정 지원)
// 지상: 좌우 조향 / 아래 웅크리기(가속) / 점프 / 부스트
// 공중: 좌우 스핀 / 위아래 플립 / 점프키 누르고 있기 = 그랩
import { DEFAULT_KEYS, sanitizeKeys } from '/shared/keys.js';

const NAMES = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', AltRight: 'R-Alt', Escape: 'Esc', Enter: 'Enter', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', CapsLock: 'Caps', Tab: 'Tab' };
export function keyLabel(code) {
  if (!code) return '—';
  if (NAMES[code]) return NAMES[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return 'Num' + code.slice(6);
  return code;
}

export class Input {
  constructor(binds) {
    this.keys = new Set();
    this.jumpBuf = 0;
    this.enabled = true;
    this.onPause = null;
    this.onFullscreen = null;
    this.capturing = null;
    this.setBinds(binds || DEFAULT_KEYS);

    window.addEventListener('keydown', (e) => {
      if (this.capturing) { e.preventDefault(); if (!e.repeat) { const cb = this.capturing; this.capturing = null; cb(e.code); } return; }
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const k = this.map[e.code];
      if (!k) return;
      if (k === 'pause') { e.preventDefault(); if (!e.repeat) this.onPause?.(); return; }
      if (k === 'fullscreen') { e.preventDefault(); if (!e.repeat) this.onFullscreen?.(); return; }
      e.preventDefault();
      if (k === 'jump' && !this.keys.has('jump')) this.jumpBuf = 0.18;
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => { const k = this.map[e.code]; if (k) this.keys.delete(k); });
    window.addEventListener('blur', () => this.keys.clear());

    // 터치 버튼: [data-key] (액션 이름으로 바로 연결)
    document.querySelectorAll('[data-key]').forEach((el) => {
      const k = el.dataset.key;
      const down = (e) => { e.preventDefault(); if (this.editing) return; if (k === 'jump' && !this.keys.has('jump')) this.jumpBuf = 0.18; this.keys.add(k); el.classList.add('on'); };
      const up = (e) => { e.preventDefault(); if (this.editing) return; this.keys.delete(k); el.classList.remove('on'); };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  setBinds(b) {
    this.binds = sanitizeKeys(b);
    this.map = {};
    for (const [act, codes] of Object.entries(this.binds)) {
      for (const c of codes) {
        if (!c) continue;
        this.map[c] = act;
        if (c === 'ShiftLeft') this.map.ShiftRight = act;      // Shift는 좌우 둘 다 허용
      }
    }
    this.keys.clear();
  }
  // 다음에 누른 키 하나를 cb(code)로 넘김
  capture(cb) { this.capturing = cb; }
  cancelCapture() { this.capturing = null; }
  label(act) { return this.binds[act].filter(Boolean).map(keyLabel).join(' / ') || '—'; }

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
