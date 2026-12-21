// 자체 계정 시스템: 회원가입/로그인(scrypt 해시 + 서명 토큰), 설정/키/장착 저장, 상점 구매, 레이스 보상, 관리자, 리더보드, 보상 코드
import crypto from 'crypto';
import { promisify } from 'util';
import express from 'express';
import { MAP_IDS, DIFFICULTIES } from './shared/maps.js';
import { skinById, isFree, CHAR_IDS, BOARD_IDS, GEAR_IDS, FREE_CHARS, FREE_BOARDS, STARTING_COINS } from './shared/skins.js';
import { sanitizeKeys } from './shared/keys.js';
import { sanitizeTouch } from './shared/touch.js';
import { computeReward, minPlausibleTime, MAX_SCORE } from './shared/rewards.js';
import { kstDay, freshDaily, recordDaily, missionsView, claimReward } from './shared/missions.js';

const scrypt = promisify(crypto.scrypt);
const DIFF_IDS = DIFFICULTIES.map((d) => d.id);
const TOKEN_TTL = 30 * 24 * 3600 * 1000;
const NAME_RE = /^[A-Za-z0-9가-힣_-]{2,12}$/;
const COUPON_RE = /^[A-Z0-9_-]{2,20}$/;
const SETTING_VALUES = { quality: ['auto', 'high', 'medium', 'low'], showFps: ['on', 'off'], music: ['on', 'off'], sound: ['on', 'off'], autoFs: ['on', 'off'] };

export function createAuth({ store, secret, presence }) {
  const key = (name) => String(name ?? '').trim().toLowerCase();
  const ADMIN_NAME = (process.env.ADMIN_NAME || '패이드').toLowerCase();
  const isAdmin = (a) => !!a && key(a.username) === ADMIN_NAME;

  // ---------------------------------------------------------- 토큰
  const b64 = (buf) => Buffer.from(buf).toString('base64url');
  const sig = (body) => crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const makeToken = (k) => { const body = b64(JSON.stringify({ u: k, exp: Date.now() + TOKEN_TTL })); return `${body}.${sig(body)}`; };
  function verifyToken(tok) {
    if (typeof tok !== 'string') return null;
    const [body, s] = tok.split('.');
    if (!body || !s) return null;
    const good = sig(body);
    if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;
    try {
      const p = JSON.parse(Buffer.from(body, 'base64url').toString());
      if (!p.u || p.exp < Date.now()) return null;
      return store.has(p.u) ? p.u : null;
    } catch { return null; }
  }

  // ---------------------------------------------------------- 계정 헬퍼
  const getAccount = (k) => (k ? store.get(k) : null);
  const owned = (acct, kind) => (kind === 'char' ? acct.owned.chars : acct.owned.boards);
  function ownsSkin(acct, kind, id) {
    if (!skinById(kind, id)) return false;
    if (isFree(kind, id)) return true;
    return !!acct && owned(acct, kind).includes(id);
  }
  // ---------------------------------------------------------- 👥 친구
  // 계정에 friends / friendRequests(받은 요청) / sentRequests(보낸 요청) — 키(소문자 닉네임) 배열
  function ensureFriends(a) {
    if (!Array.isArray(a.friends)) a.friends = [];
    if (!Array.isArray(a.friendRequests)) a.friendRequests = [];
    if (!Array.isArray(a.sentRequests)) a.sentRequests = [];
    const clean = (list) => [...new Set(list.filter((x) => typeof x === 'string' && x))];
    a.friends = clean(a.friends);
    a.friendRequests = clean(a.friendRequests);
    a.sentRequests = clean(a.sentRequests);
    return a;
  }
  const friendName = (k) => store.get(k)?.username || null;
  function friendView(a) {
    ensureFriends(a);
    return {
      friends: a.friends.map((k) => {
        const acct = store.get(k);
        if (!acct) return null;
        const p = presence ? presence(k) : null;
        return { username: acct.username, roomCode: p?.roomCode || null, state: p?.state || null };
      }).filter(Boolean),
      requests: a.friendRequests.map(friendName).filter(Boolean).map((username) => ({ username })),
      sent: a.sentRequests.map(friendName).filter(Boolean).map((username) => ({ username })),
    };
  }
  function publicUser(a) {
    ensureFriends(a);
    return {
      username: a.username, coins: a.coins, admin: isAdmin(a),
      owned: { chars: [...new Set([...FREE_CHARS, ...a.owned.chars])], boards: [...new Set([...FREE_BOARDS, ...a.owned.boards])] },
      equipped: a.equipped, settings: a.settings, keys: a.keys, touch: sanitizeTouch(a.touch), stats: a.stats,
      friends: { count: a.friends.filter((k) => store.has(k)).length, requests: a.friendRequests.filter((k) => store.has(k)).length, sent: a.sentRequests.filter((k) => store.has(k)).length },
      missions: missionsView(a),
    };
  }
  const save = (a) => store.put(key(a.username), a);

  // 관리자 패널용 계정 요약
  function adminAccount(a) {
    const chars = [...new Set([...FREE_CHARS, ...a.owned.chars])];
    const boards = [...new Set([...FREE_BOARDS, ...a.owned.boards])];
    const st = a.stats || {};
    return {
      username: a.username, coins: a.coins, admin: isAdmin(a), createdAt: a.createdAt || 0,
      skinCount: chars.length + boards.length, owned: { chars, boards },
      stats: {
        races: st.races || 0, wins: st.wins || 0, podiums: st.podiums || 0, totalScore: st.totalScore || 0,
        bestTimes: st.bestTimes || {}, bestScores: st.bestScores || {},
      },
    };
  }
  function listAccounts() {
    return store.values().map(adminAccount).sort((x, y) => x.createdAt - y.createdAt);
  }

  function validName(n) { return typeof n === 'string' && NAME_RE.test(n); }
  function validPass(p) { return typeof p === 'string' && p.length >= 6 && p.length <= 64; }

  async function hashPass(pass, saltHex) {
    const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
    const h = await scrypt(pass, salt, 64);
    return { salt: salt.toString('hex'), hash: h.toString('hex') };
  }

  // ---------------------------------------------------------- 레이스 보상 / 통계
  function grantRace(k, r) {
    const a = getAccount(k);
    if (!a) return null;
    const reward = computeReward(r);
    a.coins += reward;
    const st = a.stats;
    if (!st.bestTimes || typeof st.bestTimes !== 'object') st.bestTimes = {};      // 옛 계정 안전 초기화
    if (!st.bestScores || typeof st.bestScores !== 'object') st.bestScores = {};
    if (typeof st.finishes !== 'number') st.finishes = st.races || 0;      // 옛 계정 안전 초기화
    st.races++;
    if (r.finished) {
      st.finishes++;
      if (r.place === 1) st.wins++;
      if (r.place <= 3) st.podiums++;
      const sc = Math.max(0, r.score | 0);
      st.totalScore += sc;
      if (r.time > 0 && (!st.bestTimes[r.mapId] || r.time < st.bestTimes[r.mapId])) st.bestTimes[r.mapId] = Math.round(r.time * 100) / 100;
      if (sc > 0 && (!st.bestScores[r.mapId] || sc > st.bestScores[r.mapId])) st.bestScores[r.mapId] = sc;
    }
    recordDaily(a, r);                       // 오늘 날짜(KST)로 자동 리셋 + 데일리 미션 진행도 갱신
    save(a);
    return { reward, coins: a.coins };
  }

  // ---------------------------------------------------------- 리더보드
  function leaderboard(mapId) {
    const times = [], scores = [];
    for (const a of store.values()) {
      const st = a.stats || {};
      const t = st.bestTimes?.[mapId];
      if (typeof t === 'number' && t > 0) times.push({ username: a.username, time: Math.round(t * 100) / 100 });
      const s = st.bestScores?.[mapId];
      if (typeof s === 'number' && s > 0) scores.push({ username: a.username, score: Math.floor(s) });
    }
    times.sort((x, y) => x.time - y.time || x.username.localeCompare(y.username));
    scores.sort((x, y) => y.score - x.score || x.username.localeCompare(y.username));
    return { times: times.slice(0, 10), scores: scores.slice(0, 10) };
  }

  // ---------------------------------------------------------- 쿠폰(보상 코드) 헬퍼
  const normCode = (c) => String(c ?? '').trim().toUpperCase();
  const couponView = (c) => ({
    code: c.code, coins: c.coins, maxUses: c.maxUses || 0, usedCount: (c.usedBy || []).length,
    usedBy: [...(c.usedBy || [])], createdAt: c.createdAt || 0, createdBy: c.createdBy || '',
  });
  function listCoupons() {
    return store.couponValues().map(couponView).sort((x, y) => y.createdAt - x.createdAt);
  }

  // ---------------------------------------------------------- 속도 제한
  const hits = new Map();
  function limited(bucket, id, max, windowMs) {
    const now = Date.now(), k = bucket + ':' + id;
    let h = hits.get(k);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(k, h); }
    return ++h.n > max;
  }
  setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (h.reset < now) hits.delete(k); }, 60000).unref();
  const failed = new Map();      // username key -> {n, reset}

  // ---------------------------------------------------------- 라우터
  const router = express.Router();
  router.use(express.json({ limit: '16kb' }));

  const authed = (req, res, next) => {
    const h = req.headers.authorization || '';
    const k = verifyToken(h.startsWith('Bearer ') ? h.slice(7) : '');
    if (!k) return res.status(401).json({ error: '로그인이 필요해요.' });
    req.acct = getAccount(k);
    next();
  };
  const adminOnly = (req, res, next) => {
    if (!isAdmin(req.acct)) return res.status(403).json({ error: '관리자만 사용할 수 있어요.' });
    next();
  };

  router.post('/register', async (req, res) => {
    try {
      if (limited('reg', req.ip, 8, 3600e3)) return res.status(429).json({ error: '가입 시도가 너무 많아요. 잠시 후 다시 해 주세요.' });
      const { username, password } = req.body || {};
      if (!validName(username)) return res.status(400).json({ error: '닉네임은 2~12자의 한글/영문/숫자/_/- 만 쓸 수 있어요.' });
      if (!validPass(password)) return res.status(400).json({ error: '비밀번호는 6자 이상이어야 해요.' });
      const k = key(username);
      if (store.has(k)) return res.status(409).json({ error: '이미 사용 중인 닉네임이에요.' });
      const { salt, hash } = await hashPass(password);
      if (store.has(k)) return res.status(409).json({ error: '이미 사용 중인 닉네임이에요.' });
      const a = {
        username, salt, hash, coins: STARTING_COINS, createdAt: Date.now(), lastReward: 0,
        owned: { chars: [], boards: [] },
        equipped: { char: FREE_CHARS[0], board: FREE_BOARDS[0], gear: 'board' },
        settings: {}, keys: sanitizeKeys(null),
        stats: { races: 0, finishes: 0, wins: 0, podiums: 0, totalScore: 0, bestTimes: {}, bestScores: {} },
        daily: freshDaily(kstDay()), achievementsClaimed: [],
        friends: [], friendRequests: [], sentRequests: [],
      };
      save(a);
      res.json({ token: makeToken(k), user: publicUser(a) });
    } catch (e) { console.error(e); res.status(500).json({ error: '서버 오류가 발생했어요.' }); }
  });

  router.post('/login', async (req, res) => {
    try {
      if (limited('login', req.ip, 20, 600e3)) return res.status(429).json({ error: '로그인 시도가 너무 많아요. 10분 뒤에 다시 해 주세요.' });
      const { username, password } = req.body || {};
      if (typeof username !== 'string' || typeof password !== 'string') return res.status(400).json({ error: '닉네임과 비밀번호를 입력해 주세요.' });
      const k = key(username);
      const f = failed.get(k);
      if (f && f.reset > Date.now() && f.n >= 8) return res.status(429).json({ error: '이 계정은 잠시 잠겼어요. 10분 뒤에 다시 해 주세요.' });
      const a = getAccount(k);
      const { hash } = await hashPass(password, a ? a.salt : 'ab'.repeat(16));   // 없는 계정도 같은 시간을 쓰게 함
      const ok = a && hash.length === a.hash.length && crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(a.hash, 'hex'));
      if (!ok) {
        const cur = f && f.reset > Date.now() ? f : { n: 0, reset: Date.now() + 600e3 };
        cur.n++; failed.set(k, cur);
        return res.status(401).json({ error: '닉네임 또는 비밀번호가 맞지 않아요.' });
      }
      failed.delete(k);
      res.json({ token: makeToken(k), user: publicUser(a) });
    } catch (e) { console.error(e); res.status(500).json({ error: '서버 오류가 발생했어요.' }); }
  });

  router.get('/me', authed, (req, res) => res.json({ user: publicUser(req.acct) }));

  // 장착/설정/키 저장
  router.post('/sync', authed, (req, res) => {
    const a = req.acct, b = req.body || {};
    if (b.equipped && typeof b.equipped === 'object') {
      const e = b.equipped;
      if (ownsSkin(a, 'char', e.char)) a.equipped.char = e.char;
      if (ownsSkin(a, 'board', e.board)) a.equipped.board = e.board;
      if (GEAR_IDS.includes(e.gear)) a.equipped.gear = e.gear;
    }
    if (b.settings && typeof b.settings === 'object') {
      for (const [k, vals] of Object.entries(SETTING_VALUES)) if (vals.includes(b.settings[k])) a.settings[k] = b.settings[k];
    }
    if (b.keys && typeof b.keys === 'object') a.keys = sanitizeKeys(b.keys);
    if (b.touch && typeof b.touch === 'object') a.touch = sanitizeTouch(b.touch);
    save(a);
    res.json({ user: publicUser(a) });
  });

  // 상점 구매
  router.post('/buy', authed, (req, res) => {
    const a = req.acct;
    const { kind, id } = req.body || {};
    const skin = skinById(kind, id);
    if (!skin) return res.status(400).json({ error: '없는 상품이에요.' });
    if (ownsSkin(a, kind, id)) return res.status(409).json({ error: '이미 가지고 있어요.' });
    if (a.coins < skin.price) return res.status(402).json({ error: `코인이 부족해요. (${skin.price - a.coins} 코인 더 필요)` });
    a.coins -= skin.price;
    owned(a, kind).push(id);
    save(a);
    res.json({ user: publicUser(a) });
  });

  // 솔로 결과 → 코인 (서버가 금액을 계산, 비현실적인 기록/연속 요청은 거부)
  router.post('/solo-result', authed, (req, res) => {
    const a = req.acct, b = req.body || {};
    const { map, diff } = b;
    const place = Number(b.place), time = Number(b.time), score = Number(b.score);
    if (!MAP_IDS.includes(map) || !DIFF_IDS.includes(diff)) return res.status(400).json({ error: '잘못된 요청이에요.' });
    if (!Number.isInteger(place) || place < 1 || place > 10) return res.status(400).json({ error: '잘못된 순위예요.' });
    if (!(time >= minPlausibleTime(map)) || time > 900) return res.status(400).json({ error: '기록이 올바르지 않아요.' });
    if (!(score >= 0) || score > MAX_SCORE) return res.status(400).json({ error: '점수가 올바르지 않아요.' });
    const now = Date.now();
    if (now - (a.lastReward || 0) < 20000) return res.status(429).json({ error: '보상은 20초에 한 번만 받을 수 있어요.' });
    a.lastReward = now;
    const r = grantRace(key(a.username), { place, total: 10, score: Math.floor(score), finished: true, time, mapId: map, diffId: diff, online: false });
    res.json({ reward: r.reward, user: publicUser(a) });
  });

  // ⚡ 데일리 미션 & 🏅 업적 보상 수령
  router.post('/missions/claim', authed, (req, res) => {
    const a = req.acct;
    const { kind, id } = req.body || {};
    const result = claimReward(a, kind, id);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    a.coins += result.rewardCoins;
    save(a);
    res.json({ rewardCoins: result.rewardCoins, kind, id, user: publicUser(a) });
  });

  // ---------------------------------------------------------- 글로벌 리더보드 (공개)
  router.get('/leaderboard', (req, res) => {
    const mapId = String(req.query.map || '');
    if (!MAP_IDS.includes(mapId)) return res.status(400).json({ error: '없는 코스예요.' });
    res.json({ map: mapId, bestTimesUpdatedAt: Date.now(), ...leaderboard(mapId) });
  });

  // ---------------------------------------------------------- 보상 코드 사용
  router.post('/redeem', authed, (req, res) => {
    const a = req.acct;
    const code = normCode(req.body?.code);
    if (!COUPON_RE.test(code)) return res.status(400).json({ error: '코드는 2~20자의 영문/숫자/_/- 만 쓸 수 있어요.' });
    const c = store.couponGet(code);
    if (!c) return res.status(404).json({ error: '없는 코드예요. 코드를 다시 확인해 주세요.' });
    const k = key(a.username);
    const usedBy = Array.isArray(c.usedBy) ? c.usedBy : (c.usedBy = []);
    if (usedBy.includes(k)) return res.status(409).json({ error: '이미 사용한 코드예요.' });
    if (c.maxUses > 0 && usedBy.length >= c.maxUses) return res.status(410).json({ error: '코드를 다 써 버렸어요. (선착순 마감)' });
    usedBy.push(k);
    a.coins += c.coins;
    save(a);
    store.couponPut(code, c);
    res.json({ rewardCoins: c.coins, user: publicUser(a) });
  });

  // ---------------------------------------------------------- 👥 친구 API
  const resolveFriend = (req, res) => {
    const raw = req.body?.username;
    const k = typeof raw === 'string' ? key(raw) : '';
    if (!k) { res.status(400).json({ error: '닉네임을 입력해 주세요.' }); return null; }
    if (k === key(req.acct.username)) { res.status(400).json({ error: '본인에게는 할 수 없어요.' }); return null; }
    const acct = getAccount(k);
    if (!acct) { res.status(404).json({ error: '없는 사용자예요.' }); return null; }
    ensureFriends(req.acct); ensureFriends(acct);
    return { k, acct };
  };

  router.get('/friends', authed, (req, res) => res.json(friendView(req.acct)));

  router.post('/friends/request', authed, (req, res) => {
    const t = resolveFriend(req, res); if (!t) return;
    const a = req.acct, meK = key(a.username);
    if (a.friends.includes(t.k)) return res.status(409).json({ error: '이미 친구예요.' });
    // 상대가 이미 나에게 요청을 보내 뒀다면 → 즉시 쌍방 친구 수락
    if (a.friendRequests.includes(t.k) || t.acct.sentRequests.includes(meK)) {
      a.friendRequests = a.friendRequests.filter((x) => x !== t.k);
      t.acct.sentRequests = t.acct.sentRequests.filter((x) => x !== meK);
      if (!a.friends.includes(t.k)) a.friends.push(t.k);
      if (!t.acct.friends.includes(meK)) t.acct.friends.push(meK);
      save(a); save(t.acct);
      return res.json({ ok: true, accepted: true, ...friendView(a), user: publicUser(a) });
    }
    if (a.sentRequests.includes(t.k) || t.acct.friendRequests.includes(meK)) return res.status(409).json({ error: '이미 친구 요청을 보냈어요.' });
    a.sentRequests.push(t.k);
    t.acct.friendRequests.push(meK);
    save(a); save(t.acct);
    res.json({ ok: true, accepted: false, ...friendView(a), user: publicUser(a) });
  });

  router.post('/friends/accept', authed, (req, res) => {
    const t = resolveFriend(req, res); if (!t) return;
    const a = req.acct, meK = key(a.username);
    if (!a.friendRequests.includes(t.k)) return res.status(404).json({ error: '친구 요청이 없어요.' });
    a.friendRequests = a.friendRequests.filter((x) => x !== t.k);
    t.acct.sentRequests = t.acct.sentRequests.filter((x) => x !== meK);
    if (!a.friends.includes(t.k)) a.friends.push(t.k);
    if (!t.acct.friends.includes(meK)) t.acct.friends.push(meK);
    save(a); save(t.acct);
    res.json({ ok: true, ...friendView(a), user: publicUser(a) });
  });

  router.post('/friends/reject', authed, (req, res) => {
    const t = resolveFriend(req, res); if (!t) return;
    const a = req.acct, meK = key(a.username);
    if (!a.friendRequests.includes(t.k)) return res.status(404).json({ error: '친구 요청이 없어요.' });
    a.friendRequests = a.friendRequests.filter((x) => x !== t.k);
    t.acct.sentRequests = t.acct.sentRequests.filter((x) => x !== meK);
    save(a); save(t.acct);
    res.json({ ok: true, ...friendView(a), user: publicUser(a) });
  });

  router.post('/friends/remove', authed, (req, res) => {
    const t = resolveFriend(req, res); if (!t) return;
    const a = req.acct, meK = key(a.username);
    if (!a.friends.includes(t.k)) return res.status(404).json({ error: '친구가 아니에요.' });
    const without = (list, x) => list.filter((y) => y !== x);
    a.friends = without(a.friends, t.k);
    t.acct.friends = without(t.acct.friends, meK);
    a.friendRequests = without(a.friendRequests, t.k);
    a.sentRequests = without(a.sentRequests, t.k);
    t.acct.friendRequests = without(t.acct.friendRequests, meK);
    t.acct.sentRequests = without(t.acct.sentRequests, meK);
    save(a); save(t.acct);
    res.json({ ok: true, ...friendView(a), user: publicUser(a) });
  });

  // ---------------------------------------------------------- 관리자 전용
  const admin = express.Router();
  admin.use(authed, adminOnly);

  admin.get('/accounts', (_req, res) => res.json({ accounts: listAccounts() }));

  admin.post('/coins', (req, res) => {
    const b = req.body || {};
    const target = getAccount(key(b.username));
    if (!target) return res.status(404).json({ error: '없는 계정이에요.' });
    if (b.coins !== undefined && b.coins !== null) {
      const v = Number(b.coins);
      if (!Number.isFinite(v)) return res.status(400).json({ error: '코인 값이 올바르지 않아요.' });
      target.coins = Math.max(0, Math.round(v));
    } else {
      const d = Number(b.delta);
      if (!Number.isFinite(d) || d === 0) return res.status(400).json({ error: 'delta 값이 올바르지 않아요.' });
      target.coins = Math.max(0, target.coins + Math.round(d));
    }
    save(target);
    res.json({ account: adminAccount(target) });
  });

  admin.post('/unlock-all', (req, res) => {
    const target = getAccount(key(req.body?.username));
    if (!target) return res.status(404).json({ error: '없는 계정이에요.' });
    target.owned.chars = [...new Set([...target.owned.chars, ...CHAR_IDS])];
    target.owned.boards = [...new Set([...target.owned.boards, ...BOARD_IDS])];
    save(target);
    res.json({ account: adminAccount(target) });
  });

  admin.post('/delete', (req, res) => {
    const k = key(req.body?.username);
    const target = getAccount(k);
    if (!target) return res.status(404).json({ error: '없는 계정이에요.' });
    if (isAdmin(target)) return res.status(400).json({ error: '관리자 계정은 삭제할 수 없어요.' });
    store.del(k);
    // 삭제된 계정을 친구/요청 목록에서도 정리
    for (const other of store.values()) {
      if (!Array.isArray(other.friends) && !Array.isArray(other.friendRequests) && !Array.isArray(other.sentRequests)) continue;
      ensureFriends(other);
      const nf = other.friends.filter((x) => x !== k); const nr = other.friendRequests.filter((x) => x !== k); const ns = other.sentRequests.filter((x) => x !== k);
      if (nf.length !== other.friends.length || nr.length !== other.friendRequests.length || ns.length !== other.sentRequests.length) {
        other.friends = nf; other.friendRequests = nr; other.sentRequests = ns; save(other);
      }
    }
    res.json({ ok: true });
  });

  admin.post('/reset-record', (req, res) => {
    const b = req.body || {};
    const target = getAccount(key(b.username));
    if (!target) return res.status(404).json({ error: '없는 계정이에요.' });
    const mapId = b.mapId || b.map;
    if (!MAP_IDS.includes(mapId)) return res.status(400).json({ error: '없는 코스예요.' });
    const st = target.stats || (target.stats = {});
    if (!st.bestTimes || typeof st.bestTimes !== 'object') st.bestTimes = {};
    if (!st.bestScores || typeof st.bestScores !== 'object') st.bestScores = {};
    delete st.bestTimes[mapId];
    delete st.bestScores[mapId];
    save(target);
    res.json({ account: adminAccount(target) });
  });

  // 보상 코드 발급/목록/삭제
  admin.post('/coupons', (req, res) => {
    const b = req.body || {};
    const code = normCode(b.code);
    if (!COUPON_RE.test(code)) return res.status(400).json({ error: '코드는 2~20자의 영문/숫자/_/- 만 쓸 수 있어요.' });
    const coins = Number(b.coins);
    if (!Number.isInteger(coins) || coins < 1 || coins > 100000000) return res.status(400).json({ error: '코인은 1 이상의 정수여야 해요.' });
    let maxUses = b.maxUses === undefined || b.maxUses === null || b.maxUses === '' ? 0 : Number(b.maxUses);
    if (!Number.isInteger(maxUses) || maxUses < 0 || maxUses > 1000000) return res.status(400).json({ error: '최대 인원은 0(무제한) 또는 양의 정수여야 해요.' });
    if (store.couponGet(code)) return res.status(409).json({ error: '이미 있는 코드예요.' });
    const c = { code, coins, maxUses, usedBy: [], createdAt: Date.now(), createdBy: req.acct.username };
    store.couponPut(code, c);
    res.json({ coupon: couponView(c) });
  });

  admin.get('/coupons', (_req, res) => res.json({ coupons: listCoupons() }));

  const deleteCoupon = (req, res) => {
    const code = normCode(req.params?.code || req.body?.code);
    if (!COUPON_RE.test(code)) return res.status(400).json({ error: '코드가 올바르지 않아요.' });
    if (!store.couponDel(code)) return res.status(404).json({ error: '없는 코드예요.' });
    res.json({ ok: true });
  };
  admin.delete('/coupons/:code', deleteCoupon);
  admin.post('/coupons/delete', deleteCoupon);

  router.use('/admin', admin);

  return { router, makeToken, verifyToken, getAccount, publicUser, ownsSkin, grantRace, key, isAdmin, listAccounts, leaderboard };
}
