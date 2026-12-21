// DOM UI: 메뉴/맵 선택/꾸미기/온라인/대기실/결과/설정 + HUD
import { MAPS, DIFFICULTIES, mapById } from '/shared/maps.js';
import { CHARS, BOARDS, RARITY, skinById } from '/shared/skins.js';
import { ACTIONS } from '/shared/keys.js';
import { keyLabel } from './input.js';
import { avatarURL, boardSwatchURL } from './racerview.js';
import { viewSize } from './viewport.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtTime = (t) => { if (t == null) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };
const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
const fmtDate = (ts) => { if (!ts) return '—'; const d = new Date(ts); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const CHAT_EMOJIS = ['🔥', '😂', '👏', '😭', '❄️'];

function mapPreview(m) {
  const s = m.theme.sky;
  const sx = 50 + s.sunDir[0] * 60, sy = 78 - s.sunDir[1] * 150;
  return `background: radial-gradient(circle at ${sx}% ${Math.max(10, sy)}%, ${s.sunColor} 0, ${s.sunColor}00 ${s.sunRadius > 0 ? 22 : 0}%), linear-gradient(180deg, ${s.zenith} 0%, ${s.mid} 45%, ${s.horizon} 80%, ${m.theme.snow.base} 100%)`;
}

export class UI {
  constructor(app) {
    this.app = app;
    this.el = {};
    for (const n of ['title', 'menu', 'solo', 'custom', 'online', 'lobby', 'results', 'settings', 'auth', 'account', 'shop', 'leaderboard', 'admin', 'missions', 'friends']) this.el[n] = $('#s-' + n);
    this.current = null;
    this.chatDraft = '';
    this.fr = { loading: false, error: '', data: null };   // 👥 친구 화면 상태
    this.rpSeeking = false;
    this.lb = { map: null, mode: 'times', data: null, loading: false, error: '' };
    this.adminData = { accounts: null, coupons: null, loading: false, error: '' };
    // 버튼 클릭음
    document.addEventListener('click', (e) => {
      if (e.target.closest('.btn, .chip, .tabs button, .slot, .skin, .map-card, .seg button, .toggle, .icon-btn')) this.app.audio.click();
    });
  }

  show(name) {
    for (const [k, el] of Object.entries(this.el)) el.classList.toggle('on', k === name);
    this.current = name;
    if (name) this.hideSpectate();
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
      case 'room-map': {
        const room = app.room;
        if (!room || room.state !== 'lobby') break;
        if (room.hostId === room.you) app.roomSettings({ map: d.id });
        else app.voteMap(d.id);                  // 참가자는 맵 카드를 눌러 다음 맵 투표
        break;
      }
      case 'room-diff': app.roomSettings({ diff: d.id }); break;
      case 'room-fill': app.roomSettings({ fill: !app.room.settings.fill }); break;
      case 'room-apply-vote': app.applyVote(); break;
      case 'chat-send': this.sendChat(); break;
      case 'react': app.sendReact(d.emoji); break;
      case 'replay': app.startReplay(); break;
      case 'mission-claim': this.claimMission(d.kind, d.id); break;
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
      // 🏆 글로벌 순위표
      case 'lb-open': this.openLeaderboard(d.map); break;
      case 'lb-map': this.lb.map = d.id; this.lb.data = null; this.loadLeaderboard(); this.render_leaderboard(); break;
      case 'lb-mode': this.lb.mode = d.mode; this.render_leaderboard(); break;
      case 'lb-refresh': this.loadLeaderboard(); break;
      case 'lb-del': this.deleteRecord(d.name); break;
      // 👑 관리자 패널
      case 'admin-open': this.openAdmin(); break;
      case 'admin-refresh': this.loadAdmin(); break;
      case 'admin-coins': this.adminCoins(d.name, { delta: Number(d.delta) }); break;
      case 'admin-unlock': this.adminUnlock(d.name); break;
      case 'admin-delete': this.adminDelete(d.name); break;
      case 'admin-coupon-create': this.createCoupon(); break;
      case 'admin-coupon-del': this.deleteCoupon(d.code); break;
      // 🎁 보상 코드
      case 'redeem': this.redeemCode(); break;
      // 👥 친구
      case 'friends-open': this.openFriends(); break;
      case 'friend-request': this.friendRequest(); break;
      case 'friend-accept': this.friendAct('friendAccept', d.name, `🤝 ${d.name}님과 친구가 됐어요!`); break;
      case 'friend-reject': this.friendAct('friendReject', d.name, `${d.name}님의 친구 요청을 거절했어요`); break;
      case 'friend-remove': this.friendAct('friendRemove', d.name, `${d.name}님을 친구 목록에서 삭제했어요`); break;
      case 'friend-join': app.joinRoom(d.code); break;
      case 'friend-watch': app.joinRoom(d.code); break;
      case 'play-join': app.playFromSpectate(); break;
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
    return u ? `<button class="chip${u.admin ? ' admin' : ''}" data-act="go" data-to="account">${u.admin ? '👑' : '👤'} <span class="nm">${esc(u.username)}</span>${u.admin ? ' <span class="admin-b">관리자</span>' : ''} <span class="coin">🪙 ${u.coins.toLocaleString()}</span></button>`
      : `<button class="chip" data-act="auth-open">🔑 로그인 / 가입</button>`;
  }
  fsBtn() { return `<button class="icon-btn" data-act="fs" aria-label="전체 화면" title="전체 화면">⛶</button>`; }

  // ------------------------------------------------------------ 타이틀
  missionBtn(withSmall = true) {
    const u = this.app.account.user;
    const cc = u?.missions?.claimableCount || 0;
    const badge = cc ? `<span class="m-badge" aria-label="받을 보상 ${cc}개">${cc}</span>` : '';
    return `<button class="btn" data-act="go" data-to="missions"><span class="ico">⚡</span><span>미션 · 업적${badge}${withSmall ? '<small>데일리 미션 · 업적 보상</small>' : ''}</span></button>`;
  }
  claimableCount() { return this.app.account.user?.missions?.claimableCount || 0; }
  render_title() {
    const e = this.el.title;
    const cc = this.claimableCount();
    e.innerHTML = `
      <div class="corner">${this.coinChip()}${this.fsBtn()}</div>
      <div class="title-left">
        <div class="brand"><img class="brand-mark" src="/icons/skiii-mark.svg" alt="" aria-hidden="true"><div><div class="logo" aria-label="SKIII">SKIII</div><div class="tag">3D SKI RACING</div></div></div>
        <div class="menu">
          <button class="btn primary big" data-act="go" data-to="solo"><span class="ico">🎿</span><span>솔로 플레이<small>AI 9명과 레이스</small></span></button>
          <button class="btn" data-act="online-open"><span class="ico">🌐</span><span>온라인<small>방 만들기 · 대기실 · 준비</small></span></button>
          <button class="btn" data-act="go" data-to="custom"><span class="ico">🎛️</span><span>커스텀<small>캐릭터 · 보드 스킨</small></span></button>
          <button class="btn ghost menu-open-btn" data-act="go" data-to="menu" aria-label="메뉴${cc ? ` (받을 보상 ${cc}개)` : ''}"><span class="ico">☰</span><span>메뉴<small>상점 · 미션 · 순위표 · 설정</small></span>${cc ? `<span class="m-badge menu-dot" aria-label="받을 보상 ${cc}개">${cc}</span>` : ''}</button>
        </div>
      </div>
      <div class="title-foot">점프대로 날아올라 스핀·플립·그랩 트릭을 터뜨려 보세요 · ${this.app.input.label('left').split(' / ')[0]}${this.app.input.label('right').split(' / ')[0]} 조향 · ${this.app.input.label('jump').split(' / ')[0]} 점프 · ${this.app.input.label('boost').split(' / ')[0]} 부스트</div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ ☰ 메뉴
  render_menu() {
    const e = this.el.menu;
    const u = this.app.account.user;
    const cc = this.claimableCount();
    const badge = cc ? `<span class="m-badge" aria-label="받을 보상 ${cc}개">${cc}</span>` : '';
    const fr = u?.friends?.requests || 0;
    const frBadge = fr ? `<span class="m-badge" aria-label="받은 친구 요청 ${fr}개">${fr}</span>` : '';
    const item = (ico, title, desc, attrs, extra = '', cls = '') => `<button class="btn menu-item ${cls}" ${attrs}><span class="ico">${ico}</span><span class="mi-txt"><b>${title}${extra}</b><small>${desc}</small></span><span class="mi-arrow" aria-hidden="true">›</span></button>`;
    e.innerHTML = `
      <div class="panel glass menu-panel">
        <div class="lb-head">
          <div><h2>☰ 메뉴</h2><div class="sub">${u ? `${u.admin ? '👑 ' : ''}${esc(u.username)} · 🪙 ${u.coins.toLocaleString()}` : '게스트로 플레이 중 · 로그인하면 코인과 스킨을 계정에 저장해요'}</div></div>
          <button class="btn ghost" data-act="title">← 뒤로</button>
        </div>
        <div class="menu-grid">
          ${item('🛍️', '상점', '코인으로 캐릭터 · 보드 스킨 구매', 'data-act="go" data-to="shop"')}
          ${item('⚡', '미션 · 업적', cc ? `받을 보상 ${cc}개가 기다려요!` : '데일리 미션 · 업적 보상', 'data-act="go" data-to="missions"', badge)}
          ${item('👥', '친구', fr ? `받은 친구 요청 ${fr}개! · 함께 달리기` : '친구 추가 · 참가 · 👀 관전', 'data-act="friends-open"', frBadge)}
          ${item('🏆', '글로벌 순위표', '13개 코스 최단 시간 · 최고 점수', 'data-act="lb-open"')}
          ${item('👤', '계정 · 🎁 코드', u ? '내 기록 · 보상 코드 입력' : '로그인 / 가입하고 코인 모으기', u ? 'data-act="go" data-to="account"' : 'data-act="auth-open"')}
          ${item('⚙️', '설정', '그래픽 · 소리 · 키 · 터치 버튼 배치', 'data-act="go" data-to="settings"')}
          ${u?.admin ? item('👑', '관리자 패널', '계정 관리 · 보상 코드 발급', 'data-act="admin-open"', '', 'admin-btn') : ''}
        </div>
      </div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ 솔로
  mapCards(selId, act, ro = false, votes = null, myVote = null) {
    return MAPS.map((m) => {
      const n = votes ? (votes[m.id] || 0) : 0;
      const voted = !!myVote && myVote === m.id;
      return `
      <button class="map-card ${m.id === selId ? 'sel' : ''} ${ro ? 'ro' : ''} ${n ? 'has-vote' : ''} ${voted ? 'voted' : ''}" data-act="${act}" data-id="${m.id}">
        <div class="map-prev" style="${mapPreview(m)}"></div>
        <div class="map-info"><b>${m.name}</b><span class="en">${m.en}</span><span class="stars">${stars(m.stars)}</span><p>${m.desc}</p></div>
        ${votes ? `<span class="vote-badge ${n ? 'on' : ''}" title="다음 맵 투표">🗳️ ${n}</span>` : ''}
      </button>`;
    }).join('');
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
  chatHtml(history) {
    const hist = (history || []).slice(-30);
    return `
      <div class="chat-box">
        <div class="chat-log" id="chat-log">${hist.map((m) => `<div class="chat-line"><b>${esc(m.name)}</b> ${esc(m.text)}</div>`).join('') || '<div class="chat-empty">아직 채팅이 없어요. 첫 인사를 건네 보세요! 👋</div>'}</div>
        <div class="chat-input-row">
          <input class="txt chat-in" id="chat-in" maxlength="100" placeholder="채팅 메시지… (Enter)" autocomplete="off">
          <button class="btn tiny go" data-act="chat-send">전송</button>
        </div>
        <div class="emoji-row">${CHAT_EMOJIS.map((e) => `<button class="emoji-b" data-act="react" data-emoji="${e}" aria-label="이모지 ${e}">${e}</button>`).join('')}</div>
      </div>`;
  }
  wireChat(root) {
    const inp = $('#chat-in', root);
    if (!inp) return;
    inp.value = this.chatDraft || '';
    inp.addEventListener('input', () => { this.chatDraft = inp.value; });
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); this.sendChat(); } });
    const log = $('#chat-log', root);
    if (log) log.scrollTop = log.scrollHeight;
  }
  chatScope() {
    if (this.current && this.el[this.current]) return this.el[this.current];
    const sp = $('#spectate-ui');
    if (sp && !sp.classList.contains('hidden')) return sp;
    return document;
  }
  sendChat() {
    const scope = this.chatScope();
    const inp = $('#chat-in', scope);
    const text = (inp?.value || this.chatDraft || '').trim();
    if (!text) return;
    if (this.app.sendChat(text)) { this.chatDraft = ''; if (inp) inp.value = ''; }
  }
  appendChat(m) {
    const scope = this.chatScope();
    const log = $('#chat-log', scope);
    if (!log) return;
    const empty = log.querySelector('.chat-empty'); if (empty) empty.remove();
    const d = document.createElement('div');
    d.className = 'chat-line';
    d.innerHTML = `<b>${esc(m.name)}</b> ${esc(m.text)}`;
    log.appendChild(d);
    while (log.children.length > 50) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  }
  floatEmoji(emoji, name) {
    const d = document.createElement('div');
    d.className = 'float-emoji';
    d.textContent = emoji;
    d.title = name || '';
    d.style.left = ((18 + Math.random() * 64) / 100 * viewSize().w) + 'px';
    ($('#app') || document.body).appendChild(d);
    setTimeout(() => d.remove(), 1700);
  }

  render_lobby() {
    const room = this.app.room;
    if (!room) return;
    const e = this.el.lobby;
    const spectating = !!room.spectating;
    const me = room.players.find((p) => p.id === room.you);
    const isHost = !spectating && room.hostId === room.you;
    const readyN = room.players.filter((p) => p.ready).length;
    const specN = (room.spectators || []).length;
    const prevIn = $('#chat-in', e);
    const wasFocused = !!prevIn && document.activeElement === prevIn;
    if (prevIn) this.chatDraft = prevIn.value;
    const slots = [];
    for (let i = 0; i < 10; i++) {
      const p = room.players[i];
      if (p) slots.push(`<div class="pl ${p.id === room.you ? 'me' : ''}"><img src="${avatarURL(p.char, 68)}" alt=""><span class="nm">${p.host ? '<span class="crown">👑</span> ' : ''}${esc(p.name)}${p.id === room.you ? ' <small style="opacity:.6">(나)</small>' : ''}</span><span class="pill ${p.ready ? 'rd' : ''}">${p.ready ? '준비 완료' : '대기 중'}</span></div>`);
      else if (room.settings.fill) slots.push(`<div class="pl aislot"><span style="width:34px;text-align:center">🤖</span><span class="nm">AI 라이더</span><span class="pill">자동 채움</span></div>`);
      else slots.push(`<div class="pl empty"><span style="width:34px"></span><span class="nm">빈 자리</span></div>`);
    }
    const ro = !isHost || spectating;
    const votes = room.votes || {};
    const voteTotal = Object.values(votes).reduce((s, n) => s + n, 0);
    const top = room.voteTop || null;
    const topName = top ? (mapById(top)?.name || top) : '';
    const myVoteName = room.myVote ? (mapById(room.myVote)?.name || room.myVote) : '';
    const voteBanner = `<div class="vote-banner">
      <span class="vote-info">🗳️ <b>다음 맵 투표</b> ${voteTotal ? `${voteTotal}표${top ? ` · 최다 <b>${esc(topName)}</b>` : ''}` : '<span class="sub">맵을 눌러 투표해 보세요</span>'}${myVoteName ? ` · 내 투표 <b>${esc(myVoteName)}</b>` : ''}</span>
      ${isHost && top ? `<button class="btn tiny go" data-act="room-apply-vote">✅ 최다 득표 맵으로 변경</button>` : ''}
    </div>`;
    e.innerHTML = `
      <div class="panel glass players">
        <div class="room-head"><div><div class="lbl" style="margin:0 0 4px">ROOM CODE</div><div class="room-code">${room.code}</div></div><button class="btn ghost" data-act="copy">🔗 초대 링크 복사</button></div>
        <div class="plist">${slots.join('')}</div>
        <div class="sub" style="margin-top:10px">${room.players.length}명 입장 · 준비 ${readyN}/${room.players.length}${specN ? ` · 👀 관전 ${specN}명` : ''} — <b>모두 준비하면 자동 출발</b>, 방장은 언제든 시작할 수 있어요.</div>
      </div>
      <div class="lobby-right">
        <div class="panel glass" style="flex:1">
          <h2>코스 ${isHost ? '' : '<small class="sub" style="font-family:var(--font);font-size:.8rem"> · 방장이 선택해요 · 맵을 누르면 다음 맵 투표!</small>'}</h2>
          ${voteBanner}
          <div class="maps">${this.mapCards(room.settings.map, 'room-map', spectating, votes, room.myVote)}</div>
          <div class="row" style="margin-top:14px;flex-wrap:wrap">
            <div><label class="f">AI 난이도</label>${this.diffSeg(room.settings.diff, 'room-diff', ro)}</div>
            <div class="spacer"></div>
            <div><label class="f">AI 채우기</label><button class="toggle ${room.settings.fill ? 'on' : ''} ${ro ? 'ro' : ''}" data-act="room-fill"><span class="sw"></span>${room.settings.fill ? '10명까지' : '사람만'}</button></div>
          </div>
        </div>
        <div class="panel glass chat-panel">
          <div class="chat-head"><span>💬 대기실 채팅</span><span class="sub">이모지를 눌러 반응해 보세요</span></div>
          ${this.chatHtml(room.chat)}
        </div>
        <div class="lobby-actions">
          <button class="btn ghost" data-act="leave" style="flex:0 0 auto">나가기</button>
          ${spectating
            ? `<div class="sp-note">👀 관전 중 · 다음 판에 참가하거나 계속 관전할 수 있어요</div><button class="btn go big" data-act="play-join">🎿 참가하기</button>`
            : `<button class="btn ${me?.ready ? 'hot' : 'go'} big" data-act="ready">${me?.ready ? '준비 취소' : '✔ 준비'}</button>${isHost ? '<button class="btn primary big" data-act="room-start">▶ 시작</button>' : ''}`}
        </div>
      </div>`;
    this.bind(e);
    this.wireChat(e);
    if (wasFocused) { const inp = $('#chat-in', e); if (inp) { inp.focus(); const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch {} } }
  }

  // ------------------------------------------------------------ 👥 친구
  async openFriends() {
    this.fr = { loading: true, error: '', data: null };
    this.show('friends');
    await this.loadFriends();
  }
  async loadFriends() {
    const u = this.app.account.user;
    if (!u) { if (this.current === 'friends') this.render_friends(); return; }
    if (!this.fr) this.fr = { loading: true, error: '', data: null };
    this.fr.loading = true; this.fr.error = '';
    if (this.current === 'friends') this.render_friends();
    try { this.fr.data = await this.app.account.friends(); }
    catch (e) { this.fr.error = e.message || '친구 목록을 불러오지 못했어요.'; }
    this.fr.loading = false;
    if (this.current === 'friends') this.render_friends();
  }
  async friendRequest() {
    const inp = $('#fr-name');
    const name = (inp?.value || '').trim();
    if (!name) return this.toast('친구 닉네임을 입력해 주세요', true);
    try {
      const j = await this.app.account.friendRequest(name);
      this.toast(j.accepted ? `🤝 ${name}님과 바로 친구가 됐어요!` : `👥 ${name}님에게 친구 신청을 보냈어요`);
      if (inp) inp.value = '';
      this.fr = { loading: false, error: '', data: j };
    } catch (e) { this.toast(e.message, true); }
    if (this.current === 'friends') { this.render_friends(); this.loadFriends(); }
  }
  async friendAct(fn, name, okMsg) {
    try {
      const j = await this.app.account[fn](name);
      this.fr = { loading: false, error: '', data: j };
      this.toast(okMsg);
    } catch (e) { this.toast(e.message, true); }
    if (this.current === 'friends') { this.render_friends(); this.loadFriends(); }
  }
  render_friends() {
    const e = this.el.friends, u = this.app.account.user;
    if (!u) {
      e.innerHTML = `
        <div class="panel glass center-panel"><h2>👥 친구</h2>
          <p class="hint">로그인하면 친구를 추가하고, 친구가 열어 둔 방에 바로 참가하거나 👀 관전할 수 있어요.</p>
          <div class="row" style="margin-top:10px"><button class="btn ghost" data-act="title">← 뒤로</button><button class="btn go big spacer" data-act="auth-open">🔑 로그인 / 가입</button></div>
        </div>`;
      this.bind(e); return;
    }
    const fr = this.fr || { loading: true, error: '', data: null };
    const d = fr.data;
    const reqs = d?.requests || [], sent = d?.sent || [], friends = d?.friends || [];
    const reqHtml = reqs.length ? reqs.map((r) => `<div class="fr-row"><span class="fr-ico">🙋</span><b class="fr-name">${esc(r.username)}</b><span class="spacer"></span><button class="btn tiny go" data-act="friend-accept" data-name="${esc(r.username)}">수락</button><button class="btn tiny ghost" data-act="friend-reject" data-name="${esc(r.username)}">거절</button></div>`).join('')
      : '<div class="fr-empty">받은 친구 요청이 없어요</div>';
    const friendsHtml = friends.length ? friends.map((f) => {
      const inRoom = !!f.roomCode;
      const st = f.state === 'lobby' ? '대기 중' : '경기 중';
      const btns = inRoom ? (f.state === 'lobby'
        ? `<button class="btn tiny go fr-go" data-act="friend-join" data-code="${esc(f.roomCode)}">참가</button>`
        : `<button class="btn tiny primary fr-watch" data-act="friend-watch" data-code="${esc(f.roomCode)}">👀 관전</button>`) : '';
      return `<div class="fr-row"><span class="fr-ico">⛷️</span><b class="fr-name">${esc(f.username)}</b>${inRoom ? `<span class="fr-room">🟢 ${esc(f.roomCode)} · ${st}</span>` : '<span class="fr-off">오프라인</span>'}<span class="spacer"></span>${btns}<button class="btn tiny ghost" data-act="friend-remove" data-name="${esc(f.username)}">삭제</button></div>`;
    }).join('') : '<div class="fr-empty">아직 친구가 없어요. 닉네임으로 찾아 친구 신청을 보내 보세요!</div>';
    const sentHtml = sent.length ? `<div class="fr-sec">📤 보낸 요청</div><div class="fr-list">${sent.map((s) => `<div class="fr-row"><span class="fr-ico">⏳</span><b class="fr-name">${esc(s.username)}</b><span class="fr-off">수락을 기다리는 중</span></div>`).join('')}</div>` : '';
    e.innerHTML = `
      <div class="panel glass friends-panel">
        <div class="lb-head">
          <div><h2>👥 친구</h2><div class="sub">${esc(u.username)}님의 친구 · 친구가 열어 둔 방에 <b>참가</b>하거나 <b>👀 관전</b>할 수 있어요</div></div>
          <div class="row"><button class="btn ghost" data-act="friends-open">🔄 새로고침</button><button class="btn ghost" data-act="title">← 뒤로</button></div>
        </div>
        <div class="fr-add"><input class="txt" id="fr-name" maxlength="12" placeholder="친구 닉네임 (2~12자)" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn go" data-act="friend-request">👥 친구 신청</button></div>
        ${fr.error ? `<div class="ferr">${esc(fr.error)}</div>` : ''}
        <div class="fr-sec">🙋 받은 요청 ${reqs.length ? `<span class="m-badge">${reqs.length}</span>` : ''}</div>
        <div class="fr-list">${reqHtml}</div>
        ${sentHtml}
        <div class="fr-sec">🤝 내 친구 <span class="sub">${friends.length}명</span></div>
        <div class="fr-list">${fr.loading && !d ? '<div class="fr-empty">불러오는 중…</div>' : friendsHtml}</div>
        <p class="hint">친구 목록·요청은 계정에 저장돼요. 친구가 온라인 방에 있으면 여기서 바로 참가하거나 👀 관전할 수 있어요.</p>
      </div>`;
    this.bind(e);
    const inp = $('#fr-name', e);
    inp?.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); this.friendRequest(); } });
  }

  // ------------------------------------------------------------ 👀 관전 바
  showSpectate(game) {
    const el = $('#spectate-ui'); if (!el) return;
    el.classList.remove('hidden');
    this._specHash = '';
    this.specT = 0;
    const map = game.map || mapById(game.cfg?.map);
    const mp = $('#sp-map'); if (mp) mp.textContent = map ? `${map.name} · ${map.en}` : '';
    const chat = $('#sp-chat'); if (chat) chat.classList.add('hidden');
    const tg = $('#sp-chat-toggle'); if (tg) tg.textContent = '💬 채팅';
    this.chatDraft = '';
    this.renderSpectateChat();
    this.updateSpectate(game, true);
  }
  hideSpectate() {
    const el = $('#spectate-ui'); if (el) el.classList.add('hidden');
    this._specHash = '';
  }
  renderSpectateChat() {
    const box = $('#sp-chat'); if (!box) return;
    box.innerHTML = `<div class="chat-head"><span>💬 관전 채팅</span><span class="sub">이모지로 응원해 보세요!</span></div>${this.chatHtml(this.app.room?.chat || [])}`;
    this.bind(box);
    const inp = $('#chat-in', box);
    if (!inp) return;
    inp.value = this.chatDraft || '';
    inp.addEventListener('input', () => { this.chatDraft = inp.value; });
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); this.sendChat(); } });
    const log = $('#chat-log', box); if (log) log.scrollTop = log.scrollHeight;
  }
  updateSpectate(game, force = false) {
    const ui = $('#spectate-ui');
    if (!ui || ui.classList.contains('hidden')) return;
    const now = performance.now();
    if (!force && now - (this.specT || 0) < 200) return;
    this.specT = now;
    const rank = game.ranking();
    const chips = rank.map((x, i) => {
      const e = x.e;
      const lead = i === 0 ? ' lead' : '';
      const sel = e.id === game.watchId ? ' sel' : '';
      return `<button class="sp-chip${sel}${lead}" data-rid="${esc(e.id)}"><img src="${avatarURL(e.char, 48)}" alt=""><span class="sp-cname">${esc(e.name)}${e.ai ? ' <small>AI</small>' : ''}</span><span class="sp-cplace">${x.fin ? '🏁' : (i + 1) + '위'}</span></button>`;
    }).join('');
    if (this._specHash !== chips) { const box = $('#sp-chips'); if (box) box.innerHTML = chips; this._specHash = chips; }
    const target = game.entries.get(game.watchId);
    const tn = $('#sp-target'); if (tn) tn.textContent = target ? `${target.name}${target.ai ? ' 🤖' : ''}` : '…';
    const tt = $('#sp-time'); if (tt) tt.textContent = fmtTime(game.raceTime || 0);
    const st = $('#sp-state');
    if (st) {
      if (game.phase === 'intro') { const remain = game.introDur - game.introT; const n = remain <= 3.2 ? Math.max(1, Math.ceil(remain)) : null; st.textContent = n ? `${n}초 후 출발!` : '출발 준비…'; st.className = 'sp-state on'; }
      else if (game.goFlash > 0) { st.textContent = 'GO!'; st.className = 'sp-state on go'; }
      else { st.textContent = ''; st.className = 'sp-state'; }
    }
  }

  // ------------------------------------------------------------ 결과
  showResults(list, meId, mode, reward, mapId) {
    this.resultsData = { list, meId, mode, reward, mapId };
    this.app.hud.show(false);
    document.getElementById('touch').classList.add('hidden');
    this.show('results');
  }
  render_results() {
    if (!this.resultsData) return;
    const { list, meId, mode, reward, mapId } = this.resultsData;
    const acc = this.app.account.user;
    const spectating = mode === 'online' && !!this.app.room?.spectating;
    const rwHtml = spectating ? '' : reward != null ? `<div class="res-reward">+${reward} 🪙 획득! (보유 ${acc?.coins?.toLocaleString() ?? ''})</div>`
      : acc ? '<div class="res-reward" id="res-rw">코인 정산 중…</div>'
      : '<div class="res-reward guest">게스트는 코인을 받을 수 없어요. 로그인하면 코인을 모아 스킨을 살 수 있어요!</div>';
    const me = spectating ? null : (list.find((x) => x.id === meId) || list[0]);
    const winner = list[0];
    const msg = me == null ? '👀 관전 완료!' : me.place === 1 ? '🥇 우승! 최고예요!' : me.place === 2 ? '🥈 아쉽다! 2위' : me.place === 3 ? '🥉 시상대 입성!' : me.time == null ? '완주하지 못했어요' : '다음엔 더 빨리 달려봐요!';
    const headHtml = spectating
      ? `<div class="res-head"><div class="res-place">👀</div><div><div class="res-msg">${msg}</div><div class="sub">우승 ${esc(winner?.name || '')} · ${fmtTime(winner?.time)} — 다음 판에 직접 참가해 볼까요?</div></div></div>`
      : `<div class="res-head"><div class="res-place">${me.place}<small style="font-size:.4em">위</small></div><div><div class="res-msg">${msg}</div><div class="sub">기록 ${fmtTime(me.time)} · 트릭 점수 ${me.score}</div></div></div>`;
    const rp = this.app.game?.lastReplay;
    const canReplay = !!(rp && Array.isArray(rp.frames) && rp.frames.length > 1);
    const e = this.el.results;
    const prevIn = $('#chat-in', e);
    if (prevIn) this.chatDraft = prevIn.value;
    e.innerHTML = `
      <div class="panel glass">
        ${headHtml}
        ${rwHtml}
        <div class="rt">${list.map((x) => `<div class="rr ${x.id === meId ? 'me' : ''}"><span class="pn">${x.place}</span><img src="${avatarURL(x.char, 68)}" alt=""><span>${esc(x.name)}${x.ai ? '<small>AI</small>' : ''}</span><span class="tm">${fmtTime(x.time)}</span><span class="sc">${x.score}점</span></div>`).join('')}</div>
        ${mode === 'online' ? `<div class="chat-panel res-chat"><div class="chat-head"><span>💬 대기실 채팅</span><span class="sub">이모지로 반응!</span></div>${this.chatHtml(this.app.room?.chat || [])}</div>` : ''}
        <div class="res-btns">
          ${mode === 'solo' ? '<button class="btn ghost" data-act="title">메뉴로</button><button class="btn go big" data-act="again">다시 달리기</button>' : `<button class="btn ghost" data-act="leave">방 나가기</button><button class="btn go big" data-act="again">${spectating ? '대기실로 (참가하기)' : '대기실로'}</button>`}
          ${canReplay ? '<button class="btn" data-act="replay">🎬 리플레이</button>' : ''}
          <button class="btn" data-act="lb-open" ${mapId ? `data-map="${esc(mapId)}"` : ''}>🏆 순위표</button>
        </div>
      </div>`;
    this.bind(e);
    if (mode === 'online') this.wireChat(e);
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
        <h2>${u.admin ? '👑' : '👤'} ${esc(u.username)} ${u.admin ? '<span class="admin-b lg">관리자</span>' : ''}</h2>
        <div class="coin" style="font-size:1.5rem;font-weight:900">🪙 ${u.coins.toLocaleString()}</div>
        ${u.admin ? '<div class="admin-strip"><span class="admin-badge">👑 관리자 계정</span><button class="btn" data-act="admin-open">👑 관리자 패널 열기</button></div>' : ''}
        <div class="stat-grid"><div class="stat"><b>${st.races || 0}</b><span>레이스</span></div><div class="stat"><b>${st.wins || 0}</b><span>우승</span></div><div class="stat"><b>${st.podiums || 0}</b><span>시상대</span></div><div class="stat"><b>${(st.totalScore || 0).toLocaleString()}</b><span>트릭 점수</span></div></div>
        <label class="f">코스별 최고 기록</label><div class="best">${best}</div>
        <label class="f" style="margin-top:16px">🎁 보상 코드</label>
        <div class="row redeem-row"><input class="txt" id="redeem-in" maxlength="20" placeholder="코드를 입력하세요" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn go" data-act="redeem">받기</button></div>
        <p class="hint">보상 코드를 입력하면 코인이 바로 지급돼요. 스킨·설정·키 배치는 계정에 자동 저장돼요.</p>
        <div class="row" style="margin-top:14px;flex-wrap:wrap"><button class="btn ghost" data-act="title">← 뒤로</button>${this.missionBtn(false)}<button class="btn" data-act="friends-open">👥 친구</button><button class="btn" data-act="lb-open">🏆 순위표</button><button class="btn" data-act="go" data-to="shop">🛒 상점</button><button class="btn hot spacer" data-act="logout">로그아웃</button></div>
      </div>`;
    this.bind(e);
    const ri = $('#redeem-in', e);
    if (ri) ri.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') this.redeemCode(); });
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
        ${u ? '<div class="row redeem-row shop-redeem"><span class="redeem-lbl">🎁 보상 코드</span><input class="txt" id="shop-redeem-in" maxlength="20" placeholder="코드를 입력하세요" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn go" data-act="redeem">받기</button></div>' : ''}
      </div>`;
    this.bind(e);
    const sri = $('#shop-redeem-in', e);
    if (sri) sri.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') this.redeemCode(); });
  }

  // ------------------------------------------------------------ ⚡ 미션 · 업적
  async claimMission(kind, id) {
    try {
      const j = await this.app.claimMission(kind, id);
      this.toast(`🎉 보상 +${Number(j.rewardCoins).toLocaleString()} 🪙 받았어요!`);
    } catch (e) { this.toast(e.message, true); }
    if (this.current === 'missions') this.render_missions();
  }
  render_missions() {
    const e = this.el.missions;
    const u = this.app.account.user;
    if (!u) { this.show('auth'); return; }
    const ms = u.missions || { daily: { day: '', missions: [] }, achievements: [], claimableCount: 0 };
    const row = (m, kind, doneLabel) => {
      const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
      let btn;
      if (m.claimable) btn = `<button class="btn tiny go m-claim" data-act="mission-claim" data-kind="${kind}" data-id="${esc(m.id)}">보상 받기</button>`;
      else if (m.claimed) btn = `<button class="btn tiny" disabled>${doneLabel}</button>`;
      else btn = `<button class="btn tiny ghost" disabled>진행 중</button>`;
      return `<div class="ms-row ${m.claimable ? 'claimable' : ''} ${m.claimed ? 'claimed' : ''} ${m.done ? 'done' : ''}">
        <div class="ms-ico">${m.icon || '⭐'}</div>
        <div class="ms-main">
          <div class="ms-top"><b>${esc(m.title)}</b><span class="ms-rw">🪙 +${Number(m.reward).toLocaleString()}</span></div>
          ${m.desc ? `<div class="ms-desc sub">${esc(m.desc)}</div>` : ''}
          <div class="ms-prog"><div class="bar"><i style="width:${pct}%"></i></div><span class="ms-num">${Number(m.progress).toLocaleString()} / ${Number(m.target).toLocaleString()}</span></div>
        </div>
        <div class="ms-btn">${btn}</div>
      </div>`;
    };
    const cc = ms.claimableCount || 0;
    e.innerHTML = `
      <div class="panel glass missions-panel">
        <div class="lb-head">
          <div><h2>⚡ 미션 · 업적</h2><div class="sub">데일리 미션은 매일 자정(KST)에 새로 나와요 · 업적은 한 번 달성하면 끝!${cc ? ` · <b class="ms-cc">받을 보상 ${cc}개</b>` : ''}</div></div>
          <div class="row"><button class="btn ghost" data-act="title">← 뒤로</button></div>
        </div>
        <div class="ms-sec">📅 오늘의 데일리 미션 <span class="sub">${esc(ms.daily?.day || '')}</span></div>
        <div class="ms-list">${(ms.daily?.missions || []).map((m) => row(m, 'daily', '완료됨')).join('') || '<div class="lb-empty">오늘의 미션이 없어요</div>'}</div>
        <div class="ms-sec">🏅 업적</div>
        <div class="ms-list">${(ms.achievements || []).map((m) => row(m, 'achievement', '달성 완료')).join('')}</div>
        <p class="hint">보상을 받으면 코인이 바로 계정에 들어가요. 데일리 미션은 하루가 지나면 진행도와 수령 기록이 새로 시작돼요.</p>
      </div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ 🎬 리플레이 바
  showReplayBar(rp) {
    const el = $('#replay-ui'); if (!el) return;
    el.classList.remove('hidden');
    const map = mapById(rp.mapId);
    $('#rp-map').textContent = `${map.name} · ${rp.mode === 'online' ? '온라인 레이스' : '혼자 달리기'}`;
    this.rpSeeking = false;
    this.updateReplayBar(this.app.game.replayState || { t: 0, duration: 0, playing: true, speed: 1 });
  }
  hideReplayBar() { $('#replay-ui')?.classList.add('hidden'); this.rpSeeking = false; }
  updateReplayBar(rs) {
    if (!rs || $('#replay-ui')?.classList.contains('hidden')) return;
    const dur = Math.max(0.01, rs.duration || 0);
    const seek = $('#rp-seek');
    if (seek && !this.rpSeeking) seek.value = String(Math.round(Math.max(0, Math.min(1, rs.t / dur)) * 1000));
    const tm = $('#rp-time'); if (tm) tm.textContent = `${fmtTime(rs.t)} / ${fmtTime(rs.duration)}`;
    const pb = $('#rp-play'); if (pb) pb.textContent = rs.playing ? '❚❚' : '▶';
    const sb = $('#rp-speed'); if (sb) sb.textContent = rs.speed === 2 ? '2x' : '1x';
  }

  // ------------------------------------------------------------ 글로벌 순위표
  openLeaderboard(mapId) {
    const lb = this.lb;
    if (!lb.map || !MAPS.some((m) => m.id === lb.map)) lb.map = this.app.soloCfg.map || MAPS[0].id;
    if (mapId && MAPS.some((m) => m.id === mapId)) lb.map = mapId;
    if (lb.data && lb.data.map !== lb.map) lb.data = null;
    this.show('leaderboard');
    this.loadLeaderboard();
  }
  async loadLeaderboard() {
    const lb = this.lb, map = lb.map;
    lb.loading = true; lb.error = '';
    try {
      const data = await this.app.account.leaderboard(map);
      if (lb.map !== map) return;
      lb.data = data;
    } catch (e) { lb.error = e.message || '순위표를 불러오지 못했어요.'; }
    lb.loading = false;
    if (this.current === 'leaderboard') this.render_leaderboard();
  }
  async deleteRecord(username) {
    if (!this.app.account.user?.admin) return;
    try {
      await this.app.account.adminResetRecord(username, this.lb.map);
      this.toast(`${username}님의 ${mapById(this.lb.map).name} 기록을 삭제했어요`);
    } catch (e) { this.toast(e.message, true); }
    this.loadLeaderboard();
  }
  render_leaderboard() {
    const e = this.el.leaderboard, lb = this.lb;
    const map = mapById(lb.map);
    const u = this.app.account.user;
    const admin = !!u?.admin;
    const data = lb.data && lb.data.map === lb.map ? lb.data : null;
    const rows = data ? (lb.mode === 'scores' ? data.scores : data.times) : [];
    const val = (r) => (lb.mode === 'scores' ? `${Number(r.score).toLocaleString()}점` : fmtTime(r.time));
    let listHtml;
    if (!data && lb.error) listHtml = `<div class="lb-empty">${esc(lb.error)}</div>`;
    else if (!data) listHtml = '<div class="lb-empty">불러오는 중…</div>';
    else if (!rows.length) listHtml = '<div class="lb-empty">아직 기록이 없어요. 첫 번째 기록의 주인공이 되어 보세요! ⛷️</div>';
    else listHtml = rows.map((r, i) => {
      const mine = !!u && r.username.toLowerCase() === u.username.toLowerCase();
      const medal = ['🥇', '🥈', '🥉'][i] || String(i + 1);
      return `<div class="lb-row ${mine ? 'me' : ''}">
        <span class="lb-rank">${medal}</span>
        <span class="lb-name">${esc(r.username)}${mine ? ' <small class="me-tag">나</small>' : ''}</span>
        <span class="lb-val">${val(r)}</span>
        ${admin ? `<button class="lb-del" data-act="lb-del" data-name="${esc(r.username)}" title="기록 삭제" aria-label="${esc(r.username)} 기록 삭제">🗑️</button>` : ''}
      </div>`;
    }).join('');
    e.innerHTML = `
      <div class="panel glass lb-panel">
        <div class="lb-head">
          <div><h2>🏆 글로벌 순위표</h2><div class="sub"><b>${map.name}</b> · ${map.en} <span class="stars">${stars(map.stars)}</span></div></div>
          <div class="row"><button class="btn ghost" data-act="lb-refresh">🔄 새로고침</button><button class="btn ghost" data-act="title">← 뒤로</button></div>
        </div>
        <div class="lb-controls">
          <div class="lb-maps">${MAPS.map((m) => `<button class="lb-map ${m.id === lb.map ? 'sel' : ''}" data-act="lb-map" data-id="${m.id}">${m.name}</button>`).join('')}</div>
          <div class="seg">
            <button class="${lb.mode === 'times' ? 'sel' : ''}" data-act="lb-mode" data-mode="times">⏱️ 최단 시간</button>
            <button class="${lb.mode === 'scores' ? 'sel' : ''}" data-act="lb-mode" data-mode="scores">⚡ 최고 점수</button>
          </div>
        </div>
        <div class="lb-list">${listHtml}</div>
        <p class="hint">레이스를 완주하면 코스별 최단 시간과 최고 트릭 점수가 자동으로 기록돼요. TOP 10까지 보여요.${admin ? ' 관리자는 각 행의 🗑️로 기록을 지울 수 있어요.' : ''}</p>
      </div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ 👑 관리자 패널
  openAdmin() {
    if (!this.app.account.user?.admin) { this.toast('관리자만 들어갈 수 있어요', true); return; }
    this.show('admin');
    this.loadAdmin();
  }
  async loadAdmin() {
    const st = this.adminData;
    if (!this.app.account.user?.admin) { this.toast('관리자만 들어갈 수 있어요', true); this.show('title'); return; }
    st.loading = true; st.error = '';
    if (this.current === 'admin') this.render_admin();
    try {
      const [a, c] = await Promise.all([this.app.account.adminAccounts(), this.app.account.adminCoupons()]);
      st.accounts = a.accounts; st.coupons = c.coupons;
    } catch (e) { st.error = e.message || '불러오지 못했어요.'; }
    st.loading = false;
    if (this.current === 'admin') this.render_admin();
  }
  async adminCoins(name, payload) {
    try {
      const j = await this.app.account.adminCoins(name, payload);
      this.toast(`${name} → 🪙 ${j.account.coins.toLocaleString()}`);
      await this.app.account.refresh();
    } catch (e) { this.toast(e.message, true); }
    this.loadAdmin();
  }
  async adminUnlock(name) {
    try { await this.app.account.adminUnlockAll(name); this.toast(`${name}님의 스킨을 전부 해금했어요! 🎨`); }
    catch (e) { this.toast(e.message, true); }
    this.loadAdmin();
  }
  async adminDelete(name) {
    if (!confirm(`${name} 계정을 정말 삭제할까요? 되돌릴 수 없어요.`)) return;
    try { await this.app.account.adminDelete(name); this.toast(`${name} 계정을 삭제했어요`); }
    catch (e) { this.toast(e.message, true); }
    this.loadAdmin();
  }
  async createCoupon() {
    const code = ($('#cp-code')?.value || '').trim();
    const coins = Number($('#cp-coins')?.value);
    const maxRaw = ($('#cp-max')?.value || '').trim();
    if (code.length < 2) return this.toast('코드명을 2~20자로 입력해 주세요', true);
    if (!Number.isInteger(coins) || coins < 1) return this.toast('코인은 1 이상의 숫자로 입력해 주세요', true);
    const maxUses = maxRaw === '' ? 0 : Number(maxRaw);
    if (!Number.isInteger(maxUses) || maxUses < 0) return this.toast('최대 인원은 0(무제한) 또는 숫자로 입력해 주세요', true);
    try {
      const j = await this.app.account.adminCreateCoupon({ code, coins, maxUses });
      this.toast(`🎁 ${j.coupon.code} 발급 완료! (🪙 ${j.coupon.coins.toLocaleString()} · ${j.coupon.maxUses ? j.coupon.maxUses + '명 선착순' : '무제한'})`);
    } catch (e) { this.toast(e.message, true); }
    this.loadAdmin();
  }
  async deleteCoupon(code) {
    if (!confirm(`보상 코드 ${code}를 삭제할까요?`)) return;
    try { await this.app.account.adminDeleteCoupon(code); this.toast(`${code} 코드를 삭제했어요`); }
    catch (e) { this.toast(e.message, true); }
    this.loadAdmin();
  }
  async redeemCode() {
    const inp = this.current === 'shop' ? $('#shop-redeem-in') : $('#redeem-in');
    const code = (inp?.value || '').trim();
    if (!code) return this.toast('코드를 입력해 주세요', true);
    try { await this.app.redeemCode(code); if (inp) inp.value = ''; }
    catch (e) { this.toast(e.message, true); }
  }
  render_admin() {
    const e = this.el.admin, st = this.adminData;
    const accs = st.accounts, coupons = st.coupons;
    const num = (x) => (x == null ? '…' : Number(x).toLocaleString());
    let body;
    if (st.error && !accs) body = `<div class="lb-empty">${esc(st.error)}</div>`;
    else if (!accs) body = '<div class="lb-empty">불러오는 중…</div>';
    else if (!accs.length) body = '<div class="lb-empty">계정이 없어요</div>';
    else body = accs.map((a) => `
      <div class="ad-row ${a.admin ? 'admin' : ''}">
        <div class="ad-main">
          <b>${a.admin ? '👑 ' : ''}${esc(a.username)}</b>${a.admin ? ' <span class="admin-b">관리자</span>' : ''}
          <span class="sub"> · 가입 ${fmtDate(a.createdAt)}</span>
          <div class="ad-meta"><span class="coin">🪙 ${num(a.coins)}</span><span>🎨 스킨 ${a.skinCount}개</span><span>⛷️ ${a.stats.races}판 · 🥇 ${a.stats.wins}승 · 🏅 ${a.stats.podiums}회</span><span>⚡ ${num(a.stats.totalScore)}점</span></div>
        </div>
        <div class="ad-btns">
          <button class="btn tiny" data-act="admin-coins" data-name="${esc(a.username)}" data-delta="1000">+1,000</button>
          <button class="btn tiny" data-act="admin-coins" data-name="${esc(a.username)}" data-delta="10000">+10,000</button>
          <button class="btn tiny ghost" data-act="admin-coins" data-name="${esc(a.username)}" data-delta="-1000">-1,000</button>
          <button class="btn tiny primary" data-act="admin-unlock" data-name="${esc(a.username)}">스킨 전체 해금</button>
          ${a.admin ? '<span class="sub ad-prot">관리자 계정은 삭제 불가</span>' : `<button class="btn tiny hot" data-act="admin-delete" data-name="${esc(a.username)}">계정 삭제</button>`}
        </div>
      </div>`).join('');
    let cpList;
    if (!coupons) cpList = '<div class="lb-empty">불러오는 중…</div>';
    else if (!coupons.length) cpList = '<div class="lb-empty">아직 발급한 보상 코드가 없어요</div>';
    else cpList = coupons.map((c) => `
      <div class="cp-row">
        <span class="cp-code">🎁 ${esc(c.code)}</span>
        <span class="cp-coin">🪙 ${num(c.coins)}</span>
        <span class="cp-uses">${c.usedCount} / ${c.maxUses ? c.maxUses + '명' : '무제한'}</span>
        <span class="cp-used" title="${esc(c.usedBy.join(', '))}">${c.usedBy.length ? '사용: ' + esc(c.usedBy.join(', ')) : '사용자 없음'}</span>
        <span class="sub cp-date">${fmtDate(c.createdAt)}</span>
        <button class="btn tiny hot" data-act="admin-coupon-del" data-code="${esc(c.code)}">삭제</button>
      </div>`).join('');
    e.innerHTML = `
      <div class="panel glass admin-panel">
        <div class="lb-head">
          <div><h2>👑 관리자 패널</h2><div class="sub">계정 관리 · 코인 지급 · 스킨 해금 · 보상 코드 발급${st.loading ? ' · 불러오는 중…' : ''}</div></div>
          <div class="row"><button class="btn ghost" data-act="admin-refresh">🔄 새로고침</button><button class="btn ghost" data-act="title">← 타이틀로</button></div>
        </div>
        ${st.error ? `<div class="ferr">${esc(st.error)}</div>` : ''}
        <div class="ad-sec">👥 전체 계정 <span class="sub">${accs ? accs.length : '…'}개</span></div>
        <div class="ad-list">${body}</div>
        <div class="ad-sec">🎁 보상 코드 발급</div>
        <div class="coupon-form">
          <input class="txt" id="cp-code" maxlength="20" placeholder="코드명 (예: WELCOME2026)" autocomplete="off" autocapitalize="characters" spellcheck="false">
          <input class="txt" id="cp-coins" type="number" min="1" step="1" placeholder="코인 (예: 1000)">
          <input class="txt" id="cp-max" type="number" min="0" step="1" placeholder="최대 인원 (0=무제한)">
          <button class="btn primary" data-act="admin-coupon-create">발급하기</button>
        </div>
        <p class="hint">코드는 영문/숫자/_/- 2~20자 (대소문자 구분 없이 대문자로 저장). 최대 인원 0 또는 비우면 무제한, 숫자를 넣으면 선착순 그 인원까지 사용할 수 있어요. 유저는 계정 화면의 🎁 보상 코드에서 입력해요.</p>
        <div class="cp-list">${cpList}</div>
      </div>`;
    this.bind(e);
    ['cp-code', 'cp-coins', 'cp-max'].forEach((id) => $('#' + id, e)?.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') this.createCoupon(); }));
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

  finish(place, total, time, canWatch = false) {
    this.q('h-finish').innerHTML = `<div class="big">${place}위!</div><div class="small">${place === 1 ? '🏆 우승 · ' : ''}${fmtTime(time)}</div>${canWatch ? '<button class="btn go h-watch" id="h-watch" aria-label="남은 친구들 관전하기">👀 관전하기</button><div class="h-watch-sub">아직 달리고 있는 친구들을 구경해 보세요!</div>' : ''}`;
  }
}
