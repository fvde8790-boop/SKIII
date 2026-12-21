// 코스 생성 (서버/클라이언트 공용, 시드 기반이라 항상 같은 결과)
// 좌표계: x = 좌우(오른쪽 +), p = 코스 진행 거리(앞으로 +), y = 높이
// 렌더링 시 월드 좌표는 (x, y, -p)

import { mulberry32, vnoise, clamp, lerp, smoothstep } from './rng.js';

// kind: crash(크게 넘어짐) / stumble(휘청) / smash(부수고 감속)
export const OBST = {
  pine:    { r: 1.1, h: 7.0,  kind: 'crash' },
  spruce:  { r: 1.0, h: 8.0,  kind: 'crash' },
  sakura:  { r: 1.2, h: 6.0,  kind: 'crash' },
  rock:    { r: 1.3, h: 1.5,  kind: 'stumble' },
  bigrock: { r: 2.4, h: 3.2,  kind: 'crash' },
  log:     { r: 1.4, h: 0.7,  kind: 'stumble' },
  snowman: { r: 0.9, h: 2.0,  kind: 'smash' },
  lantern: { r: 0.8, h: 2.6,  kind: 'stumble' },
  crystal: { r: 1.3, h: 3.4,  kind: 'stumble' },
  pillar:  { r: 2.0, h: 10.0, kind: 'crash' },
};

export const RAMP_KINDS = {
  small: { w: 3.6, len: 6.5,  h: 1.25 },
  med:   { w: 4.6, len: 8.5,  h: 1.9 },
  big:   { w: 5.6, len: 11.0, h: 2.7 },
};

const OCELL = 16;
const RCELL = 32;

export function buildCourse(map) {
  const { seed, length, slope, amp, wave, hw } = map;
  const rng = mulberry32(seed);
  const ph1 = rng() * 6.283, ph2 = rng() * 6.283;
  const ph3 = (seed * 0.0137) % 6.283;            // rng 순서를 건드리지 않도록 시드에서 직접 계산(기존 맵 보존)
  const wiggle = map.wiggle || 0;                  // 꼬불꼬불 정도(짧은 파장 추가)
  const drops = map.drops || [];                   // 급하강 구간 [시작 p, 길이, 낙차]

  // ---- 중심선 ----
  const centerX = (p) => {
    if (p <= 0) return 0;
    const f = smoothstep(0, 140, p) * (1 - smoothstep(length - 220, length - 70, p));
    return f * (amp * (0.62 * Math.sin(p / wave + ph1) + 0.38 * Math.sin(p / (wave * 0.41) + ph2))
      + wiggle * Math.sin(p / (wave * 0.23) + ph3));
  };

  // ---- 급하강: 부드러운 절벽형 낙차 ----
  const dropAt = (p) => {
    let d = 0;
    for (const [dp, len, depth] of drops) d += depth * smoothstep(dp, dp + len, p);
    return d;
  };
  // 이 p가 급하강 구간(앞뒤 여유 포함)인지
  const inDropZone = (p, before, after) => drops.some(([dp, len]) => p > dp - before && p < dp + len + after);

  // ---- 지형 ----
  const baseHeight = (x, p) => {
    const cx = centerX(p);
    const u = Math.abs(x - cx) - hw;
    let h = -slope * p - dropAt(p);
    h += (vnoise(x * 0.055, p * 0.055, seed) - 0.5) * 1.5;
    h += (vnoise(x * 0.21, p * 0.21, seed + 7) - 0.5) * 0.28;
    if (u > 0) {
      h += u * u * 0.022 + u * 0.2;
      h += (vnoise(x * 0.03 + 9, p * 0.03, seed + 1) - 0.5) * Math.min(u, 40) * 0.8;
    }
    return h;
  };

  const rampBump = (rp, x, p) => {
    const t = (p - rp.p) / rp.len;
    if (t < 0 || t > 1) return 0;
    const dx = Math.abs(x - rp.x);
    if (dx > rp.w) return 0;
    const lat = 1 - smoothstep(rp.w - 1.3, rp.w, dx);
    return rp.h * Math.pow(t, 1.45) * lat;
  };

  // ---- 코리도(항상 비워 두는 통로) ----
  const corr = [];
  {
    let c = 0;
    for (let p = 0; p <= length + 50; p += 24) {
      c = clamp(c + (rng() * 2 - 1) * 7, -(hw - 7), hw - 7);
      corr.push(c);
    }
  }
  const corridorAt = (p) => {
    const f = Math.max(0, p) / 24;
    const i = Math.min(corr.length - 2, Math.floor(f));
    return lerp(corr[i], corr[i + 1], f - i);
  };

  const dens = map.dens;
  const ramps = [], pads = [], obstacles = [];

  // ---- 점프대 ----
  {
    let p = 110 + rng() * 30;
    while (p < length - 130) {
      if (inDropZone(p, 30, 70)) { p += 12; continue; }
      const r = rng();
      const kind = r < 0.33 ? 'small' : r < 0.78 ? 'med' : 'big';
      const k = RAMP_KINDS[kind];
      const x = centerX(p) + corridorAt(p) + (rng() - 0.5) * 3;
      ramps.push({ kind, x, p, w: k.w, len: k.len, h: k.h });
      // 점프대 앞 가속 패드
      pads.push({ x, p: p - 16 - rng() * 5, r: 2.7 });
      p += (95 + rng() * 60) / dens.ramp;
    }
  }
  // 일반 패드
  {
    let p = 180;
    while (p < length - 100) {
      p += (120 + rng() * 90) / dens.pad;
      if (inDropZone(p, 12, 30)) continue;
      pads.push({ x: centerX(p) + corridorAt(p) + (rng() - 0.5) * 6, p, r: 2.7 });
    }
  }

  const nearRamp = (x, p) => {
    for (const r of ramps) {
      const runway = r.kind === 'small' ? 56 : 80;   // 착지 구간은 비워 둔다
      if (p > r.p - 5 && p < r.p + r.len + runway && Math.abs(x - r.x) < r.w + 9) return true;
    }
    return false;
  };

  // ---- 장애물 ----
  {
    const weights = Object.entries(map.obst);
    const total = weights.reduce((s, [, w]) => s + w, 0);
    const pickType = () => {
      let t = rng() * total;
      for (const [k, w] of weights) { if ((t -= w) <= 0) return k; }
      return weights[0][0];
    };
    let p = 75;
    while (p < length - 95) {
      p += (14 + rng() * 14) / dens.obst;
      const n = 1 + Math.floor(rng() * 2.6 * dens.obst);
      for (let i = 0; i < n; i++) {
        let placed = false;
        for (let tries = 0; tries < 5 && !placed; tries++) {
          const op = p + (rng() - 0.5) * 8;
          if (inDropZone(op, 14, 50)) continue;
          const cx = centerX(op);
          const o = (rng() * 2 - 1) * (hw - 2);
          const c = corridorAt(op);
          if (Math.abs(o - c) < 5.4) continue;
          const type = pickType();
          const def = OBST[type];
          const x = cx + o;
          if (nearRamp(x, op)) continue;
          let ok = true;
          for (let j = obstacles.length - 1; j >= 0 && ok; j--) {
            const q = obstacles[j];
            if (q.p < op - 12) break;
            const dx = q.x - x, dp = q.p - op;
            if (Math.hypot(dx, dp) < def.r + q.r + 1.8) ok = false;
          }
          for (const pd of pads) {
            if (Math.abs(pd.p - op) < 8 && Math.abs(pd.x - x) < pd.r + def.r + 1.5) ok = false;
          }
          if (!ok) continue;
          obstacles.push({ type, x, p: op, r: def.r, h: def.h, kind: def.kind, rot: rng() * 6.283, s: 0.85 + rng() * 0.35 });
          placed = true;
        }
      }
    }
    obstacles.sort((a, b) => a.p - b.p);
  }

  // ---- 공간 인덱스 ----
  const oGrid = new Map();
  obstacles.forEach((o, i) => {
    const k = Math.floor(o.p / OCELL);
    if (!oGrid.has(k)) oGrid.set(k, []);
    oGrid.get(k).push(i);
  });
  const rGrid = new Map();
  ramps.forEach((r, i) => {
    for (const k of new Set([Math.floor(r.p / RCELL), Math.floor((r.p + r.len) / RCELL)])) {
      if (!rGrid.has(k)) rGrid.set(k, []);
      rGrid.get(k).push(i);
    }
  });
  const pGrid = new Map();
  pads.forEach((pd, i) => {
    const k = Math.floor(pd.p / OCELL);
    if (!pGrid.has(k)) pGrid.set(k, []);
    pGrid.get(k).push(i);
  });

  const height = (x, p) => {
    let h = baseHeight(x, p);
    const list = rGrid.get(Math.floor(p / RCELL));
    if (list) for (const i of list) h += rampBump(ramps[i], x, p);
    return h;
  };

  // p 근처(±range) 장애물 순회
  const forObstacles = (p, range, fn) => {
    const a = Math.floor((p - range) / OCELL), b = Math.floor((p + range) / OCELL);
    for (let k = a; k <= b; k++) {
      const l = oGrid.get(k);
      if (l) for (const i of l) fn(obstacles[i], i);
    }
  };
  const forPads = (p, range, fn) => {
    const a = Math.floor((p - range) / OCELL), b = Math.floor((p + range) / OCELL);
    for (let k = a; k <= b; k++) {
      const l = pGrid.get(k);
      if (l) for (const i of l) fn(pads[i], i);
    }
  };
  const forRamps = (p, range, fn) => {
    const a = Math.floor((p - range) / RCELL), b = Math.floor((p + range) / RCELL);
    const seen = new Set();
    for (let k = a; k <= b; k++) {
      const l = rGrid.get(k);
      if (l) for (const i of l) if (!seen.has(i)) { seen.add(i); fn(ramps[i], i); }
    }
  };

  return {
    map, length, hw, slope, seed, drops,
    centerX, dropAt, baseHeight, height, rampBump, corridorAt,
    ramps, pads, obstacles,
    forObstacles, forPads, forRamps,
  };
}
