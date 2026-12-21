// html.rot(가로 고정용 90° CSS 회전) 상태의 터치 스크롤 보정
//  - iOS Safari 는 transform: rotate(90deg) 가 걸린 조상 안의 overflow 스크롤에서
//    터치 축이 꼬이거나 스크롤이 막히는 경우가 있다.
//  - 그래서 회전 상태에서는 네이티브 패닝을 끄고(style.css: html.rot .screen { touch-action:none }),
//    손가락의 '논리 Y축' 이동량(toLogical 기준 dy)만큼 세로 스크롤 컨테이너의 scrollTop 을 직접 움직인다.
//  - 버튼은 살짝 움직임이 임계값을 넘을 때만 스크롤로 판정하므로 탭(클릭)은 그대로 동작하고,
//    인풋/셀렉트/텍스트영역/슬라이더(range)에서 시작한 터치는 건드리지 않는다.
import { toLogical } from './viewport.js';

export const DRAG_SLOP = 6;   // 논리 px: 이 이상 움직여야 스크롤 제스처로 판정

const INTERACTIVE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const NO_SCROLL_ZONE = '#touch.editing, #touch-edit';

// 스크롤 컨테이너의 scrollTop 을 논리 dy(손가락 이동량)만큼 옮긴 값을 계산
export function dragScrollTop(startTop, dy, max) {
  return Math.max(0, Math.min(Math.max(0, max), startTop - dy));
}

export function isScrollableY(el, win = globalThis) {
  if (!el || el.nodeType !== 1) return false;
  const st = win.getComputedStyle(el);
  if (!/(auto|scroll)/.test(st.overflowY)) return false;
  return el.scrollHeight > el.clientHeight + 1;
}

// target 에서 위로 올라가며 세로 스크롤 가능한 조상을 찾는다.
// dir: +1 = 아래로 더 스크롤(scrollTop 증가)할 수 있어야 함, -1 = 위로, 0 = 방향 무관
export function findScrollContainer(target, dir = 0, startEl = target) {
  let el = startEl;
  let fallback = null;
  while (el && el.nodeType === 1) {
    if (isScrollableY(el)) {
      const max = el.scrollHeight - el.clientHeight;
      if (dir > 0 && el.scrollTop < max - 0.5) return el;
      if (dir < 0 && el.scrollTop > 0.5) return el;
      if (!fallback) fallback = el;
    }
    el = el.parentElement;
  }
  return fallback;
}

export function installTouchScroll(doc = document) {
  const win = doc.defaultView;
  if (!win) return () => {};

  let active = null;
  let raf = 0;
  let guardCleanup = null;

  const isRot = () => doc.documentElement.classList.contains('rot');
  const now = () => win.performance.now();
  const logical = (cx, cy) => toLogical(cx, cy, win.innerWidth, true);

  const stopMomentum = () => { if (raf) { win.cancelAnimationFrame(raf); raf = 0; } };

  // 손을 뗀 뒤 관성 스크롤 (논리 px/ms 속도)
  const momentum = (scroller, v) => {
    let last = now();
    const step = (t) => {
      raf = 0;
      if (!scroller.isConnected) return;
      const dt = Math.max(0, Math.min(32, t - last)); last = t;
      if (Math.abs(v) < 0.02) return;
      const max = scroller.scrollHeight - scroller.clientHeight;
      scroller.scrollTop = dragScrollTop(scroller.scrollTop, v * dt, max);
      v *= Math.pow(0.94, dt / 16.7);
      raf = win.requestAnimationFrame(step);
    };
    raf = win.requestAnimationFrame(step);
  };

  // 스크롤 제스처 뒤에 따라오는 클릭(버튼 오작동) 한 번 억제
  const suppressNextClick = () => {
    if (guardCleanup) guardCleanup();
    const guard = (e) => { e.preventDefault(); e.stopPropagation(); cleanup(); };
    const timer = win.setTimeout(cleanup, 400);
    function cleanup() {
      win.clearTimeout(timer);
      doc.removeEventListener('click', guard, true);
      guardCleanup = null;
    }
    guardCleanup = cleanup;
    doc.addEventListener('click', guard, true);
  };

  const onStart = (e) => {
    stopMomentum();
    active = null;
    if (!isRot()) return;
    if (!e.touches || e.touches.length !== 1) return;
    const target = e.target;
    if (!target || target.nodeType !== 1) return;
    if (target.closest(INTERACTIVE) || target.closest(NO_SCROLL_ZONE)) return;
    const t = e.touches[0];
    const p = logical(t.clientX, t.clientY);
    active = {
      id: t.identifier, target,
      startX: p.x, startY: p.y,
      scroller: null, startTop: 0,
      lastY: p.y, lastT: now(), vel: 0, dragging: false,
    };
  };

  const onMove = (e) => {
    if (!active) return;
    if (!isRot()) { active = null; return; }
    let t = null;
    for (let i = 0; i < e.touches.length; i++) if (e.touches[i].identifier === active.id) { t = e.touches[i]; break; }
    if (!t) return;
    const p = logical(t.clientX, t.clientY);
    const dy = p.y - active.startY;

    if (!active.dragging) {
      if (Math.abs(dy) < DRAG_SLOP) return;
      // 손가락을 위로 올리면(dy<0) 화면을 아래로 → scrollTop 증가
      const dir = dy < 0 ? 1 : -1;
      const scroller = findScrollContainer(active.target, dir);
      if (!scroller) return;
      active.scroller = scroller;
      active.startTop = scroller.scrollTop;
      active.startY = p.y;          // 임계값을 넘은 지점을 새 기준으로 (튀지 않게)
      active.lastY = p.y;
      active.lastT = now();
      active.dragging = true;
    }

    // 회전 상태에서 네이티브 스크롤(축 어긋남)이 같이 일어나지 않도록 차단
    if (e.cancelable) e.preventDefault();

    const sc = active.scroller;
    const max = sc.scrollHeight - sc.clientHeight;
    const raw = active.startTop - (p.y - active.startY);
    const next = dragScrollTop(active.startTop, p.y - active.startY, max);
    // 경계에 닿았는데 계속 같은 방향으로 끌면 바깥 스크롤 컨테이너로 넘김
    if ((raw < 0 && sc.scrollTop <= 0.5) || (raw > max && sc.scrollTop >= max - 0.5)) {
      const dir = p.y < active.startY ? 1 : -1;   // 손가락을 위로 → scrollTop 증가 방향
      const outer = findScrollContainer(active.target, dir, sc.parentElement);
      if (outer && outer !== sc) {
        active.scroller = outer;
        active.startTop = outer.scrollTop;
        active.startY = p.y;
        active.lastY = p.y;
        active.lastT = now();
        active.vel = 0;
        return;
      }
    }
    sc.scrollTop = next;

    const tNow = now();
    const dt = Math.max(1, tNow - active.lastT);
    active.vel = (p.y - active.lastY) / dt;   // 논리 px/ms
    active.lastY = p.y; active.lastT = tNow;
  };

  const onEnd = () => {
    if (!active) return;
    const a = active; active = null;
    if (!a.dragging) return;
    suppressNextClick();
    if (a.scroller && Math.abs(a.vel) > 0.05) momentum(a.scroller, a.vel);
  };

  doc.addEventListener('touchstart', onStart, { passive: true });
  doc.addEventListener('touchmove', onMove, { passive: false });
  doc.addEventListener('touchend', onEnd, { passive: true });
  doc.addEventListener('touchcancel', onEnd, { passive: true });

  return () => {
    stopMomentum();
    active = null;
    if (guardCleanup) guardCleanup();
    doc.removeEventListener('touchstart', onStart);
    doc.removeEventListener('touchmove', onMove);
    doc.removeEventListener('touchend', onEnd);
    doc.removeEventListener('touchcancel', onEnd);
  };
}
