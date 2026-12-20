// 모바일 터치 버튼 배치: 위치는 화면 비율(0~1, 버튼 중심), 크기/투명도는 전체 공통
export const TOUCH_BUTTONS = ['left', 'right', 'up', 'down', 'boost', 'jump'];
export const DEFAULT_TOUCH = {
  scale: 1, opacity: 0.6,
  pos: {
    left: [0.08, 0.80], right: [0.2, 0.80],
    up: [0.64, 0.68], down: [0.64, 0.88], boost: [0.76, 0.86], jump: [0.9, 0.78],
  },
};
const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
export function sanitizeTouch(raw) {
  const out = { scale: num(raw?.scale, 0.6, 1.6, 1), opacity: num(raw?.opacity, 0.2, 1, 0.6), pos: {} };
  for (const k of TOUCH_BUTTONS) {
    const p = raw?.pos?.[k], d = DEFAULT_TOUCH.pos[k];
    out.pos[k] = [num(p?.[0], 0.04, 0.96, d[0]), num(p?.[1], 0.06, 0.94, d[1])].map((x) => Math.round(x * 1000) / 1000);
  }
  return out;
}
