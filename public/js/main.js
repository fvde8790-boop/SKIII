// SKIII 앱 진입점: 렌더러/쇼룸/화면 전환/온라인 흐름
import * as THREE from 'three';
import { mapById, MAPS } from '/shared/maps.js';
import { buildCourse } from '/shared/course.js';
import { World } from './world.js';
import { RacerView } from './racerview.js';
import { Game, makeSoloRoster } from './game.js';
import { GameAudio } from './audio.js';
import { Input } from './input.js';
import { Net } from './net.js';
import { UI, HUD } from './ui.js';

const $ = (s) => document.querySelector(s);
const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const coarse = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 520;

class App {
  constructor() {
    this.profile = load('skiii.profile', { name: '스키어' + (10 + Math.floor(Math.random() * 90)), char: 'rookie', board: 'classic', gear: 'board' });
    this.settings = load('skiii.settings', { quality: coarse ? 'low' : 'high', music: 'on', sound: 'on' });
    this.soloCfg = load('skiii.solo', { map: 'alps', diff: 'normal' });
    if (!MAPS.some((m) => m.id === this.soloCfg.map)) this.soloCfg.map = 'alps';
    this.room = null; this.onlineStatus = ''; this.pendingCode = '';

    // 렌더러
    this.canvas = $('#gl');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.3, 2600);
    this.applyQuality();

    this.audio = new GameAudio();
    this.audio.musicOn = this.settings.music === 'on';
    this.audio.muted = this.settings.sound === 'off';
    this.input = new Input();
    this.hud = new HUD();
    this.net = new Net();
    this.ui = new UI(this);
    this.game = new Game({ scene: this.scene, camera: this.camera, audio: this.audio, input: this.input, hud: this.hud, settings: this.settings, net: this.net });
    this.showroom = null; this.showT = 0; this.shiftX = 0;

    this.bindGlobal();
    this.bindNet();
    this.resize();
    addEventListener('resize', () => this.resize());
    this.clock = new THREE.Clock();
    this.initialMap();
  }

  applyQuality() {
    const low = this.settings.quality === 'low';
    this.renderer.setPixelRatio(low ? Math.min(devicePixelRatio, 1.25) : Math.min(devicePixelRatio, 2));
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.game?.resize();
    this.showroom?.world.setViewport(h);
    this.applyViewShift();
  }

  bindGlobal() {
    const unlock = () => { this.audio.unlock(); if (!this.audio.timer && !this.game.active) this.audio.startMusic('menu'); };
    addEventListener('pointerdown', unlock, { once: false });
    addEventListener('keydown', unlock);
    this.input.onPause = () => this.togglePause();
    $('#h-pause').addEventListener('click', () => this.togglePause());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.game.active && this.game.mode === 'solo' && !this.game.paused && this.game.phase !== 'over') this.togglePause(true); });
    if (coarse) addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ------------------------------------------------------------ 쇼룸(메뉴 배경)
  initialMap() {
    const q = new URLSearchParams(location.search).get('room');
    this.buildShowroom(this.soloCfg.map);
    this.ui.show('title');
    $('#loading').classList.add('out');
    setTimeout(() => $('#loading').remove(), 700);
    if (q && /^[A-Za-z]{4}$/.test(q)) { this.pendingCode = q.toUpperCase(); history.replaceState(null, '', location.pathname); this.openOnline(); }
    this.clock.start();
    this.loop();
  }

  buildShowroom(mapId) {
    this.disposeShowroom();
    const map = mapById(mapId);
    const course = buildCourse(map);
    const world = new World(this.scene, map, course, { quality: this.settings.quality === 'low' ? 0 : 1 });
    world.setViewport(innerHeight);
    this.renderer.toneMappingExposure = map.theme.light.exposure;
    this.showroom = { map, course, world, view: null, p: 14 };
    this.showroomRider();
  }
  disposeShowroom() {
    if (!this.showroom) return;
    this.showroom.view?.dispose();
    this.showroom.world.dispose();
    this.showroom = null;
  }
  showroomMap(id) { if (!this.showroom || this.showroom.map.id !== id) this.buildShowroom(id); }
  showroomRider() {
    const s = this.showroom; if (!s) return;
    s.view?.dispose();
    s.view = new RacerView(this.scene, { char: this.profile.char, board: this.profile.board, gear: this.profile.gear, name: null, me: true });
  }
  applyViewShift() {
    const w = innerWidth, h = innerHeight;
    const wide = w > 900;
    const shift = wide ? ({ title: -0.2, custom: -0.2 }[this.ui?.current] ?? 0) : 0;
    if (shift === 0 && this.shiftX === 0 && !this.camera.view) return;
    this.shiftX = shift;
    if (this.game?.active || shift === 0) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, shift * w, 0, w, h);
  }

  updateShowroom(dt) {
    const s = this.showroom; if (!s) return;
    this.showT += dt;
    const t = this.showT;
    const p = s.p, x = s.course.centerX(p);
    const y = s.course.height(x, p);
    const state = { x, y, p, psi: 0, v: 0, spin: t * 0.55, flip: 0, grab: false, grounded: true, crash: false, boosting: false, finished: false };
    s.view.update(state, dt, s.course, this.camera.position);
    const a = Math.sin(t * 0.17) * 0.95;
    const R = this.ui.current === 'custom' ? 4.6 : 6.4;
    this.camera.position.set(x + Math.sin(a) * R, y + 2.1 + Math.sin(t * 0.3) * 0.25, -p + Math.cos(a) * R);
    this.camera.lookAt(x, y + 1.15, -p);
    if (this.camera.fov !== 54) { this.camera.fov = 54; this.camera.updateProjectionMatrix(); }
    this.applyViewShift();
    s.world.update(dt, t, { x, y, p }, this.camera);
  }

  goTitle() {
    this.stopGame();
    this.net.send({ t: 'leave' }); this.room = null;
    this.ensureShowroom();
    this.ui.show('title');
    this.applyViewShift();
  }
  ensureShowroom(mapId) {
    if (!this.showroom || (mapId && this.showroom.map.id !== mapId)) this.buildShowroom(mapId || this.soloCfg.map);
  }

  // ------------------------------------------------------------ 게임 시작/종료
  async beginGame(cfg) {
    const ld = document.createElement('div');
    ld.className = 'overlay'; ld.style.zIndex = 80; ld.innerHTML = '<div class="loader"><div class="logo-sm">SKIII</div><div class="ld-bar"><i></i></div><p>코스 준비 중…</p></div>';
    document.body.appendChild(ld);
    await new Promise((r) => setTimeout(r, 60));
    this.ui.hideAll();
    this.disposeShowroom();
    this.camera.clearViewOffset(); this.shiftX = 0;
    this.renderer.toneMappingExposure = mapById(cfg.map).theme.light.exposure;
    this.game.start(cfg);
    this.camera.fov = 60; this.camera.updateProjectionMatrix();
    $('#touch').classList.toggle('hidden', !coarse);
    await new Promise((r) => setTimeout(r, 120));
    ld.remove();
  }
  stopGame() {
    if (this.game.active) this.game.stop();
    $('#touch').classList.add('hidden');
    $('#pause').classList.add('hidden');
    this.audio.startMusic('menu');
  }

  async startSolo() {
    this.saveSolo();
    this.audio.unlock();
    const roster = makeSoloRoster(this.profile);
    await this.beginGame({
      mode: 'solo', map: this.soloCfg.map, diff: this.soloCfg.diff, racers: roster, meId: 'me', goIn: 4300,
      onResults: (list) => { this.ui.showResults(list, 'me', 'solo'); },
    });
  }

  togglePause(force) {
    const g = this.game;
    if (!g.active || g.phase === 'over') return;
    const el = $('#pause');
    const show = force ?? el.classList.contains('hidden');
    if (!show) { el.classList.add('hidden'); g.paused = false; return; }
    const solo = g.mode === 'solo';
    el.innerHTML = `<div class="panel glass"><h2>${solo ? '일시정지' : '메뉴'}</h2>
      <div class="keys"><div><kbd>←</kbd><kbd>→</kbd> 조향 · <kbd>↓</kbd> 웅크리기(가속)</div><div><kbd>Space</kbd> 점프 · 공중에서 <b>누르고 있으면 그랩</b></div><div>공중: <kbd>←</kbd><kbd>→</kbd> 스핀 · <kbd>↑</kbd><kbd>↓</kbd> 플립</div><div><kbd>Shift</kbd> 부스트 (트릭 성공으로 충전)</div><div>착지할 때 몸이 똑바로 돌아와 있어야 성공!</div></div>
      <div class="col"><button class="btn go big" id="pz-resume">계속하기</button><button class="btn ghost" id="pz-quit">${solo ? '레이스 포기하고 나가기' : '방으로 나가기'}</button></div></div>`;
    el.classList.remove('hidden');
    if (solo) g.paused = true;
    this.input.clear();
    $('#pz-resume').onclick = () => this.togglePause(false);
    $('#pz-quit').onclick = () => { el.classList.add('hidden'); if (solo) this.goTitle(); else this.leaveRoom(); };
  }

  // ------------------------------------------------------------ 설정/프로필
  saveProfile() { save('skiii.profile', this.profile); }
  saveSolo() { save('skiii.solo', this.soloCfg); }
  setSetting(k, v) {
    this.settings[k] = v; save('skiii.settings', this.settings);
    if (k === 'quality') this.applyQuality();
    if (k === 'music') { this.audio.musicOn = v === 'on'; }
    if (k === 'sound') this.audio.setMuted(v === 'off');
  }

  // ------------------------------------------------------------ 온라인
  bindNet() {
    const n = this.net;
    n.on('room', (m) => {
      const prev = this.room;
      this.room = m;
      if (!prev) { this.audio.join(); }
      else if (m.players.length > prev.players.length) this.audio.join();
      if (this.ui.current === 'online' || this.ui.current === 'lobby') {
        if (m.state === 'lobby' || !this.game.active) {
          if (!prev || prev.settings.map !== m.settings.map) this.ensureShowroomForRoom(m.settings.map);
          if (this.ui.current !== 'lobby') { this.ensureShowroomForRoom(m.settings.map); this.ui.show('lobby'); this.applyViewShift(); }
          else this.ui.render_lobby();
        }
      } else if (this.ui.current === 'results') {
        // 결과 화면을 보는 중에는 유지
      }
      if (prev && prev.players.find((p) => p.id === m.you)?.ready === false && m.players.find((p) => p.id === m.you)?.ready) this.audio.ready();
    });
    n.on('err', (m) => { this.ui.toast(m.msg, true); this.onlineStatus = m.msg; this.ui.setOnlineStatus(m.msg); });
    n.on('start', (m) => this.onlineStart(m));
    n.on('results', (m) => {
      if (!this.game.active) return;
      this.game.phase = 'over'; this.game.over = true; this.input.enabled = false;
      $('#pause').classList.add('hidden');
      this.ui.showResults(m.list, this.room?.you, 'online');
    });
    n.on('close', () => {
      if (this.room || this.game.active) { this.ui.toast('서버 연결이 끊겼어요', true); this.room = null; this.goTitle(); }
    });
  }
  ensureShowroomForRoom(mapId) { if (!this.showroom || this.showroom.map.id !== mapId) this.buildShowroom(mapId); }

  async ensureConnected() {
    this.onlineStatus = '서버에 연결하는 중…'; this.ui.setOnlineStatus(this.onlineStatus);
    try { await this.net.connect(); this.onlineStatus = ''; this.ui.setOnlineStatus(''); return true; }
    catch { this.onlineStatus = '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요. (무료 서버는 깨어나는 데 30초쯤 걸릴 수 있어요)'; this.ui.setOnlineStatus(this.onlineStatus); return false; }
  }
  openOnline() { this.ui.show('online'); if (this.pendingCode) { const c = this.pendingCode; this.pendingCode = ''; document.getElementById('code-in').value = c; this.joinRoom(c); } }
  async createRoom() {
    if (!(await this.ensureConnected())) return;
    this.net.send({ t: 'create', ...this.profile, map: this.soloCfg.map });
  }
  async joinRoom(code) {
    if (!(await this.ensureConnected())) return;
    this.net.send({ t: 'join', code, ...this.profile });
  }
  toggleReady() {
    const me = this.room?.players.find((p) => p.id === this.room.you);
    this.net.send({ t: 'ready', v: !me?.ready });
  }
  startRoom() { this.net.send({ t: 'start' }); }
  roomSettings(s) { this.net.send({ t: 'settings', ...s }); }
  leaveRoom() {
    this.net.send({ t: 'leave' }); this.room = null;
    this.net.close();
    this.goTitle();
  }
  copyLink() {
    const url = `${location.origin}/?room=${this.room.code}`;
    const ok = () => this.ui.toast('초대 링크를 복사했어요! 친구에게 보내 보세요 🎿');
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(ok, () => this.ui.toast(url));
    else this.ui.toast(url);
  }
  async onlineStart(m) {
    if (this.game.active) return;
    await this.beginGame({ mode: 'online', map: m.map, diff: m.diff, racers: m.racers, meId: this.room.you, goIn: m.goIn });
  }
  resultsAgain() {
    if (this.game.mode === 'solo') { this.stopGame(); this.startSolo(); return; }
    // 온라인: 대기실로
    this.stopGame();
    this.ensureShowroomForRoom(this.room?.settings.map || 'alps');
    this.ui.show('lobby'); this.applyViewShift();
  }

  // ------------------------------------------------------------ 루프
  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(this.clock.getDelta(), 0.1);
    if (this.game.active) this.game.update(dt);
    else this.updateShowroom(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

const app = new App();
window.__skiii = app;   // 디버깅용
