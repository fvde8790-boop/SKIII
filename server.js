// SKIII 서버: 정적 파일 + WebSocket 멀티플레이 (방/대기실/준비/시작/AI 시뮬레이션)
import express from 'express';
import compression from 'compression';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';

import { mapById, diffById, MAP_IDS, DIFFICULTIES, MAX_RACERS } from './shared/maps.js';
import { CHAR_IDS, BOARD_IDS, FREE_CHARS, FREE_BOARDS } from './shared/skins.js';
import { minPlausibleTime } from './shared/rewards.js';
import { createStore } from './store.js';
import { createAuth } from './auth.js';
import crypto from 'crypto';
import { buildCourse } from './shared/course.js';
import { createRacer, stepRacer, racerSnap, DT } from './shared/sim.js';
import { createAI, aiInput, AI_NAMES, rubberPace } from './shared/ai.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const COUNTDOWN_MS = Number(process.env.SKIII_COUNTDOWN_MS || 4000);
const AFTER_FINISH_MS = Number(process.env.SKIII_AFTER_FINISH_MS || 8000);
const FIRST_FINISH_LIMIT_MS = 60000;
const RACE_CAP_MS = 6 * 60 * 1000;
const DIFF_IDS = DIFFICULTIES.map((d) => d.id);
const CHAT_EMOJIS = ['🔥', '😂', '👏', '😭', '❄️'];
const CHAT_MAX = 100;
const CHAT_HISTORY = 30;
const CHAT_MIN_GAP_MS = 1000;        // 채팅/이모지 1초당 도배 방지

// ---------------------------------------------------------------- 저장소/계정
const store = await createStore({ databaseUrl: process.env.DATABASE_URL, dataDir: process.env.DATA_DIR || path.join(__dirname, 'data') });
let secret = process.env.AUTH_SECRET;
if (!secret) {
  secret = crypto.randomBytes(32).toString('hex');
  console.warn('⚠️  AUTH_SECRET 이 없어서 임시 키를 만들었어요. 서버가 재시작되면 모두 다시 로그인해야 해요. (Render에서는 환경변수로 설정하세요)');
}
if (store.kind === 'file') console.warn('⚠️  DATABASE_URL 이 없어서 파일 저장소를 써요. Render 무료 플랜에서는 재시작/재배포 때 계정이 사라져요. README의 "계정 저장" 항목을 보세요.');
// 친구 목록의 온라인 방 접속 상태 (rooms는 아래에서 선언되지만 요청 시점에는 이미 초기화됨)
const auth = createAuth({
  store, secret,
  presence: (k) => {
    for (const r of rooms.values()) {
      for (const p of r.players.values()) if (p.userKey === k) return { roomCode: r.code, state: r.state };
      for (const s of r.spectators.values()) if (s.userKey === k) return { roomCode: r.code, state: r.state };
    }
    return null;
  },
});
console.log(`계정 저장소: ${store.kind} (계정 ${store.size()}개)`);

// ---------------------------------------------------------------- HTTP
const app = express();
app.set('trust proxy', 1);
app.use(compression());
app.use('/api', auth.router);
app.get('/healthz', (_req, res) => res.type('text').send('ok'));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules/three'), { maxAge: '7d' }));
app.use('/shared', express.static(path.join(__dirname, 'shared'), { maxAge: '5m' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

// ---------------------------------------------------------------- 유틸
const courseCache = new Map();
const getCourse = (mapId) => {
  if (!courseCache.has(mapId)) courseCache.set(mapId, buildCourse(mapById(mapId)));
  return courseCache.get(mapId);
};
const cleanName = (s, fallback) => {
  const t = String(s ?? '').replace(/[\u0000-\u001f<>&"'`]/g, '').trim().slice(0, 12);
  return t || fallback;
};
const pickId = (v, list) => (list.includes(v) ? v : list[0]);
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const rooms = new Map();
const makeCode = () => {
  for (let i = 0; i < 200; i++) {
    let c = '';
    for (let k = 0; k < 4; k++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
  return null;
};
const shuffle = (a) => {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const send = (ws, obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); };

// ---------------------------------------------------------------- 방
class Room {
  constructor(code) {
    this.code = code;
    this.players = new Map();     // id -> player
    this.spectators = new Map();  // id -> 👀 관전자 (경기 중 입장 / 완주 후 관전)
    this.hostId = null;
    this.state = 'lobby';         // lobby | countdown | race
    this.settings = { map: 'alps', diff: 'normal', fill: true };
    this.race = null;
    this.nextId = 1;
    this.timers = [];
    this.votes = new Map();       // pid -> mapId (다음 맵 투표)
    this.chat = [];               // 최근 채팅 기록 (최대 30개)
  }

  broadcast(obj) {
    const s = JSON.stringify(obj);
    for (const p of this.players.values()) if (p.ws.readyState === 1) p.ws.send(s);
    for (const v of this.spectators.values()) if (v.ws.readyState === 1) v.ws.send(s);
  }

  voteCounts() {
    const counts = {};
    for (const mapId of this.votes.values()) counts[mapId] = (counts[mapId] || 0) + 1;
    return counts;
  }
  voteTop() {
    const counts = this.voteCounts();
    let top = null, best = 0;
    for (const id of MAP_IDS) {
      const n = counts[id] || 0;
      if (n > best) { best = n; top = id; }
    }
    return top;
  }

  info() {
    return {
      t: 'room', code: this.code, hostId: this.hostId, state: this.state, settings: this.settings,
      votes: this.voteCounts(), voteTop: this.voteTop(), chat: this.chat,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, char: p.char, board: p.board, gear: p.gear, ready: p.ready, host: p.id === this.hostId,
      })),
      spectators: [...this.spectators.values()].map((s) => ({ id: s.id, name: s.name })),
    };
  }
  pushInfo() {
    const base = this.info();
    for (const p of this.players.values()) send(p.ws, { ...base, you: p.id, spectating: false, myVote: this.votes.get(p.id) || null });
    for (const s of this.spectators.values()) send(s.ws, { ...base, you: s.id, spectating: true, myVote: null });
  }

  addChat(entry) {
    this.chat.push(entry);
    if (this.chat.length > CHAT_HISTORY) this.chat.splice(0, this.chat.length - CHAT_HISTORY);
  }

  add(ws, prof) {
    const id = 'p' + this.nextId++;
    const p = { userKey: ws.user || null, id, ws, name: prof.name, char: prof.char, board: prof.board, gear: prof.gear, ready: false, snap: null, finished: false, finTime: 0 };
    this.players.set(id, p);
    if (!this.hostId) this.hostId = id;
    ws.room = this; ws.pid = id;
    return p;
  }

  // 👀 경기 중 입장한 관전자
  addSpectator(ws, prof) {
    const id = 'v' + this.nextId++;
    const v = { id, ws, userKey: ws.user || null, spectating: true, name: prof.name, char: prof.char, board: prof.board, gear: prof.gear };
    this.spectators.set(id, v);
    ws.room = this; ws.pid = id;
    return v;
  }

  // 대기실에서 관전자 → 다음 판 참가자로 전환
  promote(v) {
    if (!v || !this.spectators.has(v.id) || this.state !== 'lobby' || this.players.size >= MAX_RACERS) return null;
    this.spectators.delete(v.id);
    const p = { userKey: v.userKey, id: v.id, ws: v.ws, name: v.name, char: v.char, board: v.board, gear: v.gear, ready: false, snap: null, finished: false, finTime: 0 };
    this.players.set(p.id, p);
    if (!this.hostId) this.hostId = p.id;
    return p;
  }

  remove(id) {
    const p = this.players.get(id);
    if (!p) {
      if (!this.spectators.delete(id)) return;
      if (this.players.size === 0 && this.spectators.size === 0) { this.destroy(); return; }
      this.pushInfo();
      return;
    }
    this.players.delete(id);
    this.votes.delete(id);
    if (this.race) this.race.racers.delete(id);
    if (this.players.size === 0 && this.spectators.size === 0) { this.destroy(); return; }
    if (this.hostId === id) this.hostId = this.players.keys().next().value ?? null;
    this.pushInfo();
    if (this.state === 'lobby') this.checkAutoStart();
  }

  destroy() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.race = null;
    this.spectators.clear();
    rooms.delete(this.code);
  }

  checkAutoStart() {
    if (this.state !== 'lobby' || this.players.size < 1) return;
    if ([...this.players.values()].every((p) => p.ready)) this.start();
  }

  start() {
    if (this.state !== 'lobby') return;
    this.votes.clear();
    const humans = [...this.players.values()].slice(0, MAX_RACERS);
    const total = this.settings.fill ? MAX_RACERS : humans.length;
    const slots = shuffle([...Array(total).keys()]);
    const roster = [];
    const racers = new Map();
    const map = mapById(this.settings.map);
    const course = getCourse(map.id);
    const diff = diffById(this.settings.diff);

    humans.forEach((p, i) => {
      p.ready = false; p.snap = null; p.finished = false; p.finTime = 0;
      roster.push({ id: p.id, name: p.name, char: p.char, board: p.board, gear: p.gear, ai: false, slot: slots[i] });
      racers.set(p.id, { kind: 'human', player: p, name: p.name, char: p.char, board: p.board, gear: p.gear, slot: slots[i] });
    });
    const names = shuffle(AI_NAMES);
    for (let k = 0; humans.length + k < total; k++) {
      const i = humans.length + k;
      const id = 'a' + (k + 1);
      const name = names[k % names.length];
      const char = CHAR_IDS[(Math.floor(Math.random() * 100) + k) % CHAR_IDS.length];
      const board = BOARD_IDS[(Math.floor(Math.random() * 100) + k * 3) % BOARD_IDS.length];
      const gear = Math.random() < 0.6 ? 'board' : 'ski';
      const r = createRacer(course, id, slots[i], total);
      const ai = createAI(map.seed + Math.floor(Math.random() * 1e6), diff, k);
      r.pace = ai.pace;
      roster.push({ id, name, char, board, gear, ai: true, slot: slots[i] });
      racers.set(id, { kind: 'ai', r, ai, name, char, board, gear, slot: slots[i], finishedAt: 0 });
    }

    this.state = 'countdown';
    this.race = { course, map, diff, racers, roster, total, countdownAt: Date.now(), startedAt: 0, firstFinishAt: 0, lastHumanFinishAt: 0, tick: 0, acc: 0, last: 0 };
    this.broadcast(this.racePayload());
    this.pushInfo();
    this.timers.push(setTimeout(() => this.go(), COUNTDOWN_MS));
  }

  // 경기 중 늦게 입장한 관전자에게 보낼 레이스 정보 (남은 카운트다운/경과 시간 포함)
  racePayload(extra = {}) {
    const R = this.race;
    if (!R) return null;
    const counting = this.state === 'countdown';
    return {
      t: 'start', map: R.map.id, diff: R.diff.id, racers: R.roster, total: R.total,
      goIn: counting ? Math.max(0, COUNTDOWN_MS - (Date.now() - R.countdownAt)) : 0,
      elapsed: this.state === 'race' ? (Date.now() - R.startedAt) / 1000 : 0,
      raceState: this.state, ...extra,
    };
  }

  // 카운트다운 중인 관전자에게도 초기 위치를 보여 줄 스냅샷 행
  snapRows() {
    const R = this.race;
    if (!R) return [];
    const rows = [];
    for (const [id, e] of R.racers) {
      if (e.kind === 'ai') rows.push([id, ...racerSnap(e.r)]);
      else if (e.player.snap) rows.push([id, ...e.player.snap]);
      else {
        const init = createRacer(R.course, id, e.slot, R.total);
        rows.push([id, ...racerSnap(init)]);
      }
    }
    return rows;
  }

  go() {
    if (!this.race || this.state !== 'countdown') return;
    this.state = 'race';
    this.race.startedAt = Date.now();
    this.race.last = performance.now();
    this.broadcast({ t: 'go' });
    this.pushInfo();
  }

  // 60Hz 고정 스텝으로 AI 시뮬레이션
  update(nowPerf) {
    const R = this.race;
    if (!R || this.state !== 'race') return;
    R.acc += Math.min(0.25, (nowPerf - R.last) / 1000);
    R.last = nowPerf;

    // 러버밴딩 기준: 아직 달리는 사람 플레이어의 선두 위치
    let leader = null;
    for (const e of R.racers.values()) {
      if (e.kind === 'human' && e.player.snap && !e.player.finished) leader = Math.max(leader ?? -1e9, e.player.snap[2]);
    }

    while (R.acc >= DT) {
      R.acc -= DT;
      R.tick++;
      for (const e of R.racers.values()) {
        if (e.kind !== 'ai') continue;
        const r = e.r;
        r.pace = leader == null ? e.ai.pace : rubberPace(e.ai.pace, r.p, leader);
        stepRacer(r, aiInput(r, e.ai, R.course, DT), DT, R.course);
        r.events.length = 0;
        if (r.finished && !e.finishedAt) e.finishedAt = Date.now();
      }
      if (R.tick % 3 === 0) this.sendSnap();
    }
    this.checkEnd();
  }

  sendSnap() {
    const R = this.race;
    if (!R) return;
    this.broadcast({ t: 'snap', T: Math.round((Date.now() - R.startedAt) / 10) / 100, r: this.snapRows() });
  }

  checkEnd() {
    const R = this.race;
    const now = Date.now();
    const humans = [...R.racers.values()].filter((e) => e.kind === 'human');
    if (humans.length === 0) { this.endRace(false); return; }
    const running = humans.filter((e) => !e.player.finished);
    const aiRunning = [...R.racers.values()].some((e) => e.kind === 'ai' && !e.r.finished);
    if (running.length === 0 && (!aiRunning || now - R.lastHumanFinishAt > AFTER_FINISH_MS)) return this.endRace(true);
    if (R.firstFinishAt && now - R.firstFinishAt > FIRST_FINISH_LIMIT_MS) return this.endRace(true);
    if (now - R.startedAt > RACE_CAP_MS) return this.endRace(true);
  }

  onPlayerSnap(p, a) {
    if (this.state !== 'race' || !this.race) return;
    if (!Array.isArray(a) || a.length !== 16 || !a.every((v) => Number.isFinite(v))) return;
    p.snap = a;
    if (a[11] && !p.finished) {
      p.finished = true;
      p.finTime = Math.max(a[12], minPlausibleTime(this.race.map.id));   // 말도 안 되게 빠른 기록은 보정
      const R = this.race;
      R.lastHumanFinishAt = Date.now();
      if (!R.firstFinishAt) R.firstFinishAt = Date.now();
    }
  }

  endRace(sendResults) {
    const R = this.race;
    if (!R) return;
    const list = [];
    for (const [id, e] of R.racers) {
      if (e.kind === 'ai') {
        list.push({ id, name: e.name, char: e.char, board: e.board, gear: e.gear, ai: true, time: e.r.finished ? e.r.finTime : null, score: e.r.score | 0, p: e.r.p });
      } else {
        const s = e.player.snap;
        list.push({ id, name: e.name, char: e.char, board: e.board, gear: e.gear, ai: false, time: e.player.finished ? e.player.finTime : null, score: s ? s[13] : 0, p: s ? s[2] : 0 });
      }
    }
    list.sort((a, b) => (a.time != null && b.time != null ? a.time - b.time : a.time != null ? -1 : b.time != null ? 1 : b.p - a.p));
    list.forEach((x, i) => { x.place = i + 1; delete x.p; });
    // 로그인한 사람들에게 코인 지급 (서버가 계산)
    const rewards = {};
    if (sendResults) {
      for (const x of list) {
        const e = R.racers.get(x.id);
        if (!e || e.kind !== 'human' || !e.player.userKey) continue;
        const r = auth.grantRace(e.player.userKey, {
          place: x.place, total: list.length, score: x.score, finished: x.time != null, time: x.time,
          mapId: R.map.id, diffId: R.diff.id, online: true,
        });
        if (r) rewards[x.id] = r;
      }
    }
    if (sendResults) this.broadcast({ t: 'results', list, rewards });
    this.race = null;
    this.state = 'lobby';
    this.timers.forEach(clearTimeout); this.timers = [];
    for (const p of this.players.values()) { p.ready = false; p.snap = null; p.finished = false; }
    this.pushInfo();
  }
}

// ---------------------------------------------------------------- 연결 처리
wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.room = null; ws.pid = null; ws.msgCount = 0; ws.msgWin = Date.now();

  ws.on('message', (raw) => {
    // 간단한 속도 제한 (초당 120개)
    const now = Date.now();
    if (now - ws.msgWin > 1000) { ws.msgWin = now; ws.msgCount = 0; }
    if (++ws.msgCount > 120) return;

    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    const room = ws.room;
    const player = room ? room.players.get(ws.pid) || null : null;   // 참가자
    const me = player || (room ? room.spectators.get(ws.pid) || null : null);   // 참가자 또는 👀 관전자

    switch (m.t) {
      case 'auth': {
        if (room) return;
        const k = auth.verifyToken(m.token);
        ws.user = k;
        if (k) send(ws, { t: 'authed', user: auth.publicUser(auth.getAccount(k)) });
        else send(ws, { t: 'authfail' });
        break;
      }
      case 'create': {
        if (room) return;
        const code = makeCode();
        if (!code) return send(ws, { t: 'err', msg: '방을 만들 수 없어요. 잠시 후 다시 시도해 주세요.' });
        const r = new Room(code);
        rooms.set(code, r);
        r.settings.map = pickId(m.map, MAP_IDS);
        r.add(ws, profile(m, ws));
        r.pushInfo();
        break;
      }
      case 'join': {
        if (room) return;
        const code = String(m.code || '').toUpperCase().trim();
        const r = rooms.get(code);
        if (!r) return send(ws, { t: 'err', msg: `'${code}' 방을 찾을 수 없어요.` });
        if (r.state !== 'lobby') {
          // 👀 경기 중(카운트다운·레이스) 입장 → 관전자로 입장
          r.addSpectator(ws, profile(m, ws));
          r.pushInfo();
          if (r.race) {
            send(ws, r.racePayload({ spectating: true }));
            const T = r.state === 'race' ? Math.round((Date.now() - r.race.startedAt) / 10) / 100 : 0;
            send(ws, { t: 'snap', T, r: r.snapRows() });
          }
          break;
        }
        if (r.players.size >= MAX_RACERS) return send(ws, { t: 'err', msg: '방이 가득 찼어요 (최대 10명).' });
        r.add(ws, profile(m, ws));
        r.pushInfo();
        break;
      }
      case 'play': {
        // 대기실에서 관전자가 다음 판 참가자로 전환
        if (!me || !me.spectating) return;
        if (room.state !== 'lobby') return send(ws, { t: 'err', msg: '경기가 끝나면 참가할 수 있어요! 대기실에서 기다려 주세요.' });
        if (room.players.size >= MAX_RACERS) return send(ws, { t: 'err', msg: '방이 가득 찼어요 (최대 10명).' });
        if (!room.promote(me)) return;
        room.pushInfo();
        break;
      }
      case 'profile': {
        if (!player || room.state !== 'lobby') return;
        const pr = profile({ ...m, name: m.name ?? player.name }, ws);
        player.name = pr.name; player.char = pr.char; player.board = pr.board; player.gear = pr.gear;
        room.pushInfo();
        break;
      }
      case 'chat': {
        if (!me) return;
        if (now - (ws.lastChat || 0) < CHAT_MIN_GAP_MS) return;         // 1초당 도배 방지
        const text = String(m.text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, CHAT_MAX);
        if (!text) return;
        ws.lastChat = now;
        const entry = { id: me.id, name: me.name, text, ts: now };
        room.addChat(entry);
        room.broadcast({ t: 'chat', ...entry });
        break;
      }
      case 'react': {
        if (!me) return;
        if (now - (ws.lastReact || 0) < CHAT_MIN_GAP_MS) return;
        const emoji = String(m.emoji ?? '');
        if (!CHAT_EMOJIS.includes(emoji)) return;
        ws.lastReact = now;
        room.broadcast({ t: 'react', id: me.id, name: me.name, emoji, ts: now });
        break;
      }
      case 'vote': {
        if (!player || room.state !== 'lobby') return;
        const mapId = String(m.mapId ?? '');
        if (!MAP_IDS.includes(mapId)) return;
        if (room.votes.get(me.id) === mapId) room.votes.delete(me.id);     // 같은 맵을 한 번 더 누르면 투표 취소
        else room.votes.set(me.id, mapId);
        room.pushInfo();
        break;
      }
      case 'applyVote': {
        if (!player || room.hostId !== player.id || room.state !== 'lobby') return;
        const top = room.voteTop();
        if (!top) return;
        room.settings.map = top;
        room.votes.clear();
        for (const p of room.players.values()) p.ready = false;
        room.pushInfo();
        break;
      }
      case 'ready': {
        if (!player || room.state !== 'lobby') return;
        player.ready = !!m.v;
        room.pushInfo();
        room.checkAutoStart();
        break;
      }
      case 'settings': {
        if (!player || room.hostId !== player.id || room.state !== 'lobby') return;
        if (m.map !== undefined) {
          const nm = pickId(m.map, MAP_IDS);
          if (nm !== room.settings.map) { room.settings.map = nm; room.votes.clear(); }
        }
        if (m.diff !== undefined) room.settings.diff = pickId(m.diff, DIFF_IDS);
        if (m.fill !== undefined) room.settings.fill = !!m.fill;
        for (const p of room.players.values()) p.ready = false;
        room.pushInfo();
        break;
      }
      case 'start': {
        if (!player || room.hostId !== player.id) return;
        room.start();
        break;
      }
      case 's': {
        if (player) room.onPlayerSnap(player, m.a);
        break;
      }
      case 'leave': {
        if (room) { room.remove(ws.pid); ws.room = null; ws.pid = null; }
        break;
      }
      default: break;
    }
  });

  ws.on('close', () => {
    if (ws.room) ws.room.remove(ws.pid);
  });
  ws.on('error', () => {});
});

// 로그인한 사람: 계정 닉네임 + 보유한 스킨만 / 게스트: 무료 스킨만
function profile(m, ws) {
  const acct = ws?.user ? auth.getAccount(ws.user) : null;
  const pickSkin = (kind, id, free) => {
    if (typeof id === 'string' && auth.ownsSkin(acct, kind, id)) return id;
    return acct ? acct.equipped[kind] : free[0];
  };
  return {
    name: acct ? acct.username : cleanName(m.name, '스키어' + Math.floor(Math.random() * 90 + 10)),
    char: pickSkin('char', m.char, FREE_CHARS),
    board: pickSkin('board', m.board, FREE_BOARDS),
    gear: m.gear === 'ski' ? 'ski' : 'board',
  };
}

// ---------------------------------------------------------------- 루프
setInterval(() => {
  const t = performance.now();
  for (const r of rooms.values()) r.update(t);
}, 1000 / 60);

// 프록시(Render 등)가 유휴 연결을 끊지 않도록 핑
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

server.listen(PORT, () => console.log(`SKIII server listening on :${PORT}`));

// 종료 시 대기 중인 계정 저장을 마무리
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    try { await store.flush(); } catch (e) { console.error(e); }
    process.exit(0);
  });
}

export { server, wss };
