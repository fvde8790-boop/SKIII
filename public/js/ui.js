// DOM UI: 메뉴/맵 선택/꾸미기/온라인/대기실/결과/설정 + HUD
import { MAPS, DIFFICULTIES, mapById } from '/shared/maps.js';
import { CHARS, BOARDS, RARITY, skinById } from '/shared/skins.js';
import { ACTIONS } from '/shared/keys.js';
import { keyLabel } from './input.js';
import { avatarURL, boardSwatchURL } from './racerview.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtTime = (t) => { if (t == null) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

function mapPreview(m) {
  const s = m.theme.sky;
  const sx = 50 + s.sunDir[0] * 60, sy = 78 - s.sunDir[1] * 150;
  return `background: radial-gradient(circle at ${sx}% ${Math.max(10, sy)}%, ${s.sunColor} 0, ${s.sunColor}00 ${s.sunRadius > 0 ? 22 : 0}%), linear-gradient(180deg, ${s.zenith} 0%, ${s.mid} 45%, ${s.horizon} 80%, ${m.theme.snow.base} 100%)`;
}

export class UI {
  constructor(app) {
    this.app = app;
    this.el = {};
    for (const n of ['title', 'solo', 'custom', 'online', 'lobby', 'results', 'settings', 'auth', 'account', 'shop']) this.el[n] = $('#s-' + n);
    this.current = null;
    // 버튼 클릭음
    document.addEventListener('click', (e) => {
      if (e.target.closest('.btn, .chip, .tabs button, .slot, .skin, .map-card, .seg button, .toggle, .icon-btn')) this.app.audio.click();
    });
  }

  show(name) {
    for (const [k, el] of Object.entries(this.el)) el.classList.toggle('on', k === name);
    this.current = name;
    if (name !== 'shop' && this.app.preview) { this.app.preview = null; this.app.showroomRider(); }
    if (name) this['render_' + name]?.();
  }
  hideAll() { this.show(null); }

  bind(root) {
    root.querySelectorAll('[data-act]').forEach((el) => {
      el.addEventListener('click', () => this.act(el.dataset.act, el.dataset, el));
    });
  }

  toast(msg, err) {
    const t = document.createElement('div');
    t.className = 'tt' + (err ? ' err' : ''); t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), 3100);
  }

  act(a, d, el) {
    const app = this.app;
    switch (a) {
      case 'go': this.show(d.to); break;
      case 'title': app.goTitle(); break;
      case 'solo-start': app.startSolo(); break;
      case 'solo-map': app.soloCfg.map = d.id; app.showroomMap(d.id); this.render_solo(); break;
      case 'solo-diff': app.soloCfg.diff = d.id; app.saveSolo(); this.render_solo(); break;
      case 'char': app.profile.char = d.id; app.saveProfile(); app.showroomRider(); this.render_custom(); break;
      case 'board': app.profile.board = d.id; app.saveProfile(); app.showroomRider(); this.render_custom(); break;
      case 'gear': app.profile.gear = d.id; app.saveProfile(); app.showroomRider(); this.render_custom(); break;
      case 'online-open': app.openOnline(); break;
      case 'create': app.createRoom(); break;
      case 'join': { const code = ($('#code-in')?.value || '').trim(); if (code.length < 4) return this.toast('방 코드 4글자를 입력해 주세요', true); app.joinRoom(code); break; }
      case 'ready': app.toggleReady(); break;
      case 'room-start': app.startRoom(); break;
      case 'room-map': app.roomSettings({ map: d.id }); break;
      case 'room-diff': app.roomSettings({ diff: d.id }); break;
      case 'room-fill': app.roomSettings({ fill: !app.room.settings.fill }); break;
      case 'leave': app.leaveRoom(); break;
      case 'copy': app.copyLink(); break;
      case 'again': app.resultsAgain(); break;
      case 'setting': app.setSetting(d.k, d.v); this.render_settings(); break;
      case 'fs': app.toggleFullscreen(); break;
      case 'auth-open': this.authTab = d.tab || 'login'; this.show('auth'); break;
      case 'auth-tab': this.authTab = d.tab; this.render_auth(); break;
      case 'auth-submit': this.submitAuth(); break;
      case 'logout': app.logout(); break;
      case 'shop-tab': this.shopTab = d.tab; this.shopSel = null; this.render_shop(); break;
      case 'shop-pick': this.shopSel = d.id; app.previewSkin(this.shopTab, d.id); this.render_shop(); break;
      case 'shop-buy': app.buySkin(this.shopTab, this.shopSel); break;
      case 'shop-equip': app.equip(this.shopTab, this.shopSel); this.render_shop(); break;
      case 'key-slot': this.startRebind(d.a, +d.i, el); break;
      case 'touch-edit': app.editTouchLayout(); break;
      case 'key-reset': app.resetKeys(); this.render_settings(); break;
      default: break;
    }
  }

  async submitAuth() {
    const u = $('#au-name').value.trim(), p = $('#au-pass').value, err = $('#au-err');
    const reg = this.authTab === 'register';
    if (reg && p !== $('#au-pass2').value) { err.textContent = '비밀번호 확인이 달라요.'; return; }
    err.textContent = '';
    const b = $('#au-go'); b.disabled = true;
    try { await this.app.doAuth(reg ? 'register' : 'login', u, p); }
    catch (e) { err.textContent = e.message; b.disabled = false; }
  }

  startRebind(a, i, el) {
    const app = this.app;
    app.input.cancelCapture();
    document.querySelectorAll('.slot.cap').forEach((x) => x.classList.remove('cap'));
    el.classList.add('cap'); el.textContent = '키를 누르세요…';
    app.input.capture((code) => {
      if (code === 'Escape') { this.render_settings(); return; }
      if (code === 'Backspace' || code === 'Delete') app.setKey(a, i, '');
      else if (/^[A-Za-z0-9]{1,24}$/.test(code)) app.setKey(a, i, code);
      else this.toast('이 키는 쓸 수 없어요', true);
      this.render_settings();
    });
  }

  coinChip() {
    const u = this.app.account.user;
    return u ? `<button class="chip" data-act="go" data-to="account">👤 <span class="nm">${esc(u.username)}</span> <span class="coin">🪙 ${u.coins.toLocaleString()}</span></button>`
      : `<button class="chip" data-act="auth-open">🔑 로그인 / 가입</button>`;
  }
  fsBtn() { return `<button class="icon-btn" data-act="fs" aria-label="전체 화면" title="전체 화면">⛶</button>`; }

  // ------------------------------------------------------------ 타이틀
  render_title() {
    const e = this.el.title;
    e.innerHTML = `
      <div class="corner">${this.coinChip()}${this.fsBtn()}</div>
      <div class="title-left">
        <div><div class="logo" aria-label="SKIII">SKIII</div><div class="tag">3D SKI RACING</div></div>
        <div class="menu">
          <button class="btn primary big" data-act="go" data-to="solo"><span class="ico">⛷️</span><span>혼자 달리기<small>AI 9명과 레이스</small></span></button>
          <button class="btn" data-act="online-open"><span class="ico">🌐</span><span>온라인 레이스<small>방 만들기 · 대기실 · 준비</small></span></button>
          <button class="btn" data-act="go" data-to="custom"><span class="ico">🎨</span><span>라이더 꾸미기<small>캐릭터 · 보드 스킨</small></span></button>
          <button class="btn" data-act="go" data-to="shop"><span class="ico">🛒</span><span>스킨 상점<small>코인으로 스킨 구매</small></span></button>
          <button class="btn ghost" data-act="go" data-to="settings"><span class="ico">⚙️</span><span>설정</span></button>
        </div>
      </div>
      <div class="title-foot">점프대로 날아올라 스핀·플립·그랩 트릭을 터뜨려 보세요 · ${this.app.input.label('left').split(' / ')[0]}${this.app.input.label('right').split(' / ')[0]} 조향 · ${this.app.input.label('jump').split(' / ')[0]} 점프 · ${this.app.input.label('boost').split(' / ')[0]} 부스트</div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ 솔로
  mapCards(selId, act, ro = false) {
    return MAPS.map((m) => `
      <button class="map-card ${m.id === selId ? 'sel' : ''} ${ro ? 'ro' : ''}" data-act="${act}" data-id="${m.id}">
        <div class="map-prev" style="${mapPreview(m)}"></div>
        <div class="map-info"><b>${m.name}</b><span class="en">${m.en}</span><span class="stars">${stars(m.stars)}</span><p>${m.desc}</p></div>
      </button>`).join('');
  }
  diffSeg(selId, act, ro = false) {
    return `<div class="seg ${ro ? 'ro' : ''}">${DIFFICULTIES.map((d) => `<button class="${d.id === selId ? 'sel' : ''}" data-act="${act}" data-id="${d.id}">${d.name}</button>`).join('')}</div>`;
  }
  render_solo() {
    const e = this.el.solo, c = this.app.soloCfg;
    e.innerHTML = `
      <div class="panel glass maps-p"><h2>코스 선택</h2><div class="maps">${this.mapCards(c.map, 'solo-map')}</div></div>
      <div class="solo-side">
        <div class="panel glass"><label class="f">AI 난이도</label>${this.diffSeg(c.diff, 'solo-diff')}
          <p class="hint">AI 9명이 함께 달려요. 난이도가 높을수록 장애물을 잘 피하고 트릭도 정확해요.</p></div>
        <div class="row" style="width:300px"><button class="btn ghost" data-act="title">← 뒤로</button><button class="btn go big spacer" data-act="solo-start">출발!</button></div>
      </div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ 꾸미기
  render_custom() {
    const e = this.el.custom, p = this.app.profile;
    e.innerHTML = `
      <div class="panel glass">
        <h2>라이더 꾸미기</h2>
        <label class="f">닉네임${this.app.account.user ? ' (계정 닉네임)' : ''}</label>
        <input class="txt" id="name-in" maxlength="12" value="${esc(p.name)}" ${this.app.account.user ? 'disabled' : ''} placeholder="닉네임 (최대 12자)" autocomplete="off">
        <label class="f" style="margin-top:16px">캐릭터</label>
        <div class="grid">${CHARS.filter((c) => this.app.owns('char', c.id)).map((c) => `<button class="skin ${c.id === p.char ? 'sel' : ''}" data-act="char" data-id="${c.id}"><img src="${avatarURL(c.id)}" alt=""><span>${c.name}</span></button>`).join('')}</div>
        <label class="f" style="margin-top:16px">보드 스킨</label>
        <div class="grid">${BOARDS.filter((b) => this.app.owns('board', b.id)).map((b) => `<button class="skin ${b.id === p.board ? 'sel' : ''}" data-act="board" data-id="${b.id}"><img class="bd" src="${boardSwatchURL(b.id)}" alt=""><span>${b.name}</span></button>`).join('')}</div>
        <label class="f" style="margin-top:16px">장비</label>
        <div class="seg"><button class="${p.gear === 'board' ? 'sel' : ''}" data-act="gear" data-id="board">🏂 스노보드</button><button class="${p.gear === 'ski' ? 'sel' : ''}" data-act="gear" data-id="ski">⛷️ 스키</button></div>
        <div class="row" style="margin-top:18px"><button class="btn ghost" data-act="title">← 완료</button><button class="btn spacer" data-act="go" data-to="shop">🛒 스킨 더 보기</button></div>
      </div>`;
    const inp = $('#name-in', e);
    inp.addEventListener('input', () => { this.app.profile.name = inp.value.slice(0, 12); this.app.saveProfile(); });
    inp.addEventListener('blur', () => { if (!inp.value.trim()) { this.app.profile.name = '스키어'; inp.value = '스키어'; this.app.saveProfile(); } });
    this.bind(e);
  }

  // ------------------------------------------------------------ 온라인 입구
  render_online() {
    const e = this.el.online, p = this.app.profile;
    e.innerHTML = `
      <div class="panel glass">
        <h2>온라인 레이스</h2>
        <div class="row" style="margin-bottom:14px"><img src="${avatarURL(p.char)}" width="46" height="46" style="border-radius:50%"><div><b>${esc(p.name)}</b><div class="sub">닉네임·스킨은 '라이더 꾸미기'에서 바꿀 수 있어요</div></div></div>
        <button class="btn primary big" style="width:100%" data-act="create">🏔️ 방 만들기</button>
        <div class="or">또는</div>
        <div class="row"><input class="txt code-in" id="code-in" maxlength="4" placeholder="CODE" autocomplete="off"><button class="btn" data-act="join">참가</button></div>
        <div class="status" id="online-status">${esc(this.app.onlineStatus || '')}</div>
        <div class="row" style="margin-top:8px"><button class="btn ghost" data-act="title">← 뒤로</button></div>
      </div>`;
    const ci = $('#code-in', e);
    ci.addEventListener('input', () => { ci.value = ci.value.toUpperCase().replace(/[^A-Z]/g, ''); });
    ci.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') this.act('join', {}); });
    if (this.app.pendingCode) ci.value = this.app.pendingCode;
    this.bind(e);
  }
  setOnlineStatus(t) { const s = $('#online-status'); if (s) s.textContent = t || ''; }

  // ------------------------------------------------------------ 대기실
  render_lobby() {
    const room = this.app.room;
    if (!room) return;
    const e = this.el.lobby;
    const me = room.players.find((p) => p.id === room.you);
    const isHost = room.hostId === room.you;
    const readyN = room.players.filter((p) => p.ready).length;
    const slots = [];
    for (let i = 0; i < 10; i++) {
      const p = room.players[i];
      if (p) slots.push(`<div class="pl ${p.id === room.you ? 'me' : ''}"><img src="${avatarURL(p.char, 68)}" alt=""><span class="nm">${p.host ? '<span class="crown">👑</span> ' : ''}${esc(p.name)}${p.id === room.you ? ' <small style="opacity:.6">(나)</small>' : ''}</span><span class="pill ${p.ready ? 'rd' : ''}">${p.ready ? '준비 완료' : '대기 중'}</span></div>`);
      else if (room.settings.fill) slots.push(`<div class="pl aislot"><span style="width:34px;text-align:center">🤖</span><span class="nm">AI 라이더</span><span class="pill">자동 채움</span></div>`);
      else slots.push(`<div class="pl empty"><span style="width:34px"></span><span class="nm">빈 자리</span></div>`);
    }
    const ro = !isHost;
    e.innerHTML = `
      <div class="panel glass players">
        <div class="room-head"><div><div class="lbl" style="margin:0 0 4px">ROOM CODE</div><div class="room-code">${room.code}</div></div><button class="btn ghost" data-act="copy">🔗 초대 링크 복사</button></div>
        <div class="plist">${slots.join('')}</div>
        <div class="sub" style="margin-top:10px">${room.players.length}명 입장 · 준비 ${readyN}/${room.players.length} — <b>모두 준비하면 자동 출발</b>, 방장은 언제든 시작할 수 있어요.</div>
      </div>
      <div class="lobby-right">
        <div class="panel glass" style="flex:1">
          <h2>코스 ${isHost ? '' : '<small class="sub" style="font-family:var(--font);font-size:.8rem"> · 방장이 선택해요</small>'}</h2>
          <div class="maps">${this.mapCards(room.settings.map, 'room-map', ro)}</div>
          <div class="row" style="margin-top:14px;flex-wrap:wrap">
            <div><label class="f">AI 난이도</label>${this.diffSeg(room.settings.diff, 'room-diff', ro)}</div>
            <div class="spacer"></div>
            <div><label class="f">AI 채우기</label><button class="toggle ${room.settings.fill ? 'on' : ''} ${ro ? 'ro' : ''}" data-act="room-fill"><span class="sw"></span>${room.settings.fill ? '10명까지' : '사람만'}</button></div>
          </div>
        </div>
        <div class="lobby-actions">
          <button class="btn ghost" data-act="leave" style="flex:0 0 auto">나가기</button>
          <button class="btn ${me?.ready ? 'hot' : 'go'} big" data-act="ready">${me?.ready ? '준비 취소' : '✔ 준비'}</button>
          ${isHost ? '<button class="btn primary big" data-act="room-start">▶ 시작</button>' : ''}
        </div>
      </div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ 결과
  showResults(list, meId, mode, reward) {
    this.resultsData = { list, meId, mode, reward };
    this.app.hud.show(false);
    document.getElementById('touch').classList.add('hidden');
    this.show('results');
  }
  render_results() {
    if (!this.resultsData) return;
    const { list, meId, mode, reward } = this.resultsData;
    const acc = this.app.account.user;
    const rwHtml = reward != null ? `<div class="res-reward">+${reward} 🪙 획득! (보유 ${acc?.coins?.toLocaleString() ?? ''})</div>`
      : acc ? '<div class="res-reward" id="res-rw">코인 정산 중…</div>'
      : '<div class="res-reward guest">게스트는 코인을 받을 수 없어요. 로그인하면 코인을 모아 스킨을 살 수 있어요!</div>';
    const me = list.find((x) => x.id === meId) || list[0];
    const msg = me.place === 1 ? '🥇 우승! 최고예요!' : me.place === 2 ? '🥈 아쉽다! 2위' : me.place === 3 ? '🥉 시상대 입성!' : me.time == null ? '완주하지 못했어요' : '다음엔 더 빨리 달려봐요!';
    const e = this.el.results;
    e.innerHTML = `
      <div class="panel glass">
        <div class="res-head"><div class="res-place">${me.place}<small style="font-size:.4em">위</small></div><div><div class="res-msg">${msg}</div><div class="sub">기록 ${fmtTime(me.time)} · 트릭 점수 ${me.score}</div></div></div>
        ${rwHtml}
        <div class="rt">${list.map((x) => `<div class="rr ${x.id === meId ? 'me' : ''}"><span class="pn">${x.place}</span><img src="${avatarURL(x.char, 68)}" alt=""><span>${esc(x.name)}${x.ai ? '<small>AI</small>' : ''}</span><span class="tm">${fmtTime(x.time)}</span><span class="sc">${x.score}점</span></div>`).join('')}</div>
        <div class="res-btns">
          ${mode === 'solo' ? '<button class="btn ghost" data-act="title">메뉴로</button><button class="btn go big" data-act="again">다시 달리기</button>' : '<button class="btn ghost" data-act="leave">방 나가기</button><button class="btn go big" data-act="again">대기실로</button>'}
        </div>
      </div>`;
    this.bind(e);
  }

  setReward(r) {
    if (this.resultsData) this.resultsData.reward = r;
    const el = $('#res-rw'); if (el) { el.textContent = r > 0 ? `+${r} 🪙 획득! (보유 ${this.app.account.user.coins.toLocaleString()})` : '완주하면 코인을 받아요'; }
  }

  // ------------------------------------------------------------ 로그인
  render_auth() {
    const e = this.el.auth, reg = this.authTab === 'register';
    e.innerHTML = `
      <div class="panel glass center-panel">
        <h2>${reg ? '회원가입' : '로그인'}</h2>
        <div class="tabs"><button class="${reg ? '' : 'sel'}" data-act="auth-tab" data-tab="login">로그인</button><button class="${reg ? 'sel' : ''}" data-act="auth-tab" data-tab="register">회원가입</button></div>
        <div class="fgrp"><label class="f">닉네임 (2~12자)</label><input class="txt" id="au-name" maxlength="12" autocomplete="username" autocapitalize="off" spellcheck="false"></div>
        <div class="fgrp"><label class="f">비밀번호 (6자 이상)</label><input class="txt" id="au-pass" type="password" maxlength="64" autocomplete="${reg ? 'new-password' : 'current-password'}"></div>
        ${reg ? '<div class="fgrp"><label class="f">비밀번호 확인</label><input class="txt" id="au-pass2" type="password" maxlength="64" autocomplete="new-password"></div>' : ''}
        <p class="hint">${reg ? '가입하면 300 🪙를 드려요! ' : ''}Claude 계정과 무관한 SKIII 전용 계정이에요. 비밀번호는 암호화되어 저장돼요.</p>
        <div class="ferr" id="au-err"></div>
        <div class="row" style="margin-top:10px"><button class="btn ghost" data-act="title">게스트로 계속</button><button class="btn go big spacer" id="au-go" data-act="auth-submit">${reg ? '가입하기' : '로그인'}</button></div>
      </div>`;
    this.bind(e);
    e.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') this.submitAuth(); }));
  }

  render_account() {
    const u = this.app.account.user;
    if (!u) return this.show('auth');
    const st = u.stats || {};
    const best = MAPS.map((m) => `<span>${m.name}</span><span>${fmtTime(st.bestTimes?.[m.id])}</span>`).join('');
    const e = this.el.account;
    e.innerHTML = `
      <div class="panel glass center-panel">
        <h2>👤 ${esc(u.username)}</h2>
        <div class="coin" style="font-size:1.5rem;font-weight:900">🪙 ${u.coins.toLocaleString()}</div>
        <div class="stat-grid"><div class="stat"><b>${st.races || 0}</b><span>레이스</span></div><div class="stat"><b>${st.wins || 0}</b><span>우승</span></div><div class="stat"><b>${st.podiums || 0}</b><span>시상대</span></div><div class="stat"><b>${(st.totalScore || 0).toLocaleString()}</b><span>트릭 점수</span></div></div>
        <label class="f">코스별 최고 기록</label><div class="best">${best}</div>
        <p class="hint">스킨·설정·키 배치는 계정에 자동 저장돼요. 어느 기기에서든 로그인하면 그대로 불러와요.</p>
        <div class="row" style="margin-top:14px;flex-wrap:wrap"><button class="btn ghost" data-act="title">← 뒤로</button><button class="btn" data-act="go" data-to="shop">🛒 상점</button><button class="btn hot spacer" data-act="logout">로그아웃</button></div>
      </div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ 상점
  render_shop() {
    const app = this.app, u = app.account.user;
    const tab = (this.shopTab ||= 'char');
    const list = tab === 'char' ? CHARS : BOARDS;
    const cur = tab === 'char' ? app.profile.char : app.profile.board;
    const sel = this.shopSel ? skinById(tab, this.shopSel) : null;
    const cards = [...list].sort((a, b) => a.price - b.price).map((c) => {
      const own = app.owns(tab, c.id), eq = c.id === cur, r = RARITY[c.rarity];
      const img = tab === 'char' ? `<img src="${avatarURL(c.id)}" alt="">` : `<img class="bd" src="${boardSwatchURL(c.id)}" alt="">`;
      return `<button class="skin rar ${c.id === this.shopSel ? 'sel' : ''} ${own ? '' : 'lock'}" style="--rc:${r.color}" data-act="shop-pick" data-id="${c.id}">${img}<span>${c.name}</span><span class="tag-r">${r.name}</span><span class="pr ${eq ? 'eq' : own ? 'own' : ''}">${eq ? '장착 중' : own ? '보유' : '🪙 ' + c.price.toLocaleString()}</span></button>`;
    }).join('');
    let foot = '<div class="info sub">스킨을 눌러 미리보기 해 보세요.</div>';
    if (sel) {
      const own = app.owns(tab, sel.id), eq = sel.id === cur;
      let btn;
      if (eq) btn = '<button class="btn" disabled>장착 중</button>';
      else if (own) btn = '<button class="btn go" data-act="shop-equip">장착하기</button>';
      else if (!u) btn = '<button class="btn primary" data-act="auth-open">로그인하고 구매</button>';
      else btn = `<button class="btn primary" data-act="shop-buy" ${u.coins < sel.price ? 'disabled' : ''}>🪙 ${sel.price.toLocaleString()} 구매</button>`;
      foot = `<div class="info"><b>${sel.name}</b> <small style="display:inline;color:${RARITY[sel.rarity].color}">${RARITY[sel.rarity].name}</small>${!own && u && u.coins < sel.price ? `<small>코인이 ${(sel.price - u.coins).toLocaleString()} 부족해요 · 레이스를 완주해 모아 보세요</small>` : ''}</div>${btn}`;
    }
    const e = this.el.shop;
    e.innerHTML = `
      <div class="panel glass">
        <div class="shop-head"><h2>스킨 상점</h2>${u ? `<span class="chip coin">🪙 ${u.coins.toLocaleString()}</span>` : '<button class="chip" data-act="auth-open">🔑 로그인</button>'}</div>
        <div class="tabs"><button class="${tab === 'char' ? 'sel' : ''}" data-act="shop-tab" data-tab="char">캐릭터</button><button class="${tab === 'board' ? 'sel' : ''}" data-act="shop-tab" data-tab="board">보드</button></div>
        <div class="shop-grid">${cards}</div>
        <div class="shop-foot">${foot}<button class="btn ghost" data-act="title">← 뒤로</button></div>
      </div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ 설정
  render_settings() {
    const s = this.app.settings, app = this.app;
    const seg = (k, opts) => `<div class="seg">${opts.map(([v, t]) => `<button class="${String(s[k]) === String(v) ? 'sel' : ''}" data-act="setting" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div>`;
    const rows = ACTIONS.map((a) => `<div class="an">${a.label}${a.hint ? `<small>${a.hint}</small>` : ''}</div>` + [0, 1].map((i) => {
      const c = app.input.binds[a.id][i];
      return `<button class="slot ${c ? '' : 'empty'}" data-act="key-slot" data-a="${a.id}" data-i="${i}">${keyLabel(c)}</button>`;
    }).join('')).join('');
    const e = this.el.settings;
    e.innerHTML = `
      <div class="panel glass">
        <h2>설정</h2>
        <div class="sec">게임</div>
        <label class="f">그래픽 품질</label>${seg('quality', [['auto', '자동'], ['high', '높음'], ['medium', '보통'], ['low', '낮음']])}
        <p class="hint">자동: 이 기기에 맞춰 고르고(현재 <b>${app.tierLabel()}</b>), 플레이 중 프레임이 떨어지면 해상도를 알아서 낮췄다가 여유가 생기면 다시 올려요. 낮음/보통은 그림자·숲·입자를 줄여요. 다음 레이스부터 적용돼요.</p>
        <label class="f" style="margin-top:14px">FPS 표시</label>${seg('showFps', [['on', '켜기'], ['off', '끄기']])}
        <label class="f" style="margin-top:14px">배경 음악</label>${seg('music', [['on', '켜기'], ['off', '끄기']])}
        <label class="f" style="margin-top:14px">소리</label>${seg('sound', [['on', '켜기'], ['off', '음소거']])}
        <label class="f" style="margin-top:14px">전체 화면</label>
        <div class="row" style="flex-wrap:wrap">${seg('autoFs', [['off', '수동'], ['on', '레이스 시작 시 자동']])}<button class="btn" data-act="fs">⛶ 지금 전환</button></div>
        <p class="hint">PC는 <kbd>${keyLabel(app.input.binds.fullscreen[0])}</kbd> 키로도 전환돼요. 아이폰은 브라우저 전체 화면을 지원하지 않아서, 공유 버튼 → "홈 화면에 추가"로 설치하면 전체 화면 앱처럼 실행돼요.</p>
        <div class="kb-wrap">
          <div class="sec">조작 (키 배치)</div>
          <p class="hint" style="margin:0 0 10px">칸을 누르고 바꿀 키를 누르세요. Esc=취소 · Backspace=비우기. 이미 쓰는 키면 서로 자리를 바꿔요. 액션마다 키 2개까지 지정할 수 있어요.</p>
          <div class="kb">${rows}</div>
          <div class="row" style="margin-top:12px"><button class="btn ghost" data-act="key-reset">기본값으로 되돌리기</button></div>
        </div>
        <div class="sec">터치 버튼 (모바일)</div>
        <p class="hint" style="margin:0 0 10px">화면의 조작 버튼을 원하는 위치로 끌어서 옮기고, 크기와 투명도도 바꿀 수 있어요.</p>
        <button class="btn" data-act="touch-edit">🎮 터치 버튼 배치 편집</button>
        <div class="row" style="margin-top:20px"><button class="btn ghost" data-act="title">← 뒤로</button></div>
      </div>`;
    this.bind(e);
  }
}

// ================================================================ HUD
export class HUD {
  constructor() {
    this.q = (id) => document.getElementById(id);
    this.root = this.q('hud');
    this.dots = [];
    this.last = {};
    this.helpTimer = null;
  }
  show(on) { this.root.classList.toggle('hidden', !on); }
  setHelp(inp) {
    const k = (a) => inp.binds[a].filter(Boolean).map((c) => `<kbd>${keyLabel(c)}</kbd>`).join('');
    this.q('h-help').innerHTML = `<span>${k('left')}${k('right')} 조향</span><span>${k('down')} 웅크리기</span><span>${k('jump')} 점프 / <b>공중에서 누르기=그랩</b></span><span>공중: ${k('left')}${k('right')} 스핀 · ${k('up')}${k('down')} 플립</span><span>${k('boost')} 부스트</span>`;
    this.q('h-boostkey').textContent = keyLabel(inp.binds.boost.find(Boolean));
  }

  setup({ total, map, mode }) {
    this.q('h-total').textContent = total;
    this.q('h-map').textContent = map.name.toUpperCase();
    this.q('h-finish').innerHTML = '';
    this.q('h-trick').innerHTML = ''; this.q('h-toast').innerHTML = '';
    this.q('h-count').className = 'hud-count'; this.q('h-count').textContent = '';
    this.q('h-help').classList.remove('fade');
    const dots = this.q('h-dots'); dots.innerHTML = ''; this.dots = [];
    for (let i = 0; i < total; i++) { const d = document.createElement('i'); d.className = 'dot'; dots.appendChild(d); this.dots.push(d); }
    this.last = {};
    clearTimeout(this.helpTimer); this.helpTimer = null;
  }

  set(id, val) { if (this.last[id] !== val) { this.last[id] = val; this.q(id).textContent = val; } }

  update(d) {
    this.set('h-speed', d.speed);
    this.set('h-place', d.place);
    this.set('h-time', fmtTime(Math.max(0, d.time)));
    this.set('h-score', d.score.toLocaleString());
    this.set('h-combo', d.combo > 1 ? `COMBO ×${d.combo}` : '');
    const bar = this.q('h-boostbar'); bar.style.width = (d.boost * 100).toFixed(0) + '%';
    bar.parentElement.parentElement.classList.toggle('full', d.boost > 0.98);
    d.standings.forEach((s, i) => {
      const dot = this.dots[i]; if (!dot) return;
      dot.style.top = ((1 - s.prog) * 100).toFixed(2) + '%';
      dot.style.background = s.me ? '#ffd23f' : s.color;
      dot.classList.toggle('me', !!s.me);
    });
    const air = this.q('h-air');
    if (d.air) {
      const parts = [];
      if (d.air.deg >= 30) parts.push(`${d.air.deg}°`);
      if (d.air.flips >= 0.2) parts.push(`FLIP ${d.air.flips.toFixed(1)}`);
      air.textContent = parts.join('  ·  '); air.classList.add('on');
    } else air.classList.remove('on');
    if (d.phase === 'run' && !this.helpTimer) {
      this.helpTimer = setTimeout(() => this.q('h-help').classList.add('fade'), 10000);
    }
  }

  countdown(text) {
    const el = this.q('h-count');
    el.className = 'hud-count'; void el.offsetWidth;
    el.textContent = text;
    el.className = 'hud-count pop' + (text === 'GO!' ? ' go' : '');
  }

  trick({ lines, pts, combo, perfect }) {
    const box = this.q('h-trick');
    const d = document.createElement('div');
    d.className = 'trick' + (perfect ? ' perfect' : '');
    d.innerHTML = `<div class="t1">${perfect ? 'PERFECT ' : ''}${lines.join(' + ')}</div><div class="t2">+${pts.toLocaleString()}${combo > 1 ? ` <span style="color:#4de1ff">×${combo}</span>` : ''}</div>`;
    box.appendChild(d);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => d.remove(), 1950);
  }

  toast(text, cls) {
    const box = this.q('h-toast'); box.innerHTML = '';
    const d = document.createElement('div'); d.className = 'toast ' + (cls || ''); d.textContent = text;
    box.appendChild(d); setTimeout(() => d.remove(), 1300);
  }

  flash(color) {
    const f = this.q('flash'); f.style.background = `radial-gradient(circle, transparent 30%, ${color})`;
    f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
  }

  finish(place, total, time) {
    this.q('h-finish').innerHTML = `<div class="big">${place}위!</div><div class="small">${place === 1 ? '🏆 우승 · ' : ''}${fmtTime(time)}</div>`;
  }
}
