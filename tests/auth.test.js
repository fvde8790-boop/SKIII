// 계정/상점/보상/저장소 테스트
import { spawn } from 'child_process';
import { once } from 'events';
import fs from 'fs';
import os from 'os';
import path from 'path';
import WebSocket from 'ws';
import { mapById } from '../shared/maps.js';
import { CHAR_IDS, BOARD_IDS } from '../shared/skins.js';
import { MAX_SPEED_FOR_CHECK as MAXV } from '../shared/rewards.js';
const LEN = mapById('alps').length;

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('  ✗ ' + m); } else console.log('  ✓ ' + m); };
const PORT = 3921;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skiii-'));
const env = { ...process.env, PORT: String(PORT), DATA_DIR: DIR, AUTH_SECRET: 'test-secret', SKIII_COUNTDOWN_MS: '500', SKIII_AFTER_FINISH_MS: '1200' };
delete env.DATABASE_URL;

async function boot() {
  const srv = spawn('node', ['server.js'], { env, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((res) => srv.stdout.on('data', (d) => String(d).includes('listening') && res()));
  return srv;
}
const api = async (p, body, token, method) => {
  const r = await fetch(`http://localhost:${PORT}/api${p}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
function client() {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const c = { ws, msgs: [] };
  ws.on('message', (d) => c.msgs.push(JSON.parse(d)));
  c.send = (o) => ws.send(JSON.stringify(o));
  c.open = once(ws, 'open');
  c.wait = async (pred, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const i = c.msgs.findIndex(pred); if (i >= 0) return c.msgs.splice(i, 1)[0]; await new Promise((r) => setTimeout(r, 15)); } return null; };
  return c;
}

let srv = await boot();
try {
  console.log('\n[회원가입/로그인]');
  let r = await api('/register', { username: 'a', password: '123456' });
  ok(r.status === 400, '짧은 닉네임 거부');
  r = await api('/register', { username: 'tester', password: '123' });
  ok(r.status === 400, '짧은 비밀번호 거부');
  r = await api('/register', { username: 'te<st>', password: '123456' });
  ok(r.status === 400, '특수문자 닉네임 거부');
  r = await api('/register', { username: '민수', password: 'secret1' });
  ok(r.status === 200 && r.token && r.user.coins === 300, '가입 성공 + 시작 코인 300');
  const tok = r.token;
  ok(!JSON.stringify(r.user).includes('hash') && !JSON.stringify(r.user).includes('salt'), '응답에 해시/솔트 미포함');
  r = await api('/register', { username: '민수', password: 'other11' });
  ok(r.status === 409, '중복 닉네임 거부');
  r = await api('/register', { username: 'MINSU', password: 'secret1' });
  const r2 = await api('/register', { username: 'minsu', password: 'secret1' });
  ok(r.status === 200 && r2.status === 409, '대소문자만 다른 닉네임도 중복 처리');
  r = await api('/login', { username: '민수', password: 'wrong!!' });
  ok(r.status === 401, '틀린 비밀번호 거부');
  r = await api('/login', { username: '민수', password: 'secret1' });
  ok(r.status === 200 && r.token, '로그인 성공');
  r = await api('/me', null, tok);
  ok(r.status === 200 && r.user.username === '민수', '토큰으로 내 정보 조회');
  r = await api('/me', null, tok + 'x');
  ok(r.status === 401, '변조된 토큰 거부');
  r = await api('/me');
  ok(r.status === 401, '토큰 없으면 거부');

  console.log('\n[상점]');
  r = await api('/buy', { kind: 'char', id: 'dragon' }, tok);
  ok(r.status === 402, '코인 부족하면 구매 불가 (300 < 3500)');
  r = await api('/buy', { kind: 'char', id: 'fox' }, tok);
  ok(r.status === 402, '400코인 스킨은 300으로 못 삼');
  r = await api('/buy', { kind: 'char', id: 'rookie' }, tok);
  ok(r.status === 409, '무료 스킨은 이미 보유');
  r = await api('/buy', { kind: 'char', id: 'nope' }, tok);
  ok(r.status === 400, '없는 상품');
  r = await api('/sync', { equipped: { char: 'dragon', board: 'rainbow', gear: 'ski' } }, tok);
  ok(r.user.equipped.char === 'rookie' && r.user.equipped.board === 'classic' && r.user.equipped.gear === 'ski', '미보유 스킨은 장착 불가, 장비(스키)는 변경됨');

  console.log('\n[솔로 보상]');
  r = await api('/solo-result', { map: 'alps', diff: 'normal', place: 1, time: 5, score: 100 }, tok);
  ok(r.status === 400, '불가능한 기록(5초) 거부');
  r = await api('/solo-result', { map: 'alps', diff: 'normal', place: 1, time: 60, score: 99999999 }, tok);
  ok(r.status === 400, '비정상 점수 거부');
  r = await api('/solo-result', { map: 'alps', diff: 'normal', place: 3, time: 62.5, score: 800 }, tok);
  ok(r.status === 200 && r.reward > 0 && r.user.coins === 300 + r.reward, `정상 기록은 코인 지급 (+${r.reward})`);
  const coinsAfter = r.user.coins;
  r = await api('/solo-result', { map: 'alps', diff: 'normal', place: 1, time: 62.5, score: 800 }, tok);
  ok(r.status === 429, '연속 보상 요청은 쿨타임으로 거부');
  r = await api('/me', null, tok);
  ok(r.user.stats.races === 1 && r.user.stats.bestTimes.alps === 62.5 && r.user.coins === coinsAfter, '통계/최고기록 저장');

  // 구매 가능하도록 코인 지급 (파일 직접 수정은 위험하므로 서버 재시작 때 이어서 테스트)
  console.log('\n[키 설정/설정 저장]');
  const keys = { left: ['KeyJ', ''], right: ['KeyL', ''], up: ['KeyI', ''], down: ['KeyK', ''], jump: ['Space', ''], boost: ['KeyN', ''], pause: ['KeyP', ''], fullscreen: ['KeyF', 'KeyJ'], hack: ['KeyZ'] };
  r = await api('/sync', { keys, settings: { quality: 'low', music: 'off', evil: 'x', sound: 'nope' } }, tok);
  ok(r.user.keys.left[0] === 'KeyJ' && r.user.keys.boost[0] === 'KeyN', '키 설정 저장');
  ok(r.user.keys.fullscreen[1] === '' && !r.user.keys.hack, '중복 키/알 수 없는 액션은 정리됨');
  ok(r.user.settings.quality === 'low' && r.user.settings.music === 'off' && !r.user.settings.evil && !r.user.settings.sound, '허용된 설정값만 저장');

  r = await api('/sync', { touch: { scale: 9, opacity: -1, pos: { jump: [0.5, 0.5], left: [5, 'x'], evil: [1, 1] } } }, tok);
  ok(r.user.touch.scale === 1.6 && r.user.touch.opacity === 0.2 && r.user.touch.pos.jump[0] === 0.5 && r.user.touch.pos.left[0] === 0.96 && !r.user.touch.pos.evil, '터치 버튼 배치 저장 + 값 범위 보정');

  console.log('\n[서버 재시작 후에도 유지 (파일 저장소)]');
  srv.kill('SIGTERM'); await once(srv, 'exit');
  srv = await boot();
  r = await api('/login', { username: 'minsu', password: 'secret1' });
  ok(r.status === 200 && r.user.coins === 300, '재시작 후 다른 계정 로그인 OK');
  r = await api('/me', null, tok);
  ok(r.status === 200 && r.user.coins === coinsAfter && r.user.keys.left[0] === 'KeyJ' && r.user.stats.races === 1, '재시작 후에도 기존 토큰/코인/키/통계 유지');
  const dbFile = JSON.parse(fs.readFileSync(path.join(DIR, 'accounts.json'), 'utf8'));
  ok(Object.keys(dbFile).length === 2 && !JSON.stringify(dbFile).includes('secret1'), '비밀번호 원문이 저장되지 않음');

  console.log('\n[온라인: 로그인 계정 보상 + 스킨 검증]');
  // 보유하지 않은 스킨을 요청해도 서버가 무시하는지, 게스트는 무료 스킨만
  const A = client(); await A.open;
  A.send({ t: 'auth', token: tok });
  const au = await A.wait((m) => m.t === 'authed');
  ok(au && au.user.username === '민수', 'WS 인증 성공');
  A.send({ t: 'create', name: '가짜이름', char: 'dragon', board: 'rainbow', map: 'alps' });
  const ra = await A.wait((m) => m.t === 'room');
  const me = ra.players.find((p) => p.id === ra.you);
  ok(me.name === '민수' && me.char === 'rookie' && me.board === 'classic', '계정 닉네임 사용 + 미보유 스킨은 장착 중인 스킨으로 대체');
  const G = client(); await G.open;
  G.send({ t: 'join', code: ra.code, name: '게스트', char: 'dragon', board: 'lava' });
  const rg = await G.wait((m) => m.t === 'room');
  const gme = rg.players.find((p) => p.id === rg.you);
  ok(gme.char === 'rookie' && gme.board === 'classic' && gme.name === '게스트', '게스트는 무료 스킨만');
  A.send({ t: 'settings', fill: true }); await A.wait((m) => m.t === 'room');
  A.send({ t: 'ready', v: true }); G.send({ t: 'ready', v: true });
  await A.wait((m) => m.t === 'go', 8000);
  const fin = (t, sc) => [0, 0, LEN, 0, 30, 0, 0, 0, 1, 0, 0, 1, t, sc, 0.5, 2];
  A.send({ t: 's', a: fin(1, 900) });         // 1초 완주(불가능) → 서버가 보정
  G.send({ t: 's', a: fin(80, 100) });
  const res = await A.wait((m) => m.t === 'results', 15000);
  ok(!!res, '결과 수신');
  const mine = res.list.find((x) => x.id === ra.you);
  ok(mine.time >= LEN / MAXV - 0.01, `불가능한 기록은 보정됨 (${mine.time.toFixed(1)}s)`);
  const rw = res.rewards[ra.you];
  ok(rw && rw.reward > 0 && rw.coins === coinsAfter + rw.reward, `로그인 플레이어에게 서버가 코인 지급 (+${rw?.reward})`);
  ok(!res.rewards[rg.you], '게스트에게는 코인 없음');
  const me2 = await api('/me', null, tok);
  ok(me2.user.coins === coinsAfter + rw.reward && me2.user.stats.races === 2, '온라인 보상이 계정에 저장됨');
  A.ws.close(); G.ws.close();

  console.log('\n[👑 관리자 · 🏆 글로벌 리더보드 · 🎁 보상 코드]');
  // 관리자 계정(기본 ADMIN_NAME='패이드') + 일반 계정들
  r = await api('/register', { username: '패이드', password: 'admin123' });
  ok(r.status === 200 && r.user.admin === true, '패이드 계정은 admin=true');
  const adminTok = r.token;
  r = await api('/register', { username: 'tester2', password: 'secret2' });
  ok(r.status === 200 && r.user.admin === false, '일반 계정은 admin=false');
  const tok2 = r.token;
  r = await api('/register', { username: 'tester3', password: 'secret3' });
  const tok3 = r.token;
  ok(r.status === 200 && r.user.admin === false, '일반 계정 tester3 가입');

  // 권한 검사
  r = await api('/admin/accounts', null, tok);
  ok(r.status === 403, '일반 유저 관리자 계정 목록 403');
  r = await api('/admin/coins', { username: 'minsu', delta: 1000 }, tok);
  ok(r.status === 403, '일반 유저 코인 지급 403');
  r = await api('/admin/unlock-all', { username: 'minsu' }, tok);
  ok(r.status === 403, '일반 유저 스킨 해금 403');
  r = await api('/admin/delete', { username: 'minsu' }, tok);
  ok(r.status === 403, '일반 유저 계정 삭제 403');
  r = await api('/admin/coupons', { code: 'HACK', coins: 999 }, tok);
  ok(r.status === 403, '일반 유저 보상 코드 발급 403');
  r = await api('/admin/accounts');
  ok(r.status === 401, '로그인 없으면 관리자 API 401');

  // 리더보드 (민수: 솔로 800점, 온라인 900점 완주 기록 있음)
  r = await api('/leaderboard?map=alps');
  ok(r.status === 200 && r.times.length === 1 && r.times[0].username === '민수' && r.times[0].time > 0, '리더보드 최단 시간 TOP 조회');
  ok(r.scores.length === 1 && r.scores[0].username === '민수' && r.scores[0].score === 900, '리더보드 최고 점수 TOP 조회 (최고 900점)');
  r = await api('/leaderboard?map=nope');
  ok(r.status === 400, '없는 맵 리더보드 400');
  r = await api('/leaderboard?map=aurora');
  ok(r.status === 200 && r.times.length === 0 && r.scores.length === 0, '기록 없는 맵은 빈 목록');
  // 옛 계정(bestScores 없음)도 grantRace가 안전하게 초기화
  {
    const { createAuth } = await import('../auth.js');
    const old = { username: 'olduser', coins: 0, owned: { chars: [], boards: [] }, equipped: { char: 'rookie', board: 'classic', gear: 'board' }, settings: {}, keys: {}, stats: { races: 0, wins: 0, podiums: 0, totalScore: 0, bestTimes: {} } };
    const mem = new Map([[old.username, old]]);
    const fakeStore = { get: (k) => mem.get(k), has: (k) => mem.has(k), put: (k, v) => mem.set(k, v), values: () => [...mem.values()], del: (k) => mem.delete(k) };
    const a2 = createAuth({ store: fakeStore, secret: 'x' });
    a2.grantRace('olduser', { place: 1, total: 10, score: 777, finished: true, time: 50, mapId: 'alps', diffId: 'normal', online: false });
    ok(mem.get('olduser').stats.bestTimes.alps === 50 && mem.get('olduser').stats.bestScores.alps === 777, '옛 계정(bestScores 없음)도 최고 점수/시간 저장');
  }

  // 관리자 계정 목록
  r = await api('/admin/accounts', null, adminTok);
  ok(r.status === 200 && Array.isArray(r.accounts) && r.accounts.length === 5, '관리자 전체 계정 목록(5개)');
  const padAcc = r.accounts.find((a) => a.username === '패이드');
  ok(padAcc && padAcc.admin === true && typeof padAcc.coins === 'number' && typeof padAcc.skinCount === 'number' && padAcc.createdAt > 0 && padAcc.stats.races === 0, '계정 요약(코인/스킨 수/전적/가입일/admin)');
  const minsuAcc = r.accounts.find((a) => a.username === '민수');
  ok(minsuAcc && minsuAcc.admin === false && minsuAcc.stats.races === 2 && minsuAcc.stats.totalScore >= 1700, '계정 전적 반영');

  // 코인 지급/차감/설정
  let coinsBefore = (await api('/me', null, tok)).user.coins;
  r = await api('/admin/coins', { username: '민수', delta: 1000 }, adminTok);
  ok(r.status === 200 && r.account.coins === coinsBefore + 1000, '관리자 코인 지급(delta +1000)');
  r = await api('/admin/coins', { username: '민수', coins: 4321 }, adminTok);
  ok(r.status === 200 && r.account.coins === 4321, '관리자 코인 설정(coins 4321)');
  r = await api('/admin/coins', { username: '민수', delta: -999999 }, adminTok);
  ok(r.status === 200 && r.account.coins === 0, '코인 차감은 0 아래로 내려가지 않음');
  r = await api('/admin/coins', { username: '없는사람', delta: 10 }, adminTok);
  ok(r.status === 404, '없는 계정 코인 조정 404');
  r = await api('/me', null, tok);
  ok(r.user.coins === 0, '코인 변경이 유저 계정에 반영');

  // 스킨 전체 해금
  r = await api('/admin/unlock-all', { username: '민수' }, adminTok);
  const unlocked = (await api('/me', null, tok)).user;
  ok(r.status === 200 && CHAR_IDS.every((c) => unlocked.owned.chars.includes(c)) && BOARD_IDS.every((b) => unlocked.owned.boards.includes(b)), '스킨 전체 해금(모든 캐릭터/보드 보유)');

  // 기록 초기화
  r = await api('/admin/reset-record', { username: '민수', mapId: 'alps' }, adminTok);
  ok(r.status === 200 && !r.account.stats.bestTimes.alps && !r.account.stats.bestScores.alps, '관리자 기록 초기화 200');
  r = await api('/leaderboard?map=alps');
  ok(r.times.length === 0 && r.scores.length === 0, '기록 초기화 후 리더보드에서 제거');
  r = await api('/admin/reset-record', { username: '민수', mapId: 'nope' }, adminTok);
  ok(r.status === 400, '없는 맵 기록 초기화 400');
  r = await api('/admin/reset-record', { username: '없는사람', mapId: 'alps' }, adminTok);
  ok(r.status === 404, '없는 계정 기록 초기화 404');

  // 계정 삭제
  r = await api('/admin/delete', { username: '패이드' }, adminTok);
  ok(r.status === 400, '관리자 본인 계정은 삭제 불가');
  r = await api('/admin/delete', { username: 'tester3' }, adminTok);
  ok(r.status === 200, '비관리자 계정 삭제 200');
  r = await api('/me', null, tok3);
  ok(r.status === 401, '삭제된 계정 토큰 무효');
  r = await api('/login', { username: 'tester3', password: 'secret3' });
  ok(r.status === 401, '삭제된 계정 로그인 불가');
  r = await api('/admin/delete', { username: 'tester3' }, adminTok);
  ok(r.status === 404, '없는 계정 삭제 404');
  r = await api('/admin/accounts', null, adminTok);
  ok(r.accounts.length === 4 && !r.accounts.some((a) => a.username === 'tester3'), '삭제 후 계정 목록에서 제거');

  // 🎁 보상 코드 발급
  r = await api('/admin/coupons', { code: 'welcome2026', coins: 500, maxUses: 2 }, adminTok);
  ok(r.status === 200 && r.coupon.code === 'WELCOME2026' && r.coupon.coins === 500 && r.coupon.maxUses === 2 && r.coupon.usedCount === 0, '보상 코드 발급(대문자 정규화)');
  r = await api('/admin/coupons', { code: 'WELCOME2026', coins: 100 }, adminTok);
  ok(r.status === 409, '중복 코드 발급 409');
  r = await api('/admin/coupons', { code: 'x', coins: 100 }, adminTok);
  ok(r.status === 400, '너무 짧은 코드 거부');
  r = await api('/admin/coupons', { code: 'BAD_CODE!', coins: 100 }, adminTok);
  ok(r.status === 400, '허용되지 않은 문자 코드 거부');
  r = await api('/admin/coupons', { code: 'BADCOINS', coins: 0 }, adminTok);
  ok(r.status === 400, '코인 0 거부');
  r = await api('/admin/coupons', { code: 'NEGCOINS', coins: -5 }, adminTok);
  ok(r.status === 400, '음수 코인 거부');
  r = await api('/admin/coupons', { code: 'UNLIMITED', coins: 250 }, adminTok);
  ok(r.status === 200 && r.coupon.maxUses === 0, 'maxUses 없으면 무제한(0)');
  r = await api('/admin/coupons', null, adminTok);
  ok(r.status === 200 && r.coupons.length === 2 && r.coupons.some((c) => c.code === 'WELCOME2026' && c.coins === 500 && c.maxUses === 2 && Array.isArray(c.usedBy) && c.createdAt > 0), '관리자 코드 목록 조회');

  // 🎁 유저 코드 사용
  r = await api('/redeem', { code: 'nope' }, tok);
  ok(r.status === 404, '없는 코드 404');
  r = await api('/redeem', { code: 'welcome2026' });
  ok(r.status === 401, '로그인 없으면 코드 사용 401');
  coinsBefore = (await api('/me', null, tok)).user.coins;
  r = await api('/redeem', { code: 'welcome2026' }, tok);
  ok(r.status === 200 && r.rewardCoins === 500 && r.user.coins === coinsBefore + 500, '유저 코드 사용 → 코인 지급');
  r = await api('/redeem', { code: 'WELCOME2026' }, tok);
  ok(r.status === 409, '같은 계정 중복 사용 409');
  r = await api('/login', { username: 'minsu', password: 'secret1' });
  const minsuTok = r.token;
  r = await api('/redeem', { code: 'Welcome2026' }, minsuTok);
  ok(r.status === 200 && r.rewardCoins === 500, '다른 유저 사용 성공(대소문자 무시)');
  r = await api('/redeem', { code: 'WELCOME2026' }, tok2);
  ok(r.status === 410, '최대 인원 초과 시 410');
  r = await api('/redeem', { code: 'UNLIMITED' }, adminTok);
  ok(r.status === 200 && r.rewardCoins === 250, '관리자 본인도 보상 코드 사용 가능');
  r = await api('/admin/coupons', null, adminTok);
  const wc = r.coupons.find((c) => c.code === 'WELCOME2026');
  ok(wc.usedCount === 2 && wc.usedBy.length === 2 && wc.usedBy.includes('민수') && wc.usedBy.includes('minsu'), '사용 횟수/사용자 목록 반영');

  // 코드 삭제
  r = await api('/admin/coupons/WELCOME2026', null, adminTok, 'DELETE');
  ok(r.status === 200, '보상 코드 삭제(DELETE) 200');
  r = await api('/redeem', { code: 'WELCOME2026' }, tok2);
  ok(r.status === 404, '삭제된 코드는 404');
  r = await api('/admin/coupons/delete', { code: 'UNLIMITED' }, adminTok);
  ok(r.status === 200, '보상 코드 삭제(POST) 200');
  r = await api('/admin/coupons', null, adminTok);
  ok(r.coupons.length === 0, '코드 목록 비어 있음');
  r = await api('/admin/coupons/delete', { code: 'UNLIMITED' }, adminTok);
  ok(r.status === 404, '없는 코드 삭제 404');

  console.log('\n[로그인 시도 제한]');
  let last;
  for (let i = 0; i < 9; i++) last = await api('/login', { username: 'minsu', password: 'bad-pass' + i });
  ok(last.status === 429, '반복 실패 시 계정 잠금(429)');
} catch (e) { fail++; console.log('테스트 예외:', e); }
srv.kill('SIGTERM');

// ---------------------------------------------------------------- Postgres 저장소 (pg-mem)
console.log('\n[Postgres 저장소 (pg-mem)]');
try {
  const { newDb } = await import('pg-mem');
  const { createStore } = await import('../store.js');
  const db = newDb();
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  let st = await createStore({ pool });
  ok(st.kind === 'postgres' && st.size() === 0, '테이블 생성 + 빈 저장소');
  st.put('abc', { username: 'Abc', coins: 5, owned: { chars: ['fox'], boards: [] } });
  st.put('abc', { username: 'Abc', coins: 9, owned: { chars: ['fox'], boards: [] } });
  st.put('xyz', { username: 'Xyz', coins: 1 });
  await st.flush();
  const st2 = await createStore({ pool });      // "재시작": 같은 DB로 다시 로드
  ok(st2.size() === 2 && st2.get('abc').coins === 9 && st2.get('abc').owned.chars[0] === 'fox', '재시작 후 DB에서 복원 (upsert 반영)');
  ok(st2.values().length === 2 && st2.values().some((a) => a.username === 'Xyz'), 'values() 전체 계정 순회');
  st2.couponPut('WELCOME', { code: 'WELCOME', coins: 100, maxUses: 2, usedBy: [], createdAt: 1 });
  await st2.flush();
  const st3 = await createStore({ pool });
  ok(st3.couponGet('WELCOME')?.coins === 100 && st3.couponValues().length === 1, '쿠폰 DB 저장 + 재시작 후 복원');
  ok(st3.couponDel('WELCOME') && st3.del('xyz') === undefined, '쿠폰/계정 삭제 호출');
  await st3.flush();
  const st4 = await createStore({ pool });
  ok(st4.size() === 1 && !st4.has('xyz') && st4.couponValues().length === 0, 'del() 후 계정/쿠폰 삭제가 DB에 반영');
} catch (e) { fail++; console.log('PG 테스트 예외:', e); }

// ---------------------------------------------------------------- 파일 저장소 쿠폰 유지
console.log('\n[파일 저장소 쿠폰 (coupons.json)]');
try {
  const { createStore } = await import('../store.js');
  const fdir = fs.mkdtempSync(path.join(os.tmpdir(), 'skiii-cp-'));
  let fst = await createStore({ dataDir: fdir });
  fst.couponPut('FILE1', { code: 'FILE1', coins: 10, maxUses: 0, usedBy: [], createdAt: 1 });
  await fst.flush();
  ok(fs.existsSync(path.join(fdir, 'coupons.json')), 'coupons.json 파일 생성');
  fst = await createStore({ dataDir: fdir });
  ok(fst.couponGet('FILE1')?.coins === 10 && fst.couponValues().length === 1, '파일 저장소 쿠폰 재시작 후 복원');
  fst.couponDel('FILE1'); await fst.flush();
  fst = await createStore({ dataDir: fdir });
  ok(fst.couponValues().length === 0 && !fst.couponGet('FILE1'), '파일 저장소 쿠폰 삭제 유지');
  fs.rmSync(fdir, { recursive: true, force: true });
} catch (e) { fail++; console.log('파일 쿠폰 테스트 예외:', e); }

fs.rmSync(DIR, { recursive: true, force: true });
console.log(fail ? `\n실패 ${fail}건` : '\n모든 계정/상점 테스트 통과');
process.exit(fail ? 1 : 0);
