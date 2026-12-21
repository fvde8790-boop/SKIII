// 터치 버튼 배치 적용 + 편집 모드(끌어서 이동, 크기/투명도)
import { TOUCH_BUTTONS, sanitizeTouch } from '/shared/touch.js';
import { logicalPoint, viewSize } from './viewport.js';

const $ = (s) => document.querySelector(s);

export function applyTouch(layout) {
  const root = $('#touch');
  root.style.setProperty('--ts', layout.scale);
  root.style.setProperty('--to', layout.opacity);
  for (const k of TOUCH_BUTTONS) {
    const b = root.querySelector(`[data-key="${k}"]`); if (!b) continue;
    b.style.setProperty('--x', layout.pos[k][0]); b.style.setProperty('--y', layout.pos[k][1]);
  }
}

// layout을 직접 수정하며 onChange(layout)로 알림, 완료하면 onDone() 호출
export function editTouch(layout, { onChange, onDone }) {
  const root = $('#touch'), bar = $('#touch-edit');
  root.classList.remove('hidden'); root.classList.add('editing'); bar.classList.remove('hidden');
  const sc = $('#te-scale'), op = $('#te-op');
  const sync = () => { sc.value = layout.scale; op.value = layout.opacity; applyTouch(layout); };
  sync();
  const cleanups = [];
  const on = (el, ev, fn) => { el.addEventListener(ev, fn); cleanups.push(() => el.removeEventListener(ev, fn)); };

  root.querySelectorAll('[data-key]').forEach((b) => {
    const k = b.dataset.key;
    on(b, 'pointerdown', (e) => {
      e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('drag');
      const mv = (ev) => {
        // 세로 회전 상태에서도 #app 논리 좌표로 변환해 위치가 어긋나지 않도록
        const p = logicalPoint(ev.clientX, ev.clientY);
        const { w, h } = viewSize();
        layout.pos[k] = [Math.min(0.96, Math.max(0.04, p.x / w)), Math.min(0.94, Math.max(0.06, p.y / h))];
        applyTouch(layout);
      };
      const up = () => { b.classList.remove('drag'); b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); onChange(layout); };
      b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    });
  });
  on(sc, 'input', () => { layout.scale = +sc.value; applyTouch(layout); });
  on(sc, 'change', () => onChange(layout));
  on(op, 'input', () => { layout.opacity = +op.value; applyTouch(layout); });
  on(op, 'change', () => onChange(layout));
  on($('#te-reset'), 'click', () => { Object.assign(layout, sanitizeTouch(null)); sync(); onChange(layout); });
  on($('#te-done'), 'click', () => {
    cleanups.forEach((f) => f());
    root.classList.remove('editing'); bar.classList.add('hidden');
    onDone();
  });
}
