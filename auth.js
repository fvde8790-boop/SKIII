// 자체 계정 시스템: 회원가입/로그인(scrypt 해시 + 서명 토큰), 설정/키/장착 저장, 상점 구매, 레이스 보상
import crypto from 'crypto';
import { promisify } from 'util';
import express from 'express';
import { MAP_IDS, DIFFICULTIES } from './shared/maps.js';
import { skinById, isFree, GEAR_IDS, FREE_CHARS, FREE_BOARDS, STARTING_COINS } from './shared/skins.js';
import { sanitizeKeys } from './shared/keys.js';
import { sanitizeTouch } from './shared/touch.js';
import { computeReward, minPlausibleTime, MAX_SCORE } from './shared/rewards.js';

const scrypt = promisify(crypto.scrypt);
const DIFF_IDS = DIFFICULTIES.map((d) => d.id);
const TOKEN_TTL = 30 * 24 * 3600 * 1000;
const NAME_RE = /^[A-Za-z0-9가-힣_-]{2,12}$/;
const SETTING_VALUES = { quality: ['auto', 'high', 'medium', 'low'], showFps: ['on', 'off'], music: ['on', 'off'], sound: ['on', 'off'], autoFs: ['on', 'off'] };

export function createAuth({ store, secret }) {
  const key = (name) => name.toLowerCase();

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
  function publicUser(a) {
    return {
      username: a.username, coins: a.coins,
      owned: { chars: [...new Set([...FREE_CHARS, ...a.owned.chars])], boards: [...new Set([...FREE_BOARDS, ...a.owned.boards])] },
      equipped: a.equipped, settings: a.settings, keys: a.keys, touch: sanitizeTouch(a.touch), stats: a.stats,
    };
  }
  const save = (a) => store.put(key(a.username), a);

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
    st.races++;
    if (r.finished) {
      if (r.place === 1) st.wins++;
      if (r.place <= 3) st.podiums++;
      st.totalScore += Math.max(0, r.score | 0);
      if (r.time > 0 && (!st.bestTimes[r.mapId] || r.time < st.bestTimes[r.mapId])) st.bestTimes[r.mapId] = Math.round(r.time * 100) / 100;
    }
    save(a);
    return { reward, coins: a.coins };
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
        stats: { races: 0, wins: 0, podiums: 0, totalScore: 0, bestTimes: {} },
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
      const k = key(username.trim());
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

  return { router, makeToken, verifyToken, getAccount, publicUser, ownsSkin, grantRace, key };
}
