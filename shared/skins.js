// 캐릭터 / 보드 스킨 데이터 (서버는 id·가격·소유 검증에, 클라이언트는 모델 생성과 상점에 사용)
// price 0 = 기본 제공(무료). rarity: common / rare / epic / legendary

export const RARITY = {
  common:    { name: '일반',   color: '#9bb0c9' },
  rare:      { name: '희귀',   color: '#4de1ff' },
  epic:      { name: '영웅',   color: '#b388ff' },
  legendary: { name: '전설',   color: '#ffd23f' },
};

export const CHARS = [
  { id: 'rookie',  name: '루키 스키어',  price: 0,    rarity: 'common',    jacket: '#e84a5f', pants: '#2b3a67', skin: '#f1c6a0', hat: 'beanie',  hatColor: '#ffd166', goggle: '#1b1f3b', scarf: '#ffd166' },
  { id: 'bear',    name: '곰돌이',       price: 0,    rarity: 'common',    jacket: '#8a5a3c', pants: '#4a3426', skin: '#c89468', hat: 'bear',    hatColor: '#6b4429', goggle: '#222222', scarf: '#f4e3c3' },
  { id: 'fox',     name: '여우',         price: 400,  rarity: 'common',    jacket: '#ff8a3d', pants: '#fff3e6', skin: '#ffd9b8', hat: 'fox',     hatColor: '#ff7a1f', goggle: '#2a2a2a', scarf: '#ffffff' },
  { id: 'bunny',   name: '토끼',         price: 400,  rarity: 'common',    jacket: '#ffb3d1', pants: '#ffffff', skin: '#ffe0cc', hat: 'bunny',   hatColor: '#ffffff', goggle: '#ff5c9a', scarf: '#ff9ec6' },
  { id: 'penguin', name: '펭귄',         price: 400,  rarity: 'common',    jacket: '#1d2433', pants: '#1d2433', skin: '#f2f2f2', hat: 'penguin', hatColor: '#1d2433', goggle: '#ffa31a', scarf: '#ffa31a' },
  { id: 'astro',   name: '우주비행사',   price: 900,  rarity: 'rare',      jacket: '#f2f4f8', pants: '#dfe4ee', skin: '#f1c6a0', hat: 'astro',   hatColor: '#9be7ff', goggle: '#ffffff', scarf: '#ff4d4d' },
  { id: 'ninja',   name: '닌자',         price: 900,  rarity: 'rare',      jacket: '#242b45', pants: '#242b45', skin: '#e8bd98', hat: 'ninja',   hatColor: '#1a1f33', goggle: '#e33',    scarf: '#e63946' },
  { id: 'neon',    name: '네온 라이더',  price: 1800, rarity: 'epic',      jacket: '#7b2cff', pants: '#16f4d0', skin: '#f1c6a0', hat: 'visor',   hatColor: '#ff2bd6', goggle: '#16f4d0', scarf: '#16f4d0' },
  { id: 'robot',   name: '로봇',         price: 1800, rarity: 'epic',      jacket: '#9aa7bd', pants: '#566178', skin: '#cfd8e6', hat: 'robot',   hatColor: '#ff5c5c', goggle: '#00f0ff', scarf: '#ffd23f' },
  { id: 'king',    name: '눈의 왕',      price: 1800, rarity: 'epic',      jacket: '#7b1fa2', pants: '#3a1450', skin: '#f1c6a0', hat: 'crown',   hatColor: '#ffd23f', goggle: '#111111', scarf: '#ffffff' },
  { id: 'dragon',  name: '설원의 용',    price: 3500, rarity: 'legendary', jacket: '#2fa864', pants: '#1d5a3c', skin: '#f1c6a0', hat: 'dragon',  hatColor: '#1f8a50', goggle: '#ffb000', scarf: '#ff5c3a' },
];

// fx: 'rainbow' = 트레일 색이 무지개로 흐름
export const BOARDS = [
  { id: 'classic', name: '클래식 레드',   price: 0,    rarity: 'common',    a: '#e63946', b: '#ffffff', pattern: 'stripe',   trail: '#ffd9d9' },
  { id: 'ice',     name: '아이스 블루',   price: 0,    rarity: 'common',    a: '#2ec4ff', b: '#e8fbff', pattern: 'gradient', trail: '#bdf1ff' },
  { id: 'flame',   name: '불꽃',          price: 400,  rarity: 'common',    a: '#ff4d1a', b: '#ffd000', pattern: 'flame',    trail: '#ffb347' },
  { id: 'sakura',  name: '벚꽃',          price: 400,  rarity: 'common',    a: '#ffc2d9', b: '#ff7ab0', pattern: 'petals',   trail: '#ffd6e8' },
  { id: 'gold',    name: '골드 러시',     price: 900,  rarity: 'rare',      a: '#e0a800', b: '#fff2a8', pattern: 'gradient', trail: '#ffe680' },
  { id: 'carbon',  name: '카본 네온',     price: 900,  rarity: 'rare',      a: '#15171c', b: '#3dff8b', pattern: 'lines',    trail: '#7dffb8' },
  { id: 'ocean',   name: '딥 오션',       price: 900,  rarity: 'rare',      a: '#0a4d8c', b: '#4de1ff', pattern: 'waves',    trail: '#6ae8ff' },
  { id: 'galaxy',  name: '은하수',        price: 1800, rarity: 'epic',      a: '#2a1a6e', b: '#b388ff', pattern: 'stars',    trail: '#c9a8ff' },
  { id: 'lava',    name: '용암',          price: 1800, rarity: 'epic',      a: '#1a0a0a', b: '#ff5a1f', pattern: 'cracks',   trail: '#ff7a3a' },
  { id: 'cyber',   name: '사이버 그리드', price: 1800, rarity: 'epic',      a: '#0a0f24', b: '#ff2bd6', pattern: 'grid',     trail: '#ff2bd6' },
  { id: 'rainbow', name: '레인보우',      price: 3500, rarity: 'legendary', a: '#ff4d6d', b: '#4dd2ff', pattern: 'rainbow',  trail: '#ffffff', fx: 'rainbow' },
];

export const CHAR_IDS = CHARS.map((c) => c.id);
export const BOARD_IDS = BOARDS.map((b) => b.id);
export const GEAR_IDS = ['board', 'ski'];
export const charById = (id) => CHARS.find((c) => c.id === id) || CHARS[0];
export const boardById = (id) => BOARDS.find((b) => b.id === id) || BOARDS[0];

export const FREE_CHARS = CHARS.filter((c) => c.price === 0).map((c) => c.id);
export const FREE_BOARDS = BOARDS.filter((b) => b.price === 0).map((b) => b.id);

// kind: 'char' | 'board'
export const skinList = (kind) => (kind === 'char' ? CHARS : kind === 'board' ? BOARDS : null);
export const skinById = (kind, id) => skinList(kind)?.find((s) => s.id === id) || null;
export const isFree = (kind, id) => { const s = skinById(kind, id); return !!s && s.price === 0; };
export const STARTING_COINS = 300;
