// AI 스키어: 장애물 회피 + 점프대/패드 활용 + 공중 트릭
import { clamp, lerp, mulberry32 } from './rng.js';
import { P } from './sim.js';

export const AI_NAMES = [
  '하늘', '눈꽃', '바람', '서리', '라이카', '노바', '코코', '아이스', '피오르',
  '블리츠', '포비', '미르', '스노이', '프로스트', '카이', '루나', '타쿠', '토르',
];

export function createAI(seed, diff, idx) {
  const rng = mulberry32(seed * 131 + idx * 7919 + 13);
  const skill = lerp(diff.skill[0], diff.skill[1], rng());
  return {
    rng, skill,
    pace: diff.pace * lerp(0.985, 1.015, rng()),
    pref: (rng() * 2 - 1) * 0.55,         // 선호 차선 (폭 비율)
    trickLove: rng(),
    phase: rng() * 10,
    wasGround: true,
    plan: null,
    mistakeT: 0, nextMistake: 6 + rng() * 10, mistakeDir: 0,
    tx: 0, tick: idx % 3,
    jumpReq: false,
  };
}

export function aiInput(r, ai, course, dt) {
  const inp = { steer: 0, tuck: false, boost: false, jump: false, spin: 0, flip: 0, grab: false };
  if (r.finished) return inp;

  const hw = course.hw;
  const cxNow = course.centerX(r.p);

  // ---- 공중 ----
  if (!r.grounded) {
    if (ai.wasGround) ai.plan = planTrick(r, ai, course);
    ai.wasGround = false;
    const pl = ai.plan;
    if (pl) {
      const rs = pl.spinTarget * pl.spinDir - r.spin * pl.spinDir;     // 남은 회전(부호 보정)
      if (pl.spinTarget > 0 && rs > r.spinW * pl.spinDir * 0.115 + 0.05) inp.spin = pl.spinDir;
      const rf = pl.flipTarget * pl.flipDir - r.flip * pl.flipDir;
      if (pl.flipTarget > 0 && rf > r.flipW * pl.flipDir * 0.14 + 0.05) inp.flip = pl.flipDir;
      inp.grab = pl.grab;
    }
    ai.tick++;
    if (ai.tick % 3 === 0) ai.tx = chooseTarget(r, ai, course);
    inp.steer = clamp(Math.atan2(ai.tx - r.x, 45) / P.maxAng * 1.4, -1, 1);
    return inp;
  }
  ai.wasGround = true;

  // ---- 지상: 주행 라인 선택 (3틱마다 갱신) ----
  ai.tick++;
  if (ai.tick % 3 === 0) ai.tx = chooseTarget(r, ai, course);
  const Ld = clamp(r.v * 0.9 + 10, 14, 55);

  // 실수 이벤트
  ai.nextMistake -= dt;
  if (ai.nextMistake <= 0) {
    ai.mistakeT = 0.4 + ai.rng() * 0.5;
    ai.mistakeDir = ai.rng() < 0.5 ? -1 : 1;
    ai.nextMistake = (8 + ai.rng() * 14) / Math.max(0.2, (1 - ai.skill) * 8 + 0.4);
  }
  let steer = clamp(Math.atan2(ai.tx - r.x, Ld) / P.maxAng, -1, 1);
  steer += Math.sin(r.t * 1.7 + ai.phase) * (1 - ai.skill) * 0.55;
  if (ai.mistakeT > 0) { ai.mistakeT -= dt; steer += ai.mistakeDir * (1 - ai.skill) * 3; }
  inp.steer = clamp(steer, -1, 1);

  // 직선 구간에선 웅크리기, 부스트 사용
  inp.tuck = Math.abs(r.psi) < 0.13 && Math.abs(steer) < 0.2;
  if (r.boost > 0.45 && Math.abs(r.psi) < 0.2) inp.boost = true;

  // 낮은 장애물(통나무/바위) 점프
  if (ai.jumpReq) { inp.jump = true; ai.jumpReq = false; }
  return inp;
}

function chooseTarget(r, ai, course) {
  const hw = course.hw;
  const Ld = clamp(r.v * 0.9 + 10, 14, 55);
  const obs = [];
  course.forObstacles(r.p + Ld / 2, Ld / 2 + 6, (o) => {
    if (o.p > r.p - 1.5 && o.p < r.p + Ld + 4) obs.push(o);
  });
  const wantTricks = ai.trickLove > 0.2 || ai.skill > 0.93;
  const rampsAhead = [];
  if (wantTricks) course.forRamps(r.p + Ld / 2, Ld / 2 + 12, (rp) => {
    if (rp.p > r.p + 4 && rp.p < r.p + Ld + 14) rampsAhead.push(rp);
  });
  const padsAhead = [];
  course.forPads(r.p + Ld / 2, Ld / 2 + 6, (pd) => { if (pd.p > r.p + 2 && pd.p < r.p + Ld + 6) padsAhead.push(pd); });

  const cxFar = course.centerX(r.p + Ld);
  const pref = cxFar + ai.pref * (hw - 6);
  let bestX = r.x, bestCost = Infinity;
  const N = 13;
  let nearLog = null;
  for (let i = 0; i < N; i++) {
    const cand = cxFar + (-hw + 3.5 + (i / (N - 1)) * (2 * hw - 7));
    let cost = Math.abs(cand - pref) * 0.22 + Math.abs(cand - r.x) * 0.12;
    const edge = hw - Math.abs(cand - cxFar);
    if (edge < 6) cost += (6 - edge) * 3;
    for (let s = 1; s <= 5; s++) {
      const t = s / 5;
      const px = lerp(r.x, cand, t);
      const pp = r.p + Ld * t;
      for (const o of obs) {
        const dx = Math.abs(px - o.x), dp = Math.abs(pp - o.p);
        const lim = o.r + 1.5 + (1 - ai.skill) * 2;
        if (dx < lim && dp < 6) {
          cost += o.kind === 'smash' ? 4 : o.h < 1 ? 10 : 90 + (lim - dx) * 6;
        }
      }
      for (const rp of rampsAhead) {
        if (Math.abs(px - rp.x) < rp.w - 1 && Math.abs(pp - (rp.p - 2)) < 6) cost -= 26;
      }
      for (const pd of padsAhead) {
        if (Math.abs(px - pd.x) < pd.r && Math.abs(pp - pd.p) < 6) cost -= 8;
      }
    }
    if (cost < bestCost) { bestCost = cost; bestX = cand; }
  }
  // 바로 앞의 낮은 장애물은 점프
  for (const o of obs) {
    if (o.h < 1.7 && o.p - r.p > 2 && o.p - r.p < 6 + r.v * 0.08 && Math.abs(o.x - r.x) < o.r + 0.9) {
      if (ai.skill > 0.85 || o.h < 1) ai.jumpReq = true;
    }
  }
  return bestX;
}

function planTrick(r, ai, course) {
  const G = P.G;
  const H = course.height(r.x, r.p);
  const hrel = Math.max(0, r.y - H);
  const vrel = r.vy + course.slope * r.v * Math.cos(r.psi);
  const T = Math.max(0, (vrel + Math.sqrt(Math.max(0, vrel * vrel + 2 * G * hrel))) / G) * 0.92;
  if (T < 0.55 || ai.trickLove < 0.12) return null;

  const maxHalf = Math.floor((P.spinRate * (T - 0.18)) / Math.PI);
  const wantHalf = Math.min(maxHalf, ai.skill > 0.95 ? 4 : ai.skill > 0.9 ? 3 : 2);
  let half = Math.max(0, Math.floor(ai.rng() * (wantHalf + 1)));
  if (ai.trickLove > 0.6) half = Math.max(half, Math.min(wantHalf, 2));
  const canFlip = T > 1.15 && ai.trickLove > 0.55 && ai.skill > 0.88 && P.flipRate * (T - 0.25) > Math.PI * 2 + 0.7;
  const sloppy = (1 - ai.skill) * 2.2;
  return {
    spinTarget: half * Math.PI + (ai.rng() - 0.5) * sloppy,
    spinDir: ai.rng() < 0.5 ? -1 : 1,
    flipTarget: canFlip && ai.rng() < 0.6 ? Math.PI * 2 + (ai.rng() - 0.5) * sloppy * 0.6 : 0,
    flipDir: ai.rng() < 0.5 ? -1 : 1,
    grab: ai.trickLove > 0.3,
  };
}

// 가벼운 러버밴딩: 선두 사람 플레이어와의 거리에 따라 AI 페이스를 ±몇 % 보정 (너무 멀어지면 재미없으니까)
export function rubberPace(basePace, aiP, leaderP) {
  const lead = leaderP - aiP;               // 양수 = AI가 뒤처짐
  return basePace * (1 + clamp(lead / 100 * 0.05, -0.04, 0.06));
}
