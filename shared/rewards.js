// 레이스 보상(코인) 계산 — 서버가 계산한다 (클라이언트가 보낸 금액은 믿지 않음)
import { mapById } from './maps.js';

export const MAX_SPEED_FOR_CHECK = 62;   // m/s: 이보다 빠른 완주 기록은 불가능하다고 본다
export const MAX_SCORE = 30000;

export const minPlausibleTime = (mapId) => mapById(mapId).length / MAX_SPEED_FOR_CHECK;

export function computeReward({ place, total, score, finished, mapId, diffId, online }) {
  if (!finished) return Math.round(10 * Math.min(1, total / 6));
  const map = mapById(mapId);
  const crowd = Math.min(1, total / 6);                            // 혼자/소수 방에서 코인 파밍 방지
  const base = 30 + Math.max(0, total - place) * 10;              // 10명 중 1등: 120
  const trick = Math.min(150, Math.floor(Math.max(0, score) / 40));
  const win = place === 1 ? 40 : 0;
  const diffMul = { easy: 0.8, normal: 1, hard: 1.3 }[diffId] ?? 1;
  const mapMul = 1 + (map.stars - 1) * 0.15;
  return Math.round((base + trick + win) * diffMul * mapMul * crowd * (online ? 1.1 : 1));
}
