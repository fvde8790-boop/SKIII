// 캐릭터 / 보드 스킨 데이터 (서버는 id 검증에, 클라이언트는 모델 생성에 사용)

export const CHARS = [
  { id: 'rookie',  name: '루키 스키어',  jacket: '#e84a5f', pants: '#2b3a67', skin: '#f1c6a0', hat: 'beanie',  hatColor: '#ffd166', goggle: '#1b1f3b', scarf: '#ffd166' },
  { id: 'bear',    name: '곰돌이',       jacket: '#8a5a3c', pants: '#4a3426', skin: '#c89468', hat: 'bear',    hatColor: '#6b4429', goggle: '#222222', scarf: '#f4e3c3' },
  { id: 'fox',     name: '여우',         jacket: '#ff8a3d', pants: '#fff3e6', skin: '#ffd9b8', hat: 'fox',     hatColor: '#ff7a1f', goggle: '#2a2a2a', scarf: '#ffffff' },
  { id: 'bunny',   name: '토끼',         jacket: '#ffb3d1', pants: '#ffffff', skin: '#ffe0cc', hat: 'bunny',   hatColor: '#ffffff', goggle: '#ff5c9a', scarf: '#ff9ec6' },
  { id: 'penguin', name: '펭귄',         jacket: '#1d2433', pants: '#1d2433', skin: '#f2f2f2', hat: 'penguin', hatColor: '#1d2433', goggle: '#ffa31a', scarf: '#ffa31a' },
  { id: 'astro',   name: '우주비행사',   jacket: '#f2f4f8', pants: '#dfe4ee', skin: '#f1c6a0', hat: 'astro',   hatColor: '#9be7ff', goggle: '#ffffff', scarf: '#ff4d4d' },
  { id: 'ninja',   name: '닌자',         jacket: '#242b45', pants: '#242b45', skin: '#e8bd98', hat: 'ninja',   hatColor: '#1a1f33', goggle: '#e33',    scarf: '#e63946' },
  { id: 'neon',    name: '네온 라이더',  jacket: '#7b2cff', pants: '#16f4d0', skin: '#f1c6a0', hat: 'visor',   hatColor: '#ff2bd6', goggle: '#16f4d0', scarf: '#16f4d0' },
];

export const BOARDS = [
  { id: 'classic', name: '클래식 레드',   a: '#e63946', b: '#ffffff', pattern: 'stripe',  trail: '#ffd9d9' },
  { id: 'ice',     name: '아이스 블루',   a: '#2ec4ff', b: '#e8fbff', pattern: 'gradient', trail: '#bdf1ff' },
  { id: 'flame',   name: '불꽃',          a: '#ff4d1a', b: '#ffd000', pattern: 'flame',   trail: '#ffb347' },
  { id: 'galaxy',  name: '은하수',        a: '#2a1a6e', b: '#b388ff', pattern: 'stars',   trail: '#c9a8ff' },
  { id: 'gold',    name: '골드 러시',     a: '#e0a800', b: '#fff2a8', pattern: 'gradient', trail: '#ffe680' },
  { id: 'rainbow', name: '레인보우',      a: '#ff4d6d', b: '#4dd2ff', pattern: 'rainbow', trail: '#ffffff' },
  { id: 'sakura',  name: '벚꽃',          a: '#ffc2d9', b: '#ff7ab0', pattern: 'petals',  trail: '#ffd6e8' },
  { id: 'carbon',  name: '카본 네온',     a: '#15171c', b: '#3dff8b', pattern: 'lines',   trail: '#7dffb8' },
];

export const CHAR_IDS = CHARS.map((c) => c.id);
export const BOARD_IDS = BOARDS.map((b) => b.id);
export const charById = (id) => CHARS.find((c) => c.id === id) || CHARS[0];
export const boardById = (id) => BOARDS.find((b) => b.id === id) || BOARDS[0];
