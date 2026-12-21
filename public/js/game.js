// 레이스 세션: 물리 스텝, AI(솔로), 원격 스냅샷 보간(온라인), 카메라, 이펙트, 이벤트→사운드/HUD
import * as THREE from 'three';
import { mapById, diffById } from '/shared/maps.js';
import { CHAR_IDS, BOARD_IDS, boardById } from '/shared/skins.js';
import { buildCourse } from '/shared/course.js';
import { createRacer, stepRacer, racerSnap, DT, P } from '/shared/sim.js';
import { createAI, aiInput, AI_NAMES, rubberPace } from '/shared/ai.js';
import { World } from './world.js';
import { RacerView } from './racerview.js';
import { FX } from './fx.js';
import { clamp, lerp, shuffle, mulberry32 } from '/shared/rng.js';
import { viewSize } from './viewport.js';

const wrapPi = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
// 리플레이 기록 반올림
const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const r3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const REPLAY_DT = 0.1;          // 약 10Hz 샘플링
const REPLAY_MAX_FRAMES = 3600; // 10Hz 기준 약 6분

// 솔로 로스터: 나 + AI 9명
export function makeSoloRoster(profile) {
  const rng = mulberry32((Math.random() * 1e9) | 0);
  const names = shuffle(rng, AI_NAMES);
  const chars = shuffle(rng, CHAR_IDS.filter((c) => c !== profile.char)).concat(shuffle(rng, CHAR_IDS));
  const boards = shuffle(rng, BOARD_IDS.filter((b) => b !== profile.board)).concat(shuffle(rng, BOARD_IDS));
  const slots = shuffle(rng, [...Array(10).keys()]);
  const roster = [{ id: 'me', name: profile.name, char: profile.char, board: profile.board, gear: profile.gear, ai: false, slot: slots[0] }];
  for (let i = 0; i < 9; i++) {
    roster.push({ id: 'a' + (i + 1), name: names[i], char: chars[i], board: boards[i], gear: rng() < 0.6 ? 'board' : 'ski', ai: true, slot: slots[i + 1] });
  }
  return roster;
}

export class Game {
  constructor({ scene, camera, audio, input, hud, settings, net, tier }) {
    Object.assign(this, { scene, camera, audio, input, hud, settings, net, tier });
    this.active = false;
    this.finishSpectating = false;   // 완주 후 남은 친구들 관전 중
    this.watchId = null;             // 👀 관전 대상 레이서 id
    this.raceTime = 0;               // 관전 중 레이스 경과 시간(서버 T)
    this.goFlash = 0;
  }

  start(cfg) {
    this.cfg = cfg;
    this.mode = cfg.mode;
    this.map = mapById(cfg.map);
    this.diff = diffById(cfg.diff);
    this.course = buildCourse(this.map);
    this.quality = this.tier();
    this.world = new World(this.scene, this.map, this.course, { quality: this.quality });
    this.fx = new FX(this.scene, [700, 1100, 1500][this.quality]);
    this.entries = new Map();
    const spectate = this.mode === 'spectate';
    const total = cfg.racers.length;
    this.total = total;
    const seedBase = (Math.random() * 1e6) | 0;
    cfg.racers.forEach((rr, i) => {
      const isMe = !spectate && rr.id === cfg.meId;
      const view = new RacerView(this.scene, { char: rr.char, board: rr.board, gear: rr.gear, name: rr.name, me: isMe });
      const e = { id: rr.id, name: rr.name, char: rr.char, board: rr.board, gear: rr.gear, ai: rr.ai, slot: rr.slot, view, me: isMe, buf: [], state: null, trail: boardById(rr.board).trail, spray: 0 };
      if (isMe || this.mode === 'solo') {
        e.sim = createRacer(this.course, rr.id, rr.slot, total);
        if (!isMe) { e.aiCtl = createAI(seedBase + i, this.diff, i); e.sim.pace = e.aiCtl.pace; }
      }
      this.entries.set(rr.id, e);
    });
    this.me = spectate ? null : this.entries.get(cfg.meId) || null;
    this.finishSpectating = false;
    this.watchId = cfg.watchId || null;
    this.raceTime = cfg.elapsed || 0;
    this.goFlash = 0;
    this.phase = spectate ? (cfg.startPhase === 'run' ? 'run' : 'intro') : 'intro';
    this.introT = 0;
    this.introDur = (cfg.goIn || 4000) / 1000;
    this.lastCd = null;
    this.acc = 0; this.clock = 0; this.sendT = 0;
    this.finishShown = false; this.finishAt = 0; this.over = false; this.paused = false;
    this.shake = 0; this.camYaw = 0; this.camPos = new THREE.Vector3(); this.camInit = false; this.camPosInit = false; this.orbit = 0;
    this.fov = 62;
    // 🎬 리플레이: 메모리에 주행 기록 저장 (맵/코스 시드 포함)
    this.replayMode = false; this.replayState = null;
    this.lastReplay = {
      mapId: this.map.id, mapSeed: this.map.seed, courseSeed: this.course.seed ?? this.map.seed,
      diffId: this.diff.id, mode: this.mode, meId: cfg.meId,
      racers: cfg.racers.map((rr) => ({ id: rr.id, name: rr.name, char: rr.char, board: rr.board, gear: rr.gear, ai: !!rr.ai })),
      frames: [], duration: 0, _last: -1,
    };
    this.input.enabled = false; this.input.clear();
    this.active = true;
    this.hud.setup({ total, map: this.map, length: this.course.length, mode: this.mode });
    this.hud.show(!spectate);
    this.world.setViewport(viewSize().h); this.fx.setViewport(viewSize().h);

    // 첫 프레임 초기화
    for (const e of this.entries.values()) if (e.sim) e.view.update(this.simState(e), 0, this.course, this.camera.position);
    this.audio.startMusic(this.map.id);

    if (this.mode === 'online' || spectate) {
      this.offs = [
        this.net.on('snap', (m) => this.onSnap(m)),
        this.net.on('go', () => this.go()),
      ];
      // 경기 중 관전 입장: start 직후 서버가 보낸 최신 스냅을 바로 반영
      if (spectate && this.net.lastSnap && performance.now() - (this.net.lastSnapAt || 0) < 1000) this.onSnap(this.net.lastSnap);
    }
  }

  stop() {
    if (!this.active) return;
    if (this.replayMode) { this.replayMode = false; this.replayState = null; }
    this.finishSpectating = false; this.watchId = null;
    this.active = false;
    this.offs?.forEach((f) => f()); this.offs = null;
    for (const e of this.entries.values()) e.view.dispose();
    this.entries.clear();
    this.fx.dispose(this.scene);
    this.world.dispose();
    this.hud.show(false);
    this.audio.silenceRide();
    this.input.enabled = false;
  }

  resize() { this.world?.setViewport(viewSize().h); this.fx?.setViewport(viewSize().h); }

  go() {
    if (this.mode === 'spectate') {
      if (this.phase === 'intro') { this.phase = 'run'; this.goFlash = 1.2; this.audio.beep(true); }
      return;
    }
    if (this.phase !== 'intro') return;
    this.phase = 'run';
    this.input.enabled = true;
    this.hud.countdown('GO!');
    this.audio.beep(true);
    this.lastCd = 0;
  }

  onSnap(m) {
    if (Number.isFinite(m.T)) this.raceTime = m.T;
    const now = performance.now();
    for (const row of m.r) {
      const id = row[0];
      const e = this.entries.get(id);
      if (!e || e.me) continue;
      e.buf.push({ at: now, a: row.slice(1) });
      if (e.buf.length > 8) e.buf.shift();
    }
  }

  // ------------------------------------------------------------ 🎬 리플레이
  recordReplay(states) {
    const rp = this.lastReplay; if (!rp || !this.me?.sim) return;
    const t = this.me.sim.t;
    if (rp._last >= 0 && t - rp._last < REPLAY_DT - 1e-6) return;
    rp._last = t;
    const racers = [];
    for (const e of this.entries.values()) {
      const s = states.get(e.id); if (!s) continue;
      racers.push({
        id: e.id, x: r2(s.x), y: r2(s.y), z: r2(-s.p), yaw: r3(s.psi), pitch: r3(s.flip || 0), roll: r3(s.spin || 0),
        speed: r1(s.v), boost: s.boosting ? 1 : 0, air: s.grounded ? 0 : 1, grab: s.grab ? 1 : 0, crash: s.crash ? 1 : 0,
      });
    }
    rp.frames.push({ t: r2(t), racers });
    if (rp.frames.length > REPLAY_MAX_FRAMES) rp.frames.shift();
    rp.duration = rp.frames[rp.frames.length - 1].t;
  }
  enterReplay() {
    const rp = this.lastReplay;
    if (!rp || !Array.isArray(rp.frames) || rp.frames.length < 2) return false;
    this.replayMode = true;
    this.replayState = { t: 0, playing: true, speed: 1, duration: rp.frames[rp.frames.length - 1].t, frames: rp.frames };
    this.camPosInit = false;
    this.input.enabled = false; this.input.clear();
    this.hud.show(false);
    this.audio.silenceRide?.();
    return true;
  }
  exitReplay() {
    this.replayMode = false; this.replayState = null;
    this.camPosInit = false;
    this.audio.silenceRide?.();
  }
  updateReplay(dt) {
    const rs = this.replayState; if (!rs) return;
    const passed = rs.playing ? dt * rs.speed : 0;
    rs.t += passed;
    if (rs.t >= rs.duration) { rs.t = rs.duration; rs.playing = false; }
    this.clock += passed;
    const frames = rs.frames;
    let i = 0;
    while (i < frames.length - 2 && frames[i + 1].t <= rs.t) i++;
    const A = frames[i], B = frames[Math.min(i + 1, frames.length - 1)];
    const k = A === B ? 0 : Math.max(0, Math.min(1, (rs.t - A.t) / Math.max(1e-4, B.t - A.t)));
    const am = new Map(A.racers.map((r) => [r.id, r]));
    const bm = new Map(B.racers.map((r) => [r.id, r]));
    const L = (a, b) => a + (b - a) * k;
    const camPos = this.camera.position;
    const makeState = (a, b) => ({
      x: L(a.x, b.x), y: L(a.y, b.y), p: -L(a.z, b.z), psi: L(a.yaw, b.yaw), v: L(a.speed, b.speed),
      spin: L(a.roll, b.roll), flip: L(a.pitch, b.pitch),
      grab: !!b.grab, grounded: !b.air, crash: !!b.crash, boosting: !!b.boost, finished: false,
    });
    let meState = null;
    for (const e of this.entries.values()) {
      const a = am.get(e.id) || bm.get(e.id), b = bm.get(e.id) || am.get(e.id);
      if (!a || !b) { e.view.group.visible = false; e.view.trail.visible = false; e.state = null; continue; }
      const s = makeState(a, b);
      e.view.group.visible = true; e.view.trail.visible = true;
      e.state = s;
      e.view.update(s, passed, this.course, camPos);
      if (e.me) meState = s;
    }
    if (!meState) {
      const first = frames[0].racers.find((r) => r.id === this.lastReplay.meId) || frames[0].racers[0];
      if (first) {
        const a = am.get(first.id) || first, b = bm.get(first.id) || first;
        meState = makeState(a, b);
      }
    }
    if (!meState) return;
    this.updateCamera(dt, meState, true);
    this.world.update(dt, this.clock, { x: meState.x, y: meState.y, p: meState.p }, this.camera);
    this.fx.update(dt);
    const sp = clamp(meState.v / 44, 0, 1);
    this.audio.setRide(rs.playing ? sp : 0, meState.grounded && !meState.crash, clamp(Math.abs(meState.psi) / 0.9, 0, 1));
  }

  // ------------------------------------------------------------ 상태 어댑터
  simState(e) {
    const r = e.sim;
    return {
      x: r.x, y: r.y, p: r.p, psi: r.psi, v: r.v, spin: r.spin, flip: r.flip, grab: r.grab, grounded: r.grounded,
      crash: r.crashT > 0, boosting: r.boostT > 0 || !!e.boostHeld, finished: r.finished,
    };
  }
  remoteState(e, now) {
    const buf = e.buf;
    if (!buf.length) return null;
    const last = buf[buf.length - 1];
    if (now - last.at > 3000) return null;
    const rt = now - 110;
    let A, B, k = 0;
    if (rt <= buf[0].at) { A = B = buf[0]; }
    else if (rt >= last.at) { A = B = last; }
    else {
      for (let i = 0; i < buf.length - 1; i++) {
        if (buf[i].at <= rt && rt <= buf[i + 1].at) { A = buf[i]; B = buf[i + 1]; k = (rt - A.at) / Math.max(1, B.at - A.at); break; }
      }
      if (!A) A = B = last;
    }
    const a = A.a, b = B.a;
    const L = (i) => lerp(a[i], b[i], k);
    const s = { x: L(0), y: L(1), p: L(2), psi: L(3), v: L(4), spin: L(5), flip: L(6), grab: !!b[7], grounded: !!b[8], crash: !!b[9], boosting: !!b[10], finished: !!b[11], finTime: b[12], score: b[13] };
    if (A === B && rt > last.at) {            // 약한 외삽
      const dt = Math.min(0.12, (rt - last.at) / 1000);
      s.p += s.v * Math.cos(s.psi) * dt; s.x += s.v * Math.sin(s.psi) * dt;
    }
    return s;
  }

  // ------------------------------------------------------------ 메인 갱신
  update(dt) {
    if (!this.active) return;
    if (this.replayMode) { this.updateReplay(dt); return; }
    dt = Math.min(dt, 0.05);
    const now = performance.now();
    if (!this.paused) this.clock += dt;
    if (this.goFlash > 0) this.goFlash = Math.max(0, this.goFlash - dt);

    // 👀 관전 모드(경기 중 입장 · 완주 후 남은 친구 관전)
    if (this.mode === 'spectate' || this.finishSpectating) {
      if (this.phase === 'intro') {
        if (!this.paused) this.introT += dt;
        if (this.mode === 'spectate' && this.introDur - this.introT <= 0) { this.phase = 'run'; this.goFlash = 1.2; this.audio.beep(true); }
      }
      this.updateSpectateViews(dt, now);
      return;
    }

    // 인트로/카운트다운
    if (this.phase === 'intro') {
      if (!this.paused) this.introT += dt;
      const remain = this.introDur - this.introT;
      const n = remain <= 3.0 ? Math.max(1, Math.ceil(remain)) : null;
      if (n !== null && n !== this.lastCd) { this.lastCd = n; this.hud.countdown(String(n)); this.audio.beep(false); }
      if (this.mode === 'solo' && remain <= 0) this.go();
    }

    // 고정 스텝
    if (!this.paused) {
      this.acc += dt;
      let guard = 0;
      while (this.acc >= DT && guard++ < 8) { this.acc -= DT; this.step(DT); }
      if (guard >= 8) this.acc = 0;
    }

    // 뷰 갱신
    const camPos = this.camera.position;
    const states = new Map();
    for (const e of this.entries.values()) {
      let s;
      if (e.sim) s = this.simState(e);
      else s = this.remoteState(e, now);
      if (!s) { e.view.group.visible = false; e.view.trail.visible = false; e.state = null; continue; }
      e.view.group.visible = true; e.view.trail.visible = true;
      e.state = s; states.set(e.id, s);
      e.view.update(s, this.paused ? 0 : dt, this.course, camPos);
      if (!this.paused) this.emitFx(e, s, dt);
    }
    // 🎬 리플레이 기록 (약 10Hz, 달리는 동안)
    if (!this.paused && (this.phase === 'run' || this.phase === 'done')) this.recordReplay(states);

    const ms = this.me.state || this.simState(this.me);
    this.updateCamera(dt, ms);
    this.world.update(dt, this.clock, { x: ms.x, y: ms.y, p: ms.p }, this.camera);
    if (!this.paused) this.fx.update(dt);

    // 사운드
    const sp = clamp(ms.v / 44, 0, 1);
    this.audio.setRide(this.phase === 'run' || this.phase === 'done' ? sp : 0, ms.grounded && !ms.crash, clamp(Math.abs(ms.psi) / 0.9, 0, 1));

    this.updateHud(ms);

    // 솔로: 완주 후 결과
    if (this.mode === 'solo' && this.finishShown && !this.over && this.clock - this.finishAt > 3.4) this.finishSolo();
  }

  // 👀 관전: 모든 레이서를 서버 스냅샷으로 보간하고 관전 대상 선수를 추격 카메라로 비춘다
  updateSpectateViews(dt, now) {
    const camPos = this.camera.position;
    for (const e of this.entries.values()) {
      const s = e.sim ? this.simState(e) : this.remoteState(e, now);
      if (!s) { e.view.group.visible = false; e.view.trail.visible = false; e.state = null; continue; }
      e.view.group.visible = true; e.view.trail.visible = true;
      e.state = s;
      e.view.update(s, this.paused ? 0 : dt, this.course, camPos);
      if (!this.paused) this.emitFx(e, s, dt);
    }
    let w = this.entries.get(this.watchId);
    if (!w || !w.state) {
      const list = [...this.entries.values()].filter((e) => e.state);
      w = list.find((e) => !e.state.finished) || list[0] || null;
      if (w) { this.watchId = w.id; this.camInit = false; this.camPosInit = false; }
    }
    if (w?.state) {
      const s = w.state;
      this.updateCamera(dt, s, true);
      this.world.update(dt, this.clock, { x: s.x, y: s.y, p: s.p }, this.camera);
      const sp = clamp(s.v / 44, 0, 1);
      this.audio.setRide((this.phase === 'run' || this.phase === 'done') ? sp : 0, s.grounded && !s.crash, clamp(Math.abs(s.psi) / 0.9, 0, 1));
    }
    if (!this.paused) this.fx.update(dt);
  }

  // 온라인 완주 후 아직 달리고 있는 다른 사람 플레이어가 있는지
  canSpectateOthers() {
    if (this.mode !== 'online' || !this.me) return false;
    for (const e of this.entries.values()) {
      if (e.me || e.ai) continue;
      if (!e.state || !e.state.finished) return true;
    }
    return false;
  }

  // 👀 완주 후 남은 친구들 관전 시작 (이미 받고 있던 스냅샷/뷰를 그대로 활용)
  beginFinishSpectate() {
    if (!this.active || this.mode !== 'online' || this.finishSpectating) return false;
    if (!this.canSpectateOthers()) return false;
    let target = null;
    for (const x of this.ranking()) {
      const e = x.e;
      if (!e.me && !e.ai && e.state && !e.state.finished) { target = e; break; }
    }
    if (!target) for (const e of this.entries.values()) if (!e.me && e.state && !e.state.finished) { target = e; break; }
    if (!target) return false;
    this.finishSpectating = true;
    this.watchId = target.id;
    this.input.enabled = false; this.input.clear();
    this.hud.show(false);
    this.camInit = false; this.camPosInit = false;
    return true;
  }

  step(dt) {
    const run = this.phase === 'run' || this.phase === 'done';
    if (!run) return;
    // 러버밴딩 기준: 사람(나)의 위치 (솔로)
    const me = this.me.sim;
    const inp = this.input.read(dt);
    this.me.boostHeld = inp.boost && me.boost > 0.001;
    stepRacer(me, inp, dt, this.course);
    this.handleEvents(this.me, me);
    if (me.finished && !this.finishShown) this.onFinished();
    if (me.finished && this.phase === 'run') this.phase = 'done';

    if (this.mode === 'solo') {
      for (const e of this.entries.values()) {
        if (e.me) continue;
        const r = e.sim;
        r.pace = me.finished ? e.aiCtl.pace : rubberPace(e.aiCtl.pace, r.p, me.p);
        stepRacer(r, aiInput(r, e.aiCtl, this.course, dt), dt, this.course);
        r.events.length = 0;
      }
    } else {
      // 온라인: 내 스냅샷 전송 (20Hz)
      this.sendT += dt;
      if (this.sendT >= 0.05) { this.sendT = 0; this.net.send({ t: 's', a: racerSnap(me) }); }
    }
  }

  // ------------------------------------------------------------ 이벤트/이펙트
  handleEvents(e, r) {
    const s = e.view.group.position;
    const y = r.y, x = r.x, z = -r.p;
    const snow = this.map.theme.snow.base;
    for (const ev of r.events) {
      switch (ev.t) {
        case 'pop': this.audio.pop(); this.fx.burst(x, y, z, snow, 8, 3, 0.5, 0.6); break;
        case 'air': this.audio.air(); break;
        case 'land': this.audio.land(ev.hard); this.fx.burst(x, y + 0.1, z, snow, ev.hard ? 26 : 12, ev.hard ? 6 : 3.5, 0.7, 0.8); break;
        case 'trick': {
          const lines = [];
          if (ev.spin) lines.push(`${ev.spin}° SPIN`);
          if (ev.flip) lines.push(ev.flip > 1 ? `FLIP ×${ev.flip}` : 'FLIP');
          if (ev.grab) lines.push('GRAB');
          this.hud.trick({ lines, pts: ev.pts, combo: ev.combo, perfect: ev.perfect });
          const level = (ev.spin / 180) + ev.flip * 2;
          this.audio.trick(Math.min(3, Math.floor(level / 2)), ev.perfect);
          this.audio.land(false);
          this.fx.burst(x, y + 0.2, z, e.trail, 34, 7.5, 0.6, 1.0, 5);
          this.fx.burst(x, y + 0.2, z, '#ffffff', 14, 5, 0.5, 0.8, 6);
          this.shake = Math.max(this.shake, 0.12);
          break;
        }
        case 'wipeout': this.audio.crash(); this.hud.toast('WIPEOUT!', 'bad'); this.fx.burst(x, y + 0.3, z, snow, 40, 8, 0.9, 1.1); this.shake = 0.7; break;
        case 'crash': this.audio.crash(); this.hud.toast('쾅! 충돌', 'bad'); this.fx.burst(x, y + 0.5, z, snow, 40, 8, 0.9, 1.1); this.shake = 0.8; break;
        case 'stumble': this.audio.stumble(); this.hud.toast('휘청!', 'bad'); this.fx.burst(x, y + 0.4, z, snow, 24, 5, 0.8, 0.9); this.shake = 0.4; break;
        case 'smash': this.audio.smash(); this.fx.burst(x, y + 0.8, z, '#ffffff', 22, 6, 0.8, 0.8); this.shake = 0.25; break;
        case 'pad': this.audio.pad(); this.audio.boost(); this.hud.toast('BOOST!', 'good'); this.hud.flash(this.map.theme.accent); this.fx.burst(x, y + 0.3, z, this.map.theme.accent, 26, 6, 0.6, 0.8, 2); break;
        default: break;
      }
    }
    r.events.length = 0;
  }

  emitFx(e, s, dt) {
    const cam = this.camera.position;
    const d = Math.hypot(cam.x - s.x, cam.z + s.p);
    if (d > 70) return;
    const near = d < 28;
    const z = -s.p;
    const sn = Math.sin(s.psi), cs = Math.cos(s.psi);
    const bx = -sn, bz = cs;     // 월드 기준 뒤쪽
    if (s.grounded && s.v > 5 && !s.crash) {
      e.spray += s.v * dt * (near ? 0.9 : 0.35) * (0.4 + Math.abs(s.psi));
      const n = Math.floor(e.spray); e.spray -= n;
      if (n > 0) this.fx.spray(s.x + bx * 0.6, s.y, z + bz * 0.6, bx, bz, s.v, this.map.theme.snow.base, Math.min(n, 4));
    }
    if (s.boosting && s.v > 10) {
      if (Math.random() < 0.9) {
        const c = e.trail;
        this.fx.emit(s.x + bx * 0.9, s.y + 0.35, z + bz * 0.9, bx * 5 + (Math.random() - 0.5), 0.5 + Math.random(), bz * 5 + (Math.random() - 0.5), 0.55, 0.35, c, 0);
      }
    }
    if (s.crash && Math.random() < 0.5) this.fx.spray(s.x, s.y + 0.3, z, bx, bz, 20, this.map.theme.snow.base, 2);
  }

  onFinished() {
    this.finishShown = true;
    this.finishAt = this.clock;
    const place = this.currentPlace();
    this.hud.finish(place, this.total, this.me.sim.finTime, this.mode === 'online' && this.canSpectateOthers());
    this.audio.finish();
    this.input.enabled = false;
    const s = this.me.sim;
    const cols = ['#ff4d6d', '#ffd23f', '#4dd2ff', '#5be37d', '#b388ff', '#ffffff'];
    for (let i = 0; i < 90; i++) this.fx.emit(s.x + (Math.random() - 0.5) * 6, s.y + 2 + Math.random() * 3, -s.p + (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 9, 4 + Math.random() * 8, (Math.random() - 0.5) * 9, 0.7, 1.8 + Math.random(), cols[i % cols.length], 7);
  }

  // 솔로 종료: 남은 AI를 빠르게 완주시켜 정확한 기록으로 순위 확정
  finishSolo() {
    this.over = true;
    this.phase = 'over';
    let guard = 0;
    const ais = [...this.entries.values()].filter((e) => !e.me);
    while (ais.some((e) => !e.sim.finished) && guard++ < 16000) {
      for (const e of ais) {
        if (e.sim.finished) continue;
        const r = e.sim;
        r.pace = e.aiCtl.pace;
        stepRacer(r, aiInput(r, e.aiCtl, this.course, DT), DT, this.course);
        r.events.length = 0;
      }
    }
    const list = [...this.entries.values()].map((e) => ({
      id: e.id, name: e.name, char: e.char, board: e.board, gear: e.gear, ai: e.ai,
      time: e.sim.finished ? e.sim.finTime : null, score: e.sim.score | 0, p: e.sim.p, me: e.me,
    }));
    list.sort((a, b) => (a.time != null && b.time != null ? a.time - b.time : a.time != null ? -1 : b.time != null ? 1 : b.p - a.p));
    list.forEach((x, i) => { x.place = i + 1; });
    this.cfg.onResults?.(list);
  }

  // ------------------------------------------------------------ 순위/HUD
  ranking() {
    const arr = [];
    for (const e of this.entries.values()) {
      const s = e.state; if (!s) continue;
      arr.push({ e, p: s.p, fin: s.finished, t: e.sim ? e.sim.finTime : s.finTime });
    }
    arr.sort((a, b) => (a.fin && b.fin ? a.t - b.t : a.fin ? -1 : b.fin ? 1 : b.p - a.p));
    return arr;
  }
  currentPlace() {
    const r = this.ranking();
    const i = r.findIndex((x) => x.e.me);
    return i < 0 ? this.total : i + 1;
  }

  updateHud(ms) {
    const rank = this.ranking();
    const place = rank.findIndex((x) => x.e.me) + 1 || this.total;
    const me = this.me.sim;
    const standings = rank.map((x) => ({ prog: clamp(x.p / this.course.length, 0, 1), color: x.e.trail, me: x.e.me }));
    let air = null;
    if (!ms.grounded && !ms.crash) {
      const deg = Math.round(Math.abs(ms.spin) * 57.3 / 10) * 10, fl = Math.abs(ms.flip) / (Math.PI * 2);
      if (deg >= 30 || fl >= 0.2) air = { deg, flips: fl };
    }
    this.hud.update({
      speed: Math.round(ms.v * 3.6), place, total: this.total, time: me.finished ? me.finTime : me.t,
      boost: me.boost, boosting: ms.boosting, score: me.score | 0, combo: me.combo, standings, air,
      phase: this.phase, remain: this.introDur - this.introT, progress: clamp(ms.p / this.course.length, 0, 1),
    });
  }

  // ------------------------------------------------------------ 카메라
  updateCamera(dt, s, replay = false) {
    const cam = this.camera, course = this.course;
    const sp = clamp(s.v / 44, 0, 1);
    const target = new THREE.Vector3(s.x, s.y + 1.1, -s.p);
    const tangent = Math.atan2(course.centerX(s.p + 12) - course.centerX(s.p - 4), 16);
    const desired = (s.psi * 0.5 + tangent * 0.5);
    if (!this.camInit) { this.camYaw = desired; this.camInit = true; }
    const lerpK = 1 - Math.exp(-3.2 * dt);
    this.camYaw += wrapPi(desired - this.camYaw) * lerpK;

    let yaw = this.camYaw, dist = 8.2 + sp * 2.6, height = 3.3 + sp * 0.8, look = 8;
    let fovT = 60 + sp * 18 + (s.boosting ? 7 : 0);

    if (replay) {
      // 리플레이: 일반 추격 카메라
    } else if (this.phase === 'intro') {
      const k = clamp(this.introT / this.introDur, 0, 1);
      const ease = 1 - Math.pow(1 - k, 3);
      yaw = this.camYaw + (1 - ease) * 2.7;
      dist = lerp(13, 8.2, ease); height = lerp(2.6, 3.3, ease); look = lerp(0, 8, ease);
    } else if (this.phase === 'over') {
      this.orbit += dt * 0.45;
      yaw = this.camYaw + Math.PI + Math.sin(this.orbit) * 0.9; dist = 11; height = 3.6; look = 0;
      fovT = 56;
    } else if (this.phase === 'done') {
      dist = 10.5; look = 4; fovT = 62;
    }

    const f = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
    const goal = target.clone().addScaledVector(f, -dist);
    goal.y += height;
    const ground = course.height(goal.x, -goal.z) + 1.4;
    if (goal.y < ground) goal.y = ground;

    if (this.phase === 'intro' || !this.camPosInit) { this.camPos.copy(goal); this.camPosInit = true; }
    else this.camPos.lerp(goal, 1 - Math.exp(-(s.grounded ? 12 : 7) * dt));
    cam.position.copy(this.camPos);

    this.shake = Math.max(0, this.shake - dt * 1.8);
    const sh = this.shake * 0.35 + (s.boosting ? 0.04 : 0) + sp * sp * 0.025;
    if (sh > 0.001) cam.position.add(new THREE.Vector3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh));

    const lookAt = target.clone().addScaledVector(f, look);
    lookAt.y += 0.4;
    cam.lookAt(lookAt);
    this.fov += (fovT - this.fov) * (1 - Math.exp(-4 * dt));
    if (Math.abs(cam.fov - this.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
