// ⚡ 데일리 미션 & 🏅 업적 — 서버(auth.js)와 클라이언트(ui.js)가 함께 쓰는 정의/계산
//  - 데일리 미션: KST 날짜(YYYY-MM-DD) 기준 매일 리셋, 날짜 시드로 3개 선정
//  - 업적: 영구(1회 달성), acct.achievementsClaimed에 수령 기록
import { mulberry32, shuffle } from './rng.js';

export const KST_OFFSET_MS = 9 * 3600 * 1000;

// KST 날짜 YYYY-MM-DD
export function kstDay(ts = Date.now()) {
  return new Date(ts + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export const DAILY_COUNT = 3;

// stat 키는 acct.daily의 카운터 이름과 같다: races, podiums, wins, bestScore, onlineRaces
export const DAILY_MISSIONS = [
  { id: 'finish1',  icon: '⛷️', title: '아무 맵 1회 완주',        stat: 'races',       target: 1,   reward: 150 },
  { id: 'podium1',  icon: '🏅', title: '3위 안에 들기',            stat: 'podiums',     target: 1,   reward: 300 },
  { id: 'win1',     icon: '🥇', title: '1위 우승하기',             stat: 'wins',        target: 1,   reward: 450 },
  { id: 'trick300', icon: '🌀', title: '한 판 트릭 300점 이상',    stat: 'bestScore',   target: 300, reward: 250 },
  { id: 'online1',  icon: '🌐', title: '온라인 레이스 1회 완주',   stat: 'onlineRaces', target: 1,   reward: 350 },
  { id: 'finish3',  icon: '🏂', title: '3판 완주하기',             stat: 'races',       target: 3,   reward: 400 },
  { id: 'trick150', icon: '⚡', title: '한 판 트릭 150점 이상',    stat: 'bestScore',   target: 150, reward: 180 },
];

export const ACHIEVEMENTS = [
  { id: 'first_win', icon: '🥇', title: '첫 우승',                desc: '레이스에서 1위를 차지하세요',            stat: 'wins',       target: 1,    reward: 500 },
  { id: 'win5',      icon: '👑', title: '5회 우승',               desc: '레이스에서 5번 우승하세요',              stat: 'wins',       target: 5,    reward: 1200 },
  { id: 'finish10',  icon: '⛷️', title: '10회 완주',              desc: '레이스를 10번 완주하세요',               stat: 'finishes',   target: 10,   reward: 600 },
  { id: 'score5000', icon: '🌀', title: '누적 트릭 5,000점',       desc: '트릭 점수를 모두 합쳐 5,000점을 모으세요', stat: 'totalScore', target: 5000, reward: 800 },
  { id: 'maps5',     icon: '🗺️', title: '서로 다른 맵 5개 완주',   desc: '5개의 서로 다른 코스를 완주하세요',       stat: 'maps',       target: 5,    reward: 1000 },
  { id: 'skins3',    icon: '🛍️', title: '스킨 수집가',            desc: '유료 스킨을 3개 이상 보유하세요',        stat: 'skins',      target: 3,    reward: 400 },
];

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// 날짜 시드로 그날의 데일리 미션 3개를 고정 선정 (서버 재시작/시간대와 무관하게 항상 같은 3개)
export function dailyForDay(day = kstDay()) {
  const rng = mulberry32(hashStr(String(day)));
  return shuffle(rng, DAILY_MISSIONS).slice(0, DAILY_COUNT);
}

export function freshDaily(day = kstDay()) {
  return { day, races: 0, podiums: 0, wins: 0, bestScore: 0, onlineRaces: 0, claimed: [] };
}

// 오늘 날짜가 아니면 새로 리셋. (계정 객체를 직접 갱신)
export function ensureDaily(acct, today = kstDay()) {
  const d = acct.daily;
  if (!d || typeof d !== 'object' || d.day !== today) {
    acct.daily = freshDaily(today);
  } else {
    for (const k of ['races', 'podiums', 'wins', 'bestScore', 'onlineRaces']) {
      if (typeof acct.daily[k] !== 'number' || !Number.isFinite(acct.daily[k])) acct.daily[k] = 0;
    }
    if (!Array.isArray(acct.daily.claimed)) acct.daily.claimed = [];
  }
  return acct.daily;
}

// grantRace에서 호출: 완주한 레이스만 데일리 미션 진행도에 반영
export function recordDaily(acct, r, today = kstDay()) {
  const d = ensureDaily(acct, today);
  if (!r || !r.finished) return d;
  d.races++;
  const place = Number(r.place) || 0;
  if (place >= 1 && place <= 3) d.podiums++;
  if (place === 1) d.wins++;
  const sc = Math.max(0, Math.floor(Number(r.score) || 0));
  if (sc > d.bestScore) d.bestScore = sc;
  if (r.online) d.onlineRaces++;
  return d;
}

export function dailyValue(daily, stat) {
  if (!daily) return 0;
  const v = daily[stat];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

// 영구 업적 진행도 (stats / 보유 스킨 기준)
export function statValue(acct, stat) {
  const st = acct?.stats || {};
  switch (stat) {
    case 'wins': return num(st.wins);
    case 'podiums': return num(st.podiums);
    case 'finishes': return typeof st.finishes === 'number' ? num(st.finishes) : num(st.races);
    case 'totalScore': return num(st.totalScore);
    case 'maps': return Object.keys(st.bestTimes || {}).length;
    case 'skins': return new Set([...(acct?.owned?.chars || []), ...(acct?.owned?.boards || [])]).size;
    default: return 0;
  }
}

// publicUser(a).missions 에 들어가는 클라이언트용 뷰
export function missionsView(acct, today = kstDay()) {
  const todayDaily = acct?.daily && acct.daily.day === today ? acct.daily : freshDaily(today);
  const claimedDaily = Array.isArray(todayDaily.claimed) ? todayDaily.claimed : [];
  const dailyList = dailyForDay(today).map((m) => {
    const raw = dailyValue(todayDaily, m.stat);
    const progress = Math.min(m.target, raw);
    const done = raw >= m.target;
    const claimed = claimedDaily.includes(m.id);
    return { id: m.id, icon: m.icon, title: m.title, stat: m.stat, reward: m.reward, progress, target: m.target, done, claimed, claimable: done && !claimed };
  });
  const claimedAch = Array.isArray(acct?.achievementsClaimed) ? acct.achievementsClaimed : [];
  const achievements = ACHIEVEMENTS.map((m) => {
    const raw = statValue(acct, m.stat);
    const progress = Math.min(m.target, raw);
    const done = raw >= m.target;
    const claimed = claimedAch.includes(m.id);
    return { id: m.id, icon: m.icon, title: m.title, desc: m.desc, stat: m.stat, reward: m.reward, progress, target: m.target, done, claimed, claimable: done && !claimed };
  });
  const claimableCount = dailyList.filter((x) => x.claimable).length + achievements.filter((x) => x.claimable).length;
  return { daily: { day: today, missions: dailyList }, achievements, claimableCount };
}

// 보상 수령 검증: 성공 시 계정의 claimed 목록에 추가하고 rewardCoins 반환 (코인 가산은 호출부에서)
export function claimReward(acct, kind, id, today = kstDay()) {
  if (kind === 'daily') {
    const def = DAILY_MISSIONS.find((m) => m.id === id);
    if (!def) return { ok: false, status: 400, error: '없는 미션이에요.' };
    if (!dailyForDay(today).some((m) => m.id === id)) return { ok: false, status: 400, error: '오늘의 데일리 미션이 아니에요.' };
    const d = ensureDaily(acct, today);
    if (d.claimed.includes(id)) return { ok: false, status: 409, error: '이미 보상을 받은 미션이에요.' };
    if (dailyValue(d, def.stat) < def.target) return { ok: false, status: 400, error: '아직 미션을 완료하지 않았어요.' };
    d.claimed.push(id);
    return { ok: true, status: 200, rewardCoins: def.reward };
  }
  if (kind === 'achievement') {
    const def = ACHIEVEMENTS.find((m) => m.id === id);
    if (!def) return { ok: false, status: 400, error: '없는 업적이에요.' };
    if (!Array.isArray(acct.achievementsClaimed)) acct.achievementsClaimed = [];
    if (acct.achievementsClaimed.includes(id)) return { ok: false, status: 409, error: '이미 보상을 받은 업적이에요.' };
    if (statValue(acct, def.stat) < def.target) return { ok: false, status: 400, error: '아직 달성하지 못한 업적이에요.' };
    acct.achievementsClaimed.push(id);
    return { ok: true, status: 200, rewardCoins: def.reward };
  }
  return { ok: false, status: 400, error: '잘못된 요청이에요.' };
}
