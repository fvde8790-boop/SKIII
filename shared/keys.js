// 키 설정: 액션 목록과 기본 키 (서버는 저장값 검증, 클라이언트는 입력/설정 화면에서 사용)
export const ACTIONS = [
  { id: 'left',       label: '왼쪽',            hint: '조향 · 공중 스핀' },
  { id: 'right',      label: '오른쪽',          hint: '조향 · 공중 스핀' },
  { id: 'up',         label: '위',              hint: '공중 앞 플립' },
  { id: 'down',       label: '아래',            hint: '웅크리기(가속) · 공중 뒤 플립' },
  { id: 'jump',       label: '점프 / 그랩',     hint: '누르면 점프, 공중에서 누르고 있으면 그랩' },
  { id: 'boost',      label: '부스트',          hint: '게이지 사용' },
  { id: 'pause',      label: '일시정지',        hint: '' },
  { id: 'fullscreen', label: '전체화면',        hint: '' },
];
export const ACTION_IDS = ACTIONS.map((a) => a.id);

export const DEFAULT_KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  jump: ['Space', ''],
  boost: ['ShiftLeft', 'KeyB'],
  pause: ['Escape', 'KeyP'],
  fullscreen: ['KeyF', ''],
};

const CODE_RE = /^[A-Za-z0-9]{1,24}$/;

// 저장/로드된 키 설정을 안전한 형태로 정리 (알 수 없는 액션/이상한 값은 버리고 기본값으로)
export function sanitizeKeys(raw) {
  const out = {};
  for (const id of ACTION_IDS) {
    const arr = Array.isArray(raw?.[id]) ? raw[id] : DEFAULT_KEYS[id];
    out[id] = [0, 1].map((i) => (typeof arr[i] === 'string' && CODE_RE.test(arr[i]) ? arr[i] : ''));
  }
  // 같은 키가 두 액션에 걸려 있으면 뒤쪽을 비운다
  const seen = new Set();
  for (const id of ACTION_IDS) {
    out[id] = out[id].map((c) => { if (!c) return ''; if (seen.has(c)) return ''; seen.add(c); return c; });
  }
  return out;
}
