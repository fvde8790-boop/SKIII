// 레이서 물리 시뮬레이션 (서버/클라이언트 공용)
// input = { steer:-1..1, tuck, boost, jump, spin:-1..1, flip:-1..1, grab }

import { clamp, lerp } from './rng.js';

export const DT = 1 / 60;
export const P = {
  A: 17,          // 기본 가속
  D: 0.0095,      // 공기 저항
  G: 16,          // 중력
  maxAng: 0.95,   // 최대 조향각(rad)
  turnRate: 6.5,
  popV: 7.5,      // 점프(팝) 초기 속도
  spinRate: 9.5,
  flipRate: 7.2,
  radius: 0.55,
};

const TAU = Math.PI * 2;
const wrapPi = (a) => a - Math.round(a / TAU) * TAU;

function emit(r, e) {
  if (r.events.length < 16) r.events.push(e);
}

export function lanePosition(course, slot, n) {
  const spacing = Math.min(4.4, (course.hw * 2 - 9) / Math.max(1, n));
  return (slot - (n - 1) / 2) * spacing;
}

export function createRacer(course, id, slot, n) {
  const x = lanePosition(course, slot, n);
  return {
    id, slot,
    x, p: -2 - (slot % 2) * 2.2, y: course.height(x, 0), vy: 0,
    psi: 0, v: 0, grounded: true,
    spin: 0, spinW: 0, flip: 0, flipW: 0, grab: false, grabT: 0, airT: 0,
    crashT: 0, boost: 0, boostT: 0, jumpCd: 0, hitCd: 0,
    score: 0, combo: 1, tricks: 0, crashes: 0, bestTrick: 0,
    pace: 1,
    finished: false, finTime: 0, t: 0,
    events: [],
  };
}

export function stepRacer(r, inp, dt, course) {
  const G = P.G;
  r.t += dt;
  r.jumpCd -= dt; r.hitCd -= dt;
  if (r.boostT > 0) r.boostT -= dt;

  // ---- 입력 정리 ----
  let steer = clamp(inp.steer || 0, -1, 1);
  let tuck = !!inp.tuck, boostIn = !!inp.boost, jump = !!inp.jump;
  let spinIn = clamp(inp.spin || 0, -1, 1), flipIn = clamp(inp.flip || 0, -1, 1);
  let grab = !!inp.grab;
  if (r.finished) { steer = 0; tuck = false; boostIn = false; jump = false; spinIn = 0; flipIn = 0; grab = false; }
  if (r.crashT > 0) {
    r.crashT -= dt;
    steer = 0; tuck = false; boostIn = false; jump = false; grab = false;
    if (r.grounded) { spinIn = 0; flipIn = 0; }
  }

  const cosP = Math.cos(r.psi);

  if (r.grounded) {
    // ---- 지상 ----
    const speedPenalty = 1 - clamp((r.v - 30) / 60, 0, 0.25);
    const maxA = P.maxAng * (tuck ? 0.62 : 1) * speedPenalty;
    const psiT = steer * maxA;
    r.psi += (psiT - r.psi) * (1 - Math.exp(-P.turnRate * dt));

    const boosting = boostIn && r.boost > 0.001;
    if (boosting) r.boost = Math.max(0, r.boost - 0.34 * dt);
    let acc = P.A * r.pace * (0.35 + 0.65 * Math.cos(r.psi));
    // 급경사(기본 경사보다 가파른 구간)에서는 추가로 가속: 급하강이 짜릿하게
    if (course.drops.length) {
      const g = (course.baseHeight(r.x, r.p - 1.5) - course.baseHeight(r.x, r.p + 1.5)) / 3;
      const ex = g - course.slope - 0.06;
      if (ex > 0) acc += 15 * ex;
    }
    if (boosting || r.boostT > 0) acc += 11;
    const drag = P.D * (tuck ? 0.74 : 1) * r.v * r.v / r.pace;
    const carve = 0.32 * Math.abs(Math.sin(r.psi)) * r.v;
    r.v += (acc - drag - carve) * dt;
    if (r.crashT > 0 || r.finished) r.v *= Math.exp(-(r.finished ? 1.5 : 2.4) * dt);
    if (r.v < 0) r.v = 0;

    // 팝 점프
    if (jump && r.jumpCd <= 0) {
      r.vy += P.popV;
      r.grounded = false;
      r.airT = 0; r.grabT = 0;
      r.jumpCd = 0.4;
      emit(r, { t: 'pop' });
    }
    r.grab = false;
    // 착지 후 회전 보정
    r.spin *= Math.exp(-12 * dt); r.flip *= Math.exp(-12 * dt);
    r.spinW = 0; r.flipW = 0;
  } else {
    // ---- 공중 ----
    r.airT += dt;
    r.psi = clamp(r.psi + steer * 1.1 * dt, -P.maxAng, P.maxAng);
    const k = 1 - Math.exp(-9 * dt);
    r.spinW += (spinIn * P.spinRate - r.spinW) * k;
    r.flipW += (flipIn * P.flipRate - r.flipW) * k;
    r.spin += r.spinW * dt;
    r.flip += r.flipW * dt;
    r.grab = grab;
    if (grab) r.grabT += dt;
    // 공중에선 부스트 사용 가능(약하게)
    if (boostIn && r.boost > 0.001) { r.boost = Math.max(0, r.boost - 0.34 * dt); r.v += 4 * dt; }
    r.v *= Math.exp(-0.015 * dt);
  }

  // ---- 수평 이동 ----
  r.x += r.v * Math.sin(r.psi) * dt;
  r.p += r.v * Math.cos(r.psi) * dt;

  // ---- 벽/경계 ----
  const cx = course.centerX(r.p);
  const u = Math.abs(r.x - cx) - course.hw;
  if (u > 3.5) {
    r.v *= Math.exp(-1.8 * dt);
    if (r.grounded) r.psi += (r.x > cx ? -1 : 1) * 1.2 * dt;
    if (u > 9) r.x = cx + Math.sign(r.x - cx) * (course.hw + 9);
  }

  // ---- 수직 ----
  const H = course.height(r.x, r.p);
  if (r.grounded) {
    const yb = r.y + r.vy * dt - 0.5 * G * dt * dt;
    if (yb > H + 0.12 && r.v > 2) {
      r.grounded = false;
      r.y = yb;
      r.vy -= G * dt;
      r.airT = 0; r.grabT = 0;
      emit(r, { t: 'air' });
    } else {
      r.vy = (H - r.y) / dt;
      r.y = H;
    }
  } else {
    r.vy -= G * dt;
    r.y += r.vy * dt;
    if (r.y <= H && r.vy <= 0.5) land(r, H);
  }

  // ---- 장애물 ----
  if (r.hitCd <= 0 && !r.finished) {
    const clearance = r.y - H;
    course.forObstacles(r.p, 4, (o) => {
      if (r.hitCd > 0) return;
      const dx = r.x - o.x, dp = r.p - o.p;
      const d = Math.hypot(dx, dp);
      const lim = o.r * (o.s > 1 ? 1 : 0.95) + P.radius;
      if (d >= lim) return;
      if (clearance > o.h + 0.15) return; // 점프로 넘음
      const nx = dx / (d || 1), np = dp / (d || 1);
      r.x += nx * (lim - d + 0.15);
      r.p += np * Math.min(0.5, lim - d) * 0.4;
      r.hitCd = 0.55;
      if (o.kind === 'crash') {
        r.crashT = 1.25; r.v *= 0.25; r.crashes++; r.combo = 1;
        emit(r, { t: 'crash', k: o.type });
      } else if (o.kind === 'stumble') {
        r.crashT = 0.7; r.v *= 0.5; r.crashes++; r.combo = 1;
        emit(r, { t: 'stumble', k: o.type });
      } else {
        r.v *= 0.72;
        emit(r, { t: 'smash', k: o.type });
      }
    });
  }

  // ---- 부스트 패드 ----
  if (r.grounded && !r.finished) {
    course.forPads(r.p, 4, (pd) => {
      if (Math.hypot(r.x - pd.x, r.p - pd.p) < pd.r + 0.4 && r.boostT < 0.9) {
        r.boostT = 1.5;
        r.v += 5;
        emit(r, { t: 'pad' });
      }
    });
  }

  // ---- 피니시 ----
  if (!r.finished && r.p >= course.length) {
    r.finished = true;
    r.finTime = r.t;
    emit(r, { t: 'finish' });
  }
  if (r.finished && r.p > course.length + 120) { r.p = course.length + 120; r.v = 0; }
}

function land(r, H) {
  r.y = H;
  r.grounded = true;
  const airT = r.airT;
  const spinTurns = Math.round(r.spin / Math.PI);
  const spinErr = Math.abs(r.spin - spinTurns * Math.PI);
  const flipTurns = Math.round(r.flip / TAU);
  const flipErr = Math.abs(r.flip - flipTurns * TAU);
  const spinN = Math.abs(spinTurns), flipN = Math.abs(flipTurns);
  const ok = spinErr < 0.85 && flipErr < 1.0;

  r.vy = 0;
  if (airT >= 0.22 && r.crashT <= 0) {
    if (!ok) {
      r.crashT = 1.1; r.v *= 0.4; r.crashes++; r.combo = 1;
      emit(r, { t: 'wipeout' });
    } else {
      const grabPts = Math.floor(r.grabT * 60);
      let pts = spinN * 100 + flipN * 220 + grabPts;
      const perfect = spinErr < 0.3 && flipErr < 0.35;
      if (pts > 0) {
        if (spinN + flipN >= 2) pts = Math.round(pts * 1.5);
        if (perfect) pts += 50;
        pts *= r.combo;
        r.score += pts;
        r.tricks++;
        r.bestTrick = Math.max(r.bestTrick, pts);
        r.boost = Math.min(1, r.boost + 0.12 * spinN + 0.22 * flipN + Math.min(0.1, r.grabT * 0.08) + (perfect ? 0.08 : 0));
        r.v += 1.5 + (perfect ? 1.5 : 0);
        emit(r, { t: 'trick', pts, spin: spinN * 180, flip: flipN, grab: grabPts > 0, perfect, combo: r.combo });
        r.combo = Math.min(6, r.combo + 1);
      } else {
        emit(r, { t: 'land', hard: airT > 1.0 });
      }
    }
  }
  // 회전 정리(착지 후 짧게 보정되어 정면으로)
  r.spin = wrapPi(r.spin);
  r.flip = wrapPi(r.flip);
  r.spinW = 0; r.flipW = 0; r.grab = false; r.grabT = 0; r.airT = 0;
}

// 렌더/전송용 스냅샷
export function racerSnap(r) {
  const q = (v, d = 100) => Math.round(v * d) / d;
  return [
    q(r.x), q(r.y), q(r.p), q(r.psi, 1000), q(r.v, 10),
    q(r.spin, 100), q(r.flip, 100), r.grab ? 1 : 0,
    r.grounded ? 1 : 0, r.crashT > 0 ? 1 : 0,
    (r.boostT > 0 ? 1 : 0), r.finished ? 1 : 0, q(r.finTime, 100),
    r.score | 0, q(r.boost, 100), r.combo | 0,
  ];
}
export function applySnap(s, a) {
  [s.x, s.y, s.p, s.psi, s.v, s.spin, s.flip] = a;
  s.grab = !!a[7]; s.grounded = !!a[8]; s.crash = !!a[9]; s.boosting = !!a[10];
  s.finished = !!a[11]; s.finTime = a[12]; s.score = a[13]; s.boost = a[14]; s.combo = a[15];
  return s;
}
