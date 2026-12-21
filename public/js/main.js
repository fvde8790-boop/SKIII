// SKIII 앱 진입점: 렌더러/쇼룸/화면 전환/온라인 흐름
import * as THREE from 'three';
import { mapById, MAPS } from '/shared/maps.js';
import { buildCourse } from '/shared/course.js';
import { World } from './world.js';
import { RacerView } from './racerview.js';
import { Game, makeSoloRoster } from './game.js';
import { GameAudio } from './audio.js';
import { Input, keyLabel } from './input.js';
import { Net } from './net.js';
import { UI, HUD } from './ui.js';
import { Account } from './account.js';
import { detectTier, resolveTier, PerfMonitor, TIER_NAMES } from './perf.js';
import { applyTouch, editTouch } from './touchlayout.js';
import { sanitizeTouch } from '/shared/touch.js';
import { DEFAULT_KEYS, sanitizeKeys } from '/shared/keys.js';
import { FREE_CHARS, FREE_BOARDS, skinById } from '/shared/skins.js';
import { applyViewport, viewSize, lockLandscape } from './viewport.js';
import { installTouchScroll } from './touchscroll.js';

applyViewport();   // html.rot / 논리 브레이크포인트 클래스 초기화
const $ = (s) => document.querySelector(s);
const load = (k, d) => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const coarse = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 520;

class App {
  constructor() {
    this.profile = load('skiii.profile', { name: '스키어' + (10 + Math.floor(Math.random() * 90)), char: 'rookie', board: 'classic', gear: 'board' });
    this.settings = load('skiii.settings', { quality: 'auto', music: 'on', sound: 'on', autoFs: 'off', showFps: 'on' });
    if (!['auto', 'high', 'medium', 'low'].includes(this.settings.quality)) this.settings.quality = 'auto';
    this.detected = detectTier();
    this.keys = sanitizeKeys(load('skiii.keys', DEFAULT_KEYS));
    this.preview = null;
    this.touch = sanitizeTouch(load('skiii.touch', null));
    this.account = new Account();
    this.clampProfile();
    this.soloCfg = load('skiii.solo', { map: 'alps', diff: 'normal' });
    if (!MAPS.some((m) => m.id === this.soloCfg.map)) this.soloCfg.map = 'alps';
    this.room = null; this.onlineStatus = ''; this.pendingCode = '';

    // 렌더러
    this.canvas = $('#gl');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: resolveTier(this.settings.quality, this.detected) >= 1, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = resolveTier(this.settings.quality, this.detected) >= 2 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.perf = new PerfMonitor({
      onScale: () => this.applyQuality(),
      onSlow: () => { const w = this.game?.world; if (w?.setShadows) { w.setShadows(false); this.ui.toast('성능을 위해 그림자를 껐어요'); } },
    });
    this.perf.setShow(this.settings.showFps !== 'off');
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.3, 2600);
    this.applyQuality();

    this.audio = new GameAudio();
    this.audio.musicOn = this.settings.music === 'on';
    this.audio.muted = this.settings.sound === 'off';
    this.input = new Input(this.keys);
    this.hud = new HUD();
    this.net = new Net();
    this.ui = new UI(this);
    this.game = new Game({ scene: this.scene, camera: this.camera, audio: this.audio, input: this.input, hud: this.hud, settings: this.settings, net: this.net, tier: () => this.tier() });
    this.showroom = null; this.showT = 0; this.shiftX = 0;

    this.account.onChange = () => { if (['title', 'menu', 'shop', 'account', 'custom', 'friends'].includes(this.ui.current)) this.ui.show(this.ui.current); };
    applyTouch(this.touch);
    installTouchScroll();   // html.rot 90° 회전 상태에서 설정·패널 터치 스크롤 보정
    this.bindGlobal();
    this.bindNet();
    this.resize();
    addEventListener('resize', () => this.resize());
    addEventListener('orientationchange', () => this.resize());
    try { screen.orientation?.addEventListener?.('change', () => this.resize()); } catch {}
    this.clock = new THREE.Clock();
    this.account.init().then((u) => { if (u) this.applyUser(true); });
    this.initialMap();
  }

  // ------------------------------------------------------------ 계정/스킨 소유
  owns(kind, id) {
    const u = this.account.user;
    const free = kind === 'char' ? FREE_CHARS : FREE_BOARDS;
    return free.includes(id) || !!u?.owned?.[kind + 's']?.includes(id);
  }
  clampProfile() {
    if (!this.owns('char', this.profile.char)) this.profile.char = 'rookie';
    if (!this.owns('board', this.profile.board)) this.profile.board = 'classic';
  }
  // 서버 계정 데이터를 로컬 상태에 반영
  applyUser(initial) {
    const u = this.account.user; if (!u) return;
    this.profile.name = u.username;
    Object.assign(this.profile, u.equipped);
    this.settings = { ...this.settings, ...u.settings }; save('skiii.settings', this.settings);
    this.touch = sanitizeTouch(u.touch); save('skiii.touch', this.touch); applyTouch(this.touch);
    this.keys = sanitizeKeys(u.keys); save('skiii.keys', this.keys); this.input.setBinds(this.keys);
    this.audio.musicOn = this.settings.music === 'on'; this.audio.setMuted(this.settings.sound === 'off');
    this.game.settings = this.settings;
    this.applyQuality(); this.saveProfile(false);
    this.showroomRider();
    if (initial && this.ui.current) this.ui.show(this.ui.current);
  }
  async doAuth(kind, u, p) {
    await this.account.auth(kind, u, p);
    this.applyUser();
    this.ui.toast(kind === 'register' ? `환영해요, ${u}! 300 🪙를 받았어요` : `${u}님, 어서 와요!`);
    this.ui.show('title');
  }
  logout() {
    this.account.logout(); this.net.authed = false;
    this.profile.name = '스키어' + (10 + Math.floor(Math.random() * 90));
    this.clampProfile(); this.saveProfile(false); this.showroomRider();
    this.ui.toast('로그아웃했어요'); this.ui.show('title');
  }
  syncPayload() { return { equipped: { char: this.profile.char, board: this.profile.board, gear: this.profile.gear }, settings: this.settings, keys: this.keys, touch: this.touch }; }
  queueSync() { this.account.queueSync(() => this.syncPayload()); }

  // 상점
  previewSkin(kind, id) { this.preview = { [kind]: id }; this.showroomRider(); }
  // 🎁 보상 코드 사용
  async redeemCode(code) {
    const j = await this.account.redeem(code);
    this.audio.ready?.();
    this.ui.toast(`🎁 ${Number(j.rewardCoins).toLocaleString()} 🪙 받았어요!`);
    return j;
  }
  // ⚡ 미션 · 업적 보상 수령
  async claimMission(kind, id) {
    const j = await this.account.claimMission(kind, id);
    this.audio.ready?.();
    return j;
  }
  async buySkin(kind, id) {
    try {
      await this.account.buy(kind, id);
      this.audio.ready?.();
      this.ui.toast(`${skinById(kind, id).name} 구매 완료! 🎉`);
      this.equip(kind, id);
    } catch (e) { this.ui.toast(e.message, true); }
    this.ui.render_shop();
  }
  equip(kind, id) {
    if (!this.owns(kind, id)) return;
    this.profile[kind] = id; this.saveProfile(); this.preview = null; this.showroomRider();
  }

  // 키 배치
  setKey(a, i, code) {
    const k = this.keys;
    const prev = k[a][i];
    if (code) for (const [oa, arr] of Object.entries(k)) arr.forEach((c, oi) => { if (c === code && !(oa === a && oi === i)) k[oa][oi] = prev; });   // 충돌 시 자리 교환
    k[a][i] = code;
    this.keys = sanitizeKeys(k); this.input.setBinds(this.keys);
    save('skiii.keys', this.keys); this.queueSync();
  }
  // 터치 버튼 배치 편집: 설정 화면을 잠시 숨기고 실제 버튼을 끌어서 옮김
  editTouchLayout() {
    this.ui.hideAll(); this.input.editing = true; this.input.clear();
    editTouch(this.touch, {
      onChange: (l) => { this.touch = sanitizeTouch(l); save('skiii.touch', this.touch); this.queueSync(); },
      onDone: () => { this.input.editing = false; $('#touch').classList.add('hidden'); this.ui.show('settings'); },
    });
  }
  resetKeys() { this.keys = sanitizeKeys(DEFAULT_KEYS); this.input.setBinds(this.keys); save('skiii.keys', this.keys); this.queueSync(); }

  // 전체 화면 (PC + 안드로이드). 아이폰 사파리는 API가 없어서 홈 화면 추가 안내
  isFs() { return !!(document.fullscreenElement || document.webkitFullscreenElement) || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true; }
  async toggleFullscreen() {
    const d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) {
      try { (d.exitFullscreen || d.webkitExitFullscreen).call(d); screen.orientation?.unlock?.(); } catch {}
      return;
    }
    if (navigator.standalone === true || matchMedia('(display-mode: fullscreen)').matches) { this.ui.toast('이미 전체 화면 앱으로 실행 중이에요'); return; }
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) { this.ui.toast('아이폰은 공유 버튼 → "홈 화면에 추가"로 전체 화면 앱처럼 쓸 수 있어요'); return; }
    try {
      await req.call(el, { navigationUI: 'hide' });
      lockLandscape();
    } catch { this.ui.toast('전체 화면으로 전환하지 못했어요', true); }
  }

  applyQuality() {
    const cap = [1.25, 1.5, 2][this.tier()];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, cap) * (this.perf?.scale ?? 1));
    if (this.perf) { const { w, h } = viewSize(); this.renderer.setSize(w, h, false); }
  }
  tier() { return resolveTier(this.settings.quality, this.detected); }
  tierLabel() { return TIER_NAMES[this.tier()]; }

  resize() {
    applyViewport();
    const { w, h } = viewSize();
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
    // 첫 터치/클릭에 가로 화면 고정 시도 (지원 브라우저/PWA)
    let orientTried = false;
    const firstGesture = () => { if (orientTried) return; orientTried = true; lockLandscape(); };
    addEventListener('pointerdown', firstGesture, { once: true });
    addEventListener('click', firstGesture, { once: true });
    addEventListener('keydown', firstGesture, { once: true });
    this.input.onPause = () => this.togglePause();
    this.input.onFullscreen = () => this.toggleFullscreen();
    $('#h-fs').addEventListener('click', () => this.toggleFullscreen());
    $('#h-pause').addEventListener('click', () => this.togglePause());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.game.active && this.game.mode === 'solo' && !this.game.paused && this.game.phase !== 'over') this.togglePause(true); });
    // 🎬 리플레이 컨트롤 바
    $('#rp-play')?.addEventListener('click', () => this.toggleReplayPause());
    $('#rp-speed')?.addEventListener('click', () => this.toggleReplaySpeed());
    const seek = $('#rp-seek');
    seek?.addEventListener('input', () => this.seekReplay(Number(seek.value) / 1000));
    seek?.addEventListener('pointerdown', () => { this.ui.rpSeeking = true; });
    addEventListener('pointerup', () => { this.ui.rpSeeking = false; });
    $('#rp-exit')?.addEventListener('click', () => this.exitReplay());
    // 👀 관전 컨트롤 바
    $('#sp-prev')?.addEventListener('click', () => this.cycleSpectate(-1));
    $('#sp-next')?.addEventListener('click', () => this.cycleSpectate(1));
    $('#sp-exit')?.addEventListener('click', () => this.leaveRoom());
    $('#sp-chips')?.addEventListener('click', (e) => { const b = e.target.closest('[data-rid]'); if (b) this.watchRacer(b.dataset.rid); });
    $('#sp-chat-toggle')?.addEventListener('click', () => {
      const box = $('#sp-chat'); if (!box) return;
      const show = box.classList.contains('hidden');
      box.classList.toggle('hidden', !show);
      const tg = $('#sp-chat-toggle'); if (tg) tg.textContent = show ? '💬 채팅 닫기' : '💬 채팅';
      if (show) { const inp = $('#chat-in', box); inp?.focus(); const log = $('#chat-log', box); if (log) log.scrollTop = log.scrollHeight; }
    });
    // 완주 배너의 👀 관전하기
    $('#h-finish')?.addEventListener('click', (e) => { if (e.target.closest('#h-watch')) this.startFinishSpectate(); });
    addEventListener('keydown', (e) => {
      if (!this.game.replayMode) return;
      if (e.code === 'Space') { e.preventDefault(); this.toggleReplayPause(); }
      else if (e.code === 'Escape') this.exitReplay();
    });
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
    const world = new World(this.scene, map, course, { quality: this.tier() });
    world.setViewport(viewSize().h);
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
    s.view = new RacerView(this.scene, { char: this.preview?.char || this.profile.char, board: this.preview?.board || this.profile.board, gear: this.profile.gear, name: null, me: true });
  }
  applyViewShift() {
    const { w, h } = viewSize();
    const wide = w > 900;
    const shift = wide ? ({ title: -0.2, custom: -0.2, shop: -0.2 }[this.ui?.current] ?? 0) : 0;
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
    const R = ['custom', 'shop'].includes(this.ui.current) ? 4.6 : 6.4;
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
    lockLandscape();   // 솔로·온라인·커스텀 모두 게임 시작 시 가로 고정
    const ld = document.createElement('div');
    ld.className = 'overlay'; ld.style.zIndex = 80; ld.innerHTML = '<div class="loader"><div class="logo-sm"><img class="logo-sm-mark" src="/icons/skiii-mark.svg" alt="" aria-hidden="true"><span class="logo-sm-txt">SKIII</span></div><div class="ld-bar"><i></i></div><p>코스 준비 중…</p></div>';
    ($('#app') || document.body).appendChild(ld);
    await new Promise((r) => setTimeout(r, 60));
    if (this.game.replayMode) { this.game.exitReplay(); this.ui.hideReplayBar(); }
    this.ui.hideSpectate();
    this.ui.hideAll();
    this.disposeShowroom();
    this.camera.clearViewOffset(); this.shiftX = 0;
    this.renderer.toneMappingExposure = mapById(cfg.map).theme.light.exposure;
    this.hud.setHelp(this.input);
    this.game.start(cfg);
    this.camera.fov = 60; this.camera.updateProjectionMatrix();
    $('#touch').classList.toggle('hidden', !coarse);
    await new Promise((r) => setTimeout(r, 120));
    ld.remove();
  }
  stopGame() {
    if (this.game.replayMode) { this.game.exitReplay(); this.ui.hideReplayBar(); }
    if (this.game.active) this.game.stop();
    this.ui.hideSpectate();
    $('#touch').classList.add('hidden');
    $('#pause').classList.add('hidden');
    this.audio.startMusic('menu');
  }

  async startSolo() {
    this.saveSolo();
    this.audio.unlock();
    const roster = makeSoloRoster(this.profile);
    if (this.settings.autoFs === 'on' && !this.isFs()) this.toggleFullscreen();
    await this.beginGame({
      mode: 'solo', map: this.soloCfg.map, diff: this.soloCfg.diff, racers: roster, meId: 'me', goIn: 4300,
      onResults: (list) => this.soloDone(list),
    });
  }

  async soloDone(list) {
    this.ui.showResults(list, 'me', 'solo', undefined, this.soloCfg.map);
    const me = list.find((x) => x.id === 'me');
    if (!this.account.user) return;
    if (me?.time == null) { this.ui.setReward(0); return; }
    try {
      const r = await this.account.reportSolo({ map: this.soloCfg.map, diff: this.soloCfg.diff, place: me.place, time: me.time, score: Math.round(me.score) });
      this.ui.setReward(r.reward);
    } catch (e) { const el = document.getElementById('res-rw'); if (el) el.textContent = e.message; }
  }

  togglePause(force) {
    const g = this.game;
    if (!g.active || g.phase === 'over') return;
    const el = $('#pause');
    const show = force ?? el.classList.contains('hidden');
    if (!show) { el.classList.add('hidden'); g.paused = false; return; }
    const solo = g.mode === 'solo';
    const k = (a) => this.input.binds[a].filter(Boolean).map((c) => `<kbd>${keyLabel(c)}</kbd>`).join('');
    el.innerHTML = `<div class="panel glass"><h2>${solo ? '일시정지' : '메뉴'}</h2>
      <div class="keys"><div>${k('left')}${k('right')} 조향 · ${k('down')} 웅크리기(가속)</div><div>${k('jump')} 점프 · 공중에서 <b>누르고 있으면 그랩</b></div><div>공중: ${k('left')}${k('right')} 스핀 · ${k('up')}${k('down')} 플립</div><div>${k('boost')} 부스트 (트릭 성공으로 충전)</div><div>착지할 때 몸이 똑바로 돌아와 있어야 성공!</div></div>
      <div class="col"><button class="btn go big" id="pz-resume">계속하기</button><button class="btn" id="pz-fs">⛶ 전체 화면</button><button class="btn ghost" id="pz-quit">${solo ? '레이스 포기하고 나가기' : '방으로 나가기'}</button></div></div>`;
    el.classList.remove('hidden');
    if (solo) g.paused = true;
    this.input.clear();
    $('#pz-fs').onclick = () => this.toggleFullscreen();
    $('#pz-resume').onclick = () => this.togglePause(false);
    $('#pz-quit').onclick = () => { el.classList.add('hidden'); if (solo) this.goTitle(); else this.leaveRoom(); };
  }

  // ------------------------------------------------------------ 설정/프로필
  saveProfile(sync = true) { save('skiii.profile', this.profile); if (sync) this.queueSync(); }
  saveSolo() { save('skiii.solo', this.soloCfg); }
  setSetting(k, v) {
    this.settings[k] = v; save('skiii.settings', this.settings); this.queueSync();
    if (k === 'quality') { this.perf.scale = 1; this.applyQuality(); this.perf.reset(3); this.perf.slowFired = false; }
    if (k === 'showFps') this.perf.setShow(v !== 'off');
    if (k === 'music') { this.audio.musicOn = v === 'on'; }
    if (k === 'sound') this.audio.setMuted(v === 'off');
  }

  // ------------------------------------------------------------ 온라인
  bindNet() {
    const n = this.net;
    n.on('room', (m) => {
      const prev = this.room;
      this.room = m;
      if (!prev) { this.audio.join(); this.ui.chatDraft = ''; }
      else if (m.players.length > prev.players.length) this.audio.join();
      const cur = this.ui.current;
      if (cur === 'results') {
        // 결과 화면을 보는 중에는 유지
      } else if (m.spectating) {
        if (m.state === 'lobby') {
          if (cur === 'lobby') this.ui.render_lobby();
          else if (this.game.active && this.game.mode === 'spectate') {
            // 결과 없이 경기가 끝난 경우(참가자 전원 퇴장 등) → 대기실로
            this.stopGame();
            this.ensureShowroomForRoom(m.settings.map);
            this.ui.show('lobby'); this.applyViewShift();
          }
        } else if (cur === 'lobby' && this.ui.current) {
          this.ui.render_lobby();
        }
        // 경기 중 늦게 입장한 관전자는 뒤따라 오는 start 메시지로 관전 화면에 들어감
      } else if (m.state === 'lobby') {
        if (cur === 'online' || cur === 'lobby' || cur === 'friends' || (cur === null && !this.game.active)) {
          if (!prev || prev.settings.map !== m.settings.map) this.ensureShowroomForRoom(m.settings.map);
          if (cur === 'lobby') this.ui.render_lobby();
          else { this.ensureShowroomForRoom(m.settings.map); this.ui.show('lobby'); this.applyViewShift(); }
        }
      } else if (cur === 'lobby') {
        this.ui.render_lobby();
      }
      if (prev && prev.players.find((p) => p.id === m.you)?.ready === false && m.players.find((p) => p.id === m.you)?.ready) this.audio.ready();
    });
    n.on('err', (m) => { this.ui.toast(m.msg, true); this.onlineStatus = m.msg; this.ui.setOnlineStatus(m.msg); });
    n.on('chat', (m) => this.ui.appendChat(m));
    n.on('react', (m) => this.ui.floatEmoji(m.emoji, m.name));
    n.on('start', (m) => this.onlineStart(m));
    n.on('results', (m) => {
      if (!this.game.active) return;
      this.ui.hideSpectate();
      this.game.phase = 'over'; this.game.over = true; this.game.finishSpectating = false; this.input.enabled = false;
      $('#pause').classList.add('hidden');
      const rw = m.rewards?.[this.room?.you];
      if (rw && this.account.user) { this.account.user.coins = rw.coins; this.account.refresh(); }
      this.ui.showResults(m.list, this.room?.you, 'online', rw ? rw.reward : null, this.room?.settings?.map || this.soloCfg.map);
    });
    n.on('close', () => {
      n.authed = false;
      if (this.room || this.game.active) { this.ui.toast('서버 연결이 끊겼어요', true); this.room = null; this.goTitle(); }
    });
  }
  ensureShowroomForRoom(mapId) { if (!this.showroom || this.showroom.map.id !== mapId) this.buildShowroom(mapId); }

  async ensureConnected() {
    this.onlineStatus = '서버에 연결하는 중…'; this.ui.setOnlineStatus(this.onlineStatus);
    try {
      await this.net.connect();
      if (this.account.token && !this.net.authed) await this.netAuth();
      this.onlineStatus = ''; this.ui.setOnlineStatus(''); return true;
    }
    catch { this.onlineStatus = '서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요. (무료 서버는 깨어나는 데 30초쯤 걸릴 수 있어요)'; this.ui.setOnlineStatus(this.onlineStatus); return false; }
  }
  netAuth() {
    return new Promise((res) => {
      const offs = [];
      const done = (ok) => { offs.forEach((f) => f()); clearTimeout(t); if (!ok) { this.account.logout(); this.ui.toast('로그인이 만료됐어요. 게스트로 진행해요', true); } res(); };
      offs.push(this.net.on('authed', () => { this.net.authed = true; done(true); }));
      offs.push(this.net.on('authfail', () => done(false)));
      const t = setTimeout(() => done(true), 3000);
      this.net.send({ t: 'auth', token: this.account.token });
    });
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
  // 💬 채팅 · 이모지 · 🗳️ 다음 맵 투표
  sendChat(text) {
    const t = String(text ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100);
    if (!t) return false;
    this.net.send({ t: 'chat', text: t });
    return true;
  }
  sendReact(emoji) { this.net.send({ t: 'react', emoji }); }
  voteMap(mapId) { this.net.send({ t: 'vote', mapId }); }
  applyVote() { this.net.send({ t: 'applyVote' }); }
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
    const spectating = !!m.spectating || !!this.room?.spectating;
    if (this.game.active) {
      // 결과 화면 등에서 바로 다음 판이 시작된 경우에는 이전 게임을 정리하고 이어 간다
      if (this.game.phase === 'over' || this.game.mode === 'spectate' || this.game.finishSpectating) this.stopGame();
      else return;
    }
    if (spectating) { await this.beginSpectate(m); return; }
    await this.beginGame({ mode: 'online', map: m.map, diff: m.diff, racers: m.racers, meId: this.room.you, goIn: m.goIn });
  }

  // ------------------------------------------------------------ 👀 관전 모드
  async beginSpectate(m) {
    lockLandscape();
    const ld = document.createElement('div');
    ld.className = 'overlay'; ld.style.zIndex = 80; ld.innerHTML = '<div class="loader"><div class="logo-sm"><img class="logo-sm-mark" src="/icons/skiii-mark.svg" alt="" aria-hidden="true"><span class="logo-sm-txt">SKIII</span></div><div class="ld-bar"><i></i></div><p>관전 준비 중…</p></div>';
    ($('#app') || document.body).appendChild(ld);
    await new Promise((r) => setTimeout(r, 60));
    if (this.game.replayMode) { this.game.exitReplay(); this.ui.hideReplayBar(); }
    this.ui.hideAll();
    this.disposeShowroom();
    this.camera.clearViewOffset(); this.shiftX = 0;
    this.renderer.toneMappingExposure = mapById(m.map).theme.light.exposure;
    this.game.start({
      mode: 'spectate', map: m.map, diff: m.diff, racers: m.racers, meId: null, goIn: m.goIn || 0,
      startPhase: m.raceState === 'race' ? 'run' : 'intro', elapsed: m.elapsed || 0,
    });
    this.camera.fov = 60; this.camera.updateProjectionMatrix();
    $('#touch').classList.add('hidden');
    this.audio.unlock?.();
    await new Promise((r) => setTimeout(r, 120));
    ld.remove();
    this.ui.showSpectate(this.game);
  }
  // 완주 배너의 👀 관전하기
  startFinishSpectate() {
    const g = this.game;
    if (!g.active || g.mode !== 'online') return;
    if (!g.beginFinishSpectate()) { this.ui.toast('아직 달리고 있는 친구가 없어요', true); return; }
    this.ui.showSpectate(g);
    this.audio.click?.();
  }
  watchRacer(id) {
    const g = this.game;
    if (!g.active || !g.entries.has(id)) return;
    g.watchId = id; g.camInit = false; g.camPosInit = false;
    this.ui.updateSpectate(g, true);
    this.audio.click?.();
  }
  cycleSpectate(dir) {
    const g = this.game; if (!g.active) return;
    const ids = [...g.entries.keys()];
    if (!ids.length) return;
    const i = Math.max(0, ids.indexOf(g.watchId));
    this.watchRacer(ids[(i + dir + ids.length) % ids.length]);
  }
  playFromSpectate() {
    if (!this.room?.spectating) return;
    this.net.send({ t: 'play' });
  }
  resultsAgain() {
    if (this.game.mode === 'solo') { this.stopGame(); this.startSolo(); return; }
    // 온라인: 대기실로
    this.stopGame();
    this.ensureShowroomForRoom(this.room?.settings.map || 'alps');
    this.ui.show('lobby'); this.applyViewShift();
  }

  // ------------------------------------------------------------ 🎬 리플레이
  startReplay() {
    const g = this.game, rp = g.lastReplay;
    if (!rp || !Array.isArray(rp.frames) || rp.frames.length < 2) return this.ui.toast('저장된 리플레이가 없어요', true);
    if (!g.active || !g.world) return this.ui.toast('리플레이를 재생할 수 없어요', true);
    this.ui.hideAll();
    if (!g.enterReplay()) return this.ui.show('results');
    this.ui.showReplayBar(rp);
  }
  toggleReplayPause() {
    const rs = this.game.replayState; if (!rs) return;
    if (!rs.playing && rs.t >= rs.duration - 0.01) rs.t = 0;      // 끝에서 다시 누르면 처음부터
    rs.playing = !rs.playing;
  }
  toggleReplaySpeed() { const rs = this.game.replayState; if (rs) rs.speed = rs.speed === 1 ? 2 : 1; }
  seekReplay(frac) { const rs = this.game.replayState; if (rs) rs.t = Math.max(0, Math.min(1, frac)) * rs.duration; }
  exitReplay() {
    if (!this.game.replayMode) return;
    this.game.exitReplay();
    this.ui.hideReplayBar();
    this.ui.show('results');
    this.applyViewShift();
  }

  // ------------------------------------------------------------ 루프
  loop() {
    requestAnimationFrame(() => this.loop());
    const raw = this.clock.getDelta();
    this.perf.tick(raw);
    const dt = Math.min(raw, 0.1);
    if (this.game.active) {
      this.game.update(dt);
      if (this.game.replayMode) this.ui.updateReplayBar(this.game.replayState);
      else if (this.game.mode === 'spectate' || this.game.finishSpectating) this.ui.updateSpectate(this.game);
    } else this.updateShowroom(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

const app = new App();
window.__skiii = app;   // 디버깅용
