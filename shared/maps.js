// 맵 정의: 코스 생성 파라미터(서버/클라이언트 공용) + 시각 테마(클라이언트 전용)
// 하늘 색상은 linear가 아니라 sRGB hex로 적고, 클라이언트에서 THREE.Color로 변환한다.

export const MAPS = [
  {
    id: 'alps', name: '알프스 일출', en: 'Alpine Sunrise', stars: 1,
    desc: '황금빛 해가 떠오르는 클래식 슬로프. 처음 타기 좋은 코스.',
    seed: 7301, length: 2300, slope: 0.33, amp: 24, wave: 360, hw: 24,
    dens: { obst: 0.85, ramp: 1.0, pad: 1.0 },
    obst: { pine: 5, rock: 3, log: 2, snowman: 1 },
    forest: 'pine',
    theme: {
      sky: { zenith: '#1d4fa3', mid: '#78a6e6', horizon: '#ffcf9a', ground: '#f3dcc6',
        sunDir: [-0.30, 0.17, -0.94], sunColor: '#fff0c4', sunRadius: 0.045, sunGlow: 1.0,
        cloud: 0.55, cloudColor: '#fff4e6', cloudShade: '#e9a98f', cloudSpeed: 0.004, stars: 0, aurora: 0 },
      fog: { color: '#f4d6b8', near: 90, far: 520 },
      light: { sun: '#ffdcaa', sunI: 2.6, hemiSky: '#a9c8ff', hemiGround: '#f0dcc8', hemiI: 1.05, exposure: 1.0 },
      snow: { base: '#f6faff', shade: '#a9c0ee', edge: '#dfeaff' },
      mountains: ['#7c93c4', '#a7b8de'], snowcap: '#ffffff',
      tree: '#2f6b45', rock: '#7d8696', accent: '#ff7a1a',
      particles: { type: 'snow', count: 380, speed: 1.6, size: 0.22, color: '#ffffff', wind: 0.6 },
    },
  },
  {
    id: 'sakura', name: '벚꽃 설산', en: 'Sakura Peak', stars: 2,
    desc: '분홍빛 하늘 아래 꽃잎이 흩날리는 설산. 토리이 문과 석등을 조심!',
    seed: 4410, length: 2400, slope: 0.34, amp: 34, wave: 300, hw: 23,
    dens: { obst: 1.0, ramp: 1.1, pad: 1.0 },
    obst: { sakura: 4, lantern: 3, rock: 2, log: 1, snowman: 1 },
    forest: 'sakura',
    theme: {
      sky: { zenith: '#5d86df', mid: '#f1b3d6', horizon: '#fff0e4', ground: '#f8e3ea',
        sunDir: [0.35, 0.28, -0.89], sunColor: '#fff6d8', sunRadius: 0.04, sunGlow: 0.8,
        cloud: 0.5, cloudColor: '#ffffff', cloudShade: '#f3b9d3', cloudSpeed: 0.003, stars: 0, aurora: 0 },
      fog: { color: '#f7dde8', near: 80, far: 500 },
      light: { sun: '#fff0dc', sunI: 2.3, hemiSky: '#ffd0e6', hemiGround: '#f6e4ee', hemiI: 1.15, exposure: 1.0 },
      snow: { base: '#fffafd', shade: '#d3b9e0', edge: '#f4dceb' },
      mountains: ['#b79ac9', '#d9c3df'], snowcap: '#ffffff',
      tree: '#f08bb4', rock: '#8c8a9e', accent: '#e63946',
      particles: { type: 'petal', count: 260, speed: 1.1, size: 0.34, color: '#ffb7d3', wind: 1.4 },
    },
  },
  {
    id: 'aurora', name: '오로라 나이트', en: 'Aurora Night', stars: 2,
    desc: '별과 오로라가 쏟아지는 한밤의 설원. 빛나는 얼음 결정 장애물이 가득.',
    seed: 9923, length: 2500, slope: 0.34, amp: 36, wave: 320, hw: 23,
    dens: { obst: 1.0, ramp: 1.2, pad: 1.2 },
    obst: { spruce: 4, crystal: 4, rock: 2, snowman: 1, log: 1 },
    forest: 'spruce',
    theme: {
      sky: { zenith: '#030818', mid: '#0c2352', horizon: '#2a6a8f', ground: '#14304f',
        sunDir: [0.45, 0.42, -0.78], sunColor: '#dfe8ff', sunRadius: 0.028, sunGlow: 0.35,
        cloud: 0.18, cloudColor: '#6f8fc8', cloudShade: '#1a2d58', cloudSpeed: 0.0025, stars: 1, aurora: 1,
        aurA: '#31ff9a', aurB: '#b45cff' },
      fog: { color: '#173555', near: 60, far: 420 },
      light: { sun: '#a8c0ff', sunI: 1.5, hemiSky: '#5f84d8', hemiGround: '#243a63', hemiI: 0.95, exposure: 1.1 },
      snow: { base: '#d6e6ff', shade: '#6f8fd0', edge: '#a9c3f2' },
      mountains: ['#1d3a66', '#2c5588'], snowcap: '#cfe0ff',
      tree: '#2b6a86', rock: '#46608c', accent: '#3dffb4',
      particles: { type: 'snow', count: 300, speed: 1.2, size: 0.2, color: '#d6e8ff', wind: 0.4 },
    },
  },
  {
    id: 'sunset', name: '노을 캐니언', en: 'Sunset Canyon', stars: 3,
    desc: '붉게 타는 노을과 거대한 암석 기둥. 좁고 구불구불한 고난도 코스.',
    seed: 1888, length: 2600, slope: 0.35, amp: 44, wave: 270, hw: 21,
    dens: { obst: 1.25, ramp: 1.1, pad: 1.0 },
    obst: { pillar: 3, bigrock: 2, rock: 4, log: 2, snowman: 1 },
    forest: 'pillar',
    theme: {
      sky: { zenith: '#2a1b5e', mid: '#c0508c', horizon: '#ff9a4a', ground: '#e07a55',
        sunDir: [0.15, 0.10, -0.98], sunColor: '#ffd38a', sunRadius: 0.07, sunGlow: 1.35,
        cloud: 0.62, cloudColor: '#ffb27a', cloudShade: '#7b2f6e', cloudSpeed: 0.005, stars: 0.15, aurora: 0 },
      fog: { color: '#e88e66', near: 70, far: 470 },
      light: { sun: '#ffb06a', sunI: 2.9, hemiSky: '#e48fb8', hemiGround: '#c97a60', hemiI: 1.0, exposure: 1.0 },
      snow: { base: '#ffeee6', shade: '#c88aa8', edge: '#f2c9bd' },
      mountains: ['#7a3a62', '#a85a78'], snowcap: '#ffd9c2',
      tree: '#7a4a3a', rock: '#b4553a', accent: '#ffe14d',
      particles: { type: 'snow', count: 240, speed: 1.0, size: 0.2, color: '#ffe3d0', wind: 0.8 },
    },
  },
  {
    id: 'blizzard', name: '눈보라 능선', en: 'Blizzard Ridge', stars: 4,
    desc: '시야가 좁은 거센 눈보라. 장애물이 빽빽한 최고 난이도 코스.',
    seed: 5057, length: 2700, slope: 0.36, amp: 46, wave: 255, hw: 20,
    dens: { obst: 1.5, ramp: 1.2, pad: 1.3 },
    obst: { spruce: 5, rock: 4, bigrock: 2, log: 2, snowman: 1, crystal: 1 },
    forest: 'spruce',
    theme: {
      sky: { zenith: '#56657d', mid: '#8696ad', horizon: '#c7d2de', ground: '#b4c0cf',
        sunDir: [-0.2, 0.3, -0.93], sunColor: '#f0f4fa', sunRadius: 0.0, sunGlow: 0.15,
        cloud: 0.95, cloudColor: '#dfe6ee', cloudShade: '#6d7c92', cloudSpeed: 0.009, stars: 0, aurora: 0 },
      fog: { color: '#bcc8d6', near: 25, far: 270 },
      light: { sun: '#e6edf7', sunI: 1.7, hemiSky: '#c5d2e4', hemiGround: '#aab8cc', hemiI: 1.2, exposure: 1.05 },
      snow: { base: '#f2f6fb', shade: '#93a6c4', edge: '#d3dcea' },
      mountains: ['#7c8ba3', '#a3b0c3'], snowcap: '#ffffff',
      tree: '#27484f', rock: '#6c7a90', accent: '#ff4d4d',
      particles: { type: 'snow', count: 1500, speed: 4.2, size: 0.26, color: '#ffffff', wind: 5.5 },
    },
  },
];

// ---------------------------------------------------------------------------
// 추가 맵: 테마는 기존 5개를 재사용하고, 코스 모양(꼬불길 wiggle / 급하강 drops)을 바꾼다.
// drops: [시작 거리 p, 길이, 낙차(m)] — 낙차가 크고 길이가 짧을수록 가파르다.
const base = (id) => MAPS.find((m) => m.id === id).theme;
MAPS.push(
  {
    id: 'sprint', name: '스프린트 슬로프', en: 'Sprint Slope', stars: 1,
    desc: '짧고 시원하게 쭉 뻗은 코스. 마지막에 짧은 급하강 한 번!',
    seed: 2024, length: 1900, slope: 0.33, amp: 16, wave: 420, hw: 25,
    dens: { obst: 0.6, ramp: 1.3, pad: 1.3 },
    obst: { pine: 5, rock: 3, log: 2, snowman: 2 },
    forest: 'pine', drops: [[1250, 70, 20]],
    theme: base('alps'),
  },
  {
    id: 'zigzag', name: '지그재그 계곡', en: 'Zigzag Valley', stars: 2,
    desc: '좌우로 크게 휘어지는 꼬불길. 중간에 한 번 푹 꺼지는 내리막이 있어요.',
    seed: 3141, length: 2500, slope: 0.34, amp: 52, wave: 200, wiggle: 14, hw: 23,
    dens: { obst: 1.0, ramp: 1.1, pad: 1.1 },
    obst: { sakura: 4, lantern: 3, rock: 2, log: 1, snowman: 1 },
    forest: 'sakura', drops: [[1500, 60, 26]],
    theme: base('sakura'),
  },
  {
    id: 'cliff', name: '절벽 다이브', en: 'Cliff Dive', stars: 3,
    desc: '세 번의 급하강! 절벽 끝에서 날아올라 아래 슬로프로 내리꽂혀요.',
    seed: 2718, length: 2600, slope: 0.34, amp: 30, wave: 320, hw: 22,
    dens: { obst: 1.1, ramp: 1.0, pad: 1.1 },
    obst: { pillar: 3, bigrock: 2, rock: 4, log: 2, snowman: 1 },
    forest: 'pillar', drops: [[700, 60, 30], [1500, 75, 42], [2100, 55, 28]],
    theme: base('sunset'),
  },
  {
    id: 'serpent', name: '구렁이 능선', en: 'Serpent Ridge', stars: 3,
    desc: '뱀처럼 휘감기는 좁은 능선. 오로라 아래에서 코너를 연달아 돌아요.',
    seed: 6666, length: 2600, slope: 0.34, amp: 50, wave: 200, wiggle: 9, hw: 21,
    dens: { obst: 1.1, ramp: 1.1, pad: 1.2 },
    obst: { spruce: 4, crystal: 4, rock: 2, snowman: 1, log: 1 },
    forest: 'spruce', drops: [[1300, 70, 34]],
    theme: base('aurora'),
  },
  {
    id: 'coaster', name: '롤러코스터', en: 'Roller Coaster', stars: 3,
    desc: '다섯 번의 오르락내리락 급하강이 이어지는 가장 긴 코스.',
    seed: 1234, length: 3000, slope: 0.33, amp: 36, wave: 260, wiggle: 8, hw: 23,
    dens: { obst: 0.95, ramp: 1.3, pad: 1.2 },
    obst: { pine: 5, rock: 3, log: 2, snowman: 1 },
    forest: 'pine', drops: [[500, 50, 20], [1000, 55, 26], [1500, 60, 32], [2000, 55, 26], [2500, 60, 36]],
    theme: base('alps'),
  },
  {
    id: 'icefall', name: '빙폭 낙하', en: 'Icefall Drop', stars: 4,
    desc: '얼어붙은 폭포를 따라 네 번 떨어지는 한밤의 코스. 착지 지점의 얼음 결정 주의!',
    seed: 8080, length: 2700, slope: 0.35, amp: 44, wave: 240, wiggle: 10, hw: 21,
    dens: { obst: 1.3, ramp: 1.1, pad: 1.2 },
    obst: { spruce: 4, crystal: 5, rock: 2, snowman: 1, log: 1 },
    forest: 'spruce', drops: [[600, 55, 34], [1250, 60, 40], [1900, 55, 36], [2400, 50, 30]],
    theme: base('aurora'),
  },
  {
    id: 'twister', name: '트위스터', en: 'Twister', stars: 4,
    desc: '눈보라 속 연속 헤어핀. 가장 꼬불꼬불한 코스!',
    seed: 4242, length: 2700, slope: 0.36, amp: 48, wave: 190, wiggle: 9, hw: 20,
    dens: { obst: 1.3, ramp: 1.1, pad: 1.3 },
    obst: { spruce: 5, rock: 4, bigrock: 2, log: 2, snowman: 1, crystal: 1 },
    forest: 'spruce', drops: [[1600, 65, 34]],
    theme: base('blizzard'),
  },
  {
    id: 'avalanche', name: '눈사태 대하강', en: 'Avalanche Run', stars: 5,
    desc: '꼬불길 + 네 번의 거대한 낙하. 눈보라 속 최종 보스 코스.',
    seed: 9090, length: 3000, slope: 0.36, amp: 46, wave: 205, wiggle: 9, hw: 19,
    dens: { obst: 1.5, ramp: 1.2, pad: 1.3 },
    obst: { spruce: 5, rock: 4, bigrock: 2, log: 2, snowman: 1, crystal: 1 },
    forest: 'spruce', drops: [[500, 60, 32], [1100, 70, 48], [1750, 60, 40], [2350, 65, 52]],
    theme: base('blizzard'),
  },
);

export const MAP_IDS = MAPS.map((m) => m.id);
export const mapById = (id) => MAPS.find((m) => m.id === id) || MAPS[0];

export const DIFFICULTIES = [
  { id: 'easy',   name: '쉬움',   skill: [0.78, 0.90], pace: 0.90 },
  { id: 'normal', name: '보통',   skill: [0.88, 1.00], pace: 1.00 },
  { id: 'hard',   name: '어려움', skill: [0.96, 1.00], pace: 1.07 },
];
export const diffById = (id) => DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[1];

export const MAX_RACERS = 10;
