// 가로 화면 고정 지원
//  - PWA/Android 등: manifest orientation + screen.orientation.lock('landscape')
//  - iOS Safari 처럼 lock 을 막는 브라우저: 세로 상태일 때 #app 을 90° 회전해
//    세로로 들고 있어도 즉시 가로 레이아웃으로 꽉 차게 표시한다.
//    (CSS: html.rot #app { transform: translate(var(--pw), 0) rotate(90deg) })

export function isTouchCapable() {
  try {
    return matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0 || ('ontouchstart' in window);
  } catch { return false; }
}

// 순수 계산(테스트용): 물리 뷰포트 (w,h) 와 터치 여부로 회전/논리 크기 결정
export function computeViewport(w, h, touch) {
  const rotated = !!touch && h > w;
  return { rotated, w: rotated ? h : w, h: rotated ? w : h, physW: w, physH: h };
}

// 물리 pointer 좌표(viewport 기준) → #app 논리 좌표(CSS px)
// 세로 회전 상태의 #app: translate(physW, 0) rotate(90deg) => (x, y) -> (physW - y, x)
// 따라서 역변환은 localX = clientY, localY = physW - clientX
export function toLogical(clientX, clientY, physW, rotated) {
  return rotated ? { x: clientY, y: physW - clientX } : { x: clientX, y: clientY };
}

export function viewSize() {
  const c = computeViewport(innerWidth, innerHeight, isTouchCapable());
  return { w: c.w, h: c.h };
}

export function isRotated() {
  return computeViewport(innerWidth, innerHeight, isTouchCapable()).rotated;
}

export function logicalPoint(clientX, clientY, physW = innerWidth) {
  return toLogical(clientX, clientY, physW, isRotated());
}

// html 클래스(회전/논리 브레이크포인트)와 #app 크기 변수를 갱신
export function applyViewport() {
  const c = computeViewport(innerWidth, innerHeight, isTouchCapable());
  const root = document.documentElement;
  root.classList.toggle('rot', c.rotated);
  root.style.setProperty('--lw', c.w + 'px');
  root.style.setProperty('--lh', c.h + 'px');
  root.style.setProperty('--pw', innerWidth + 'px');
  root.classList.toggle('bp-w860', c.w <= 860);
  root.classList.toggle('bp-w640', c.w <= 640);
  root.classList.toggle('bp-w520', c.w <= 520);
  root.classList.toggle('bp-h520', c.h <= 520);
  return c;
}

// 지원 브라우저/PWA 에서 OS 레벨 가로 고정 시도 (실패해도 무시)
export function lockLandscape() {
  try {
    const o = screen.orientation;
    if (o && typeof o.lock === 'function') {
      const p = o.lock('landscape');
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch {}
}
