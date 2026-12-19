// DOM UI: 메뉴/맵 선택/꾸미기/온라인/대기실/결과/설정 + HUD
import { MAPS, DIFFICULTIES, mapById } from '/shared/maps.js';
import { CHARS, BOARDS } from '/shared/skins.js';
import { avatarURL, boardSwatchURL } from './racerview.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtTime = (t) => { if (t == null) return '—'; const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };
const stars = (n) => '★'.repeat(n) + '☆'.repeat(4 - n);

function mapPreview(m) {
  const s = m.theme.sky;
  const sx = 50 + s.sunDir[0] * 60, sy = 78 - s.sunDir[1] * 150;
  return `background: radial-gradient(circle at ${sx}% ${Math.max(10, sy)}%, ${s.sunColor} 0, ${s.sunColor}00 ${s.sunRadius > 0 ? 22 : 0}%), linear-gradient(180deg, ${s.zenith} 0%, ${s.mid} 45%, ${s.horizon} 80%, ${m.theme.snow.base} 100%)`;
}

export class UI {
  constructor(app) {
    this.app = app;
    this.el = {};
    for (const n of ['title', 'solo', 'custom', 'online', 'lobby', 'results', 'settings']) this.el[n] = $('#s-' + n);
    this.current = null;
    // 버튼 클릭음
    document.addEventListener('click', (e) => {
      if (e.target.closest('.btn, .skin, .map-card, .seg button, .toggle, .icon-btn')) this.app.audio.click();
    });
  }

  show(name) {
    for (const [k, el] of Object.entries(this.el)) el.classList.toggle('on', k === name);
    this.current = name;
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
      default: break;
    }
  }

  // ------------------------------------------------------------ 타이틀
  render_title() {
    const e = this.el.title;
    e.innerHTML = `
      <div class="title-left">
        <div><div class="logo" aria-label="SKIII">SKIII</div><div class="tag">3D SKI RACING</div></div>
        <div class="menu">
          <button class="btn primary big" data-act="go" data-to="solo"><span class="ico">⛷️</span><span>혼자 달리기<small>AI 9명과 레이스</small></span></button>
          <button class="btn" data-act="online-open"><span class="ico">🌐</span><span>온라인 레이스<small>방 만들기 · 대기실 · 준비</small></span></button>
          <button class="btn" data-act="go" data-to="custom"><span class="ico">🎨</span><span>라이더 꾸미기<small>캐릭터 · 보드 스킨</small></span></button>
          <button class="btn ghost" data-act="go" data-to="settings"><span class="ico">⚙️</span><span>설정</span></button>
        </div>
      </div>
      <div class="title-foot">점프대로 날아올라 스핀·플립·그랩 트릭을 터뜨려 보세요 · ←→ 조향 · Space 점프 · Shift 부스트</div>`;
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
        <label class="f">닉네임</label>
        <input class="txt" id="name-in" maxlength="12" value="${esc(p.name)}" placeholder="닉네임 (최대 12자)" autocomplete="off">
        <label class="f" style="margin-top:16px">캐릭터</label>
        <div class="grid">${CHARS.map((c) => `<button class="skin ${c.id === p.char ? 'sel' : ''}" data-act="char" data-id="${c.id}"><img src="${avatarURL(c.id)}" alt=""><span>${c.name}</span></button>`).join('')}</div>
        <label class="f" style="margin-top:16px">보드 스킨</label>
        <div class="grid">${BOARDS.map((b) => `<button class="skin ${b.id === p.board ? 'sel' : ''}" data-act="board" data-id="${b.id}"><img class="bd" src="${boardSwatchURL(b.id)}" alt=""><span>${b.name}</span></button>`).join('')}</div>
        <label class="f" style="margin-top:16px">장비</label>
        <div class="seg"><button class="${p.gear === 'board' ? 'sel' : ''}" data-act="gear" data-id="board">🏂 스노보드</button><button class="${p.gear === 'ski' ? 'sel' : ''}" data-act="gear" data-id="ski">⛷️ 스키</button></div>
        <div class="row" style="margin-top:18px"><button class="btn ghost" data-act="title">← 완료</button></div>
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
  showResults(list, meId, mode) {
    this.resultsData = { list, meId, mode };
    this.app.hud.show(false);
    document.getElementById('touch').classList.add('hidden');
    this.show('results');
  }
  render_results() {
    if (!this.resultsData) return;
    const { list, meId, mode } = this.resultsData;
    const me = list.find((x) => x.id === meId) || list[0];
    const msg = me.place === 1 ? '🥇 우승! 최고예요!' : me.place === 2 ? '🥈 아쉽다! 2위' : me.place === 3 ? '🥉 시상대 입성!' : me.time == null ? '완주하지 못했어요' : '다음엔 더 빨리 달려봐요!';
    const e = this.el.results;
    e.innerHTML = `
      <div class="panel glass">
        <div class="res-head"><div class="res-place">${me.place}<small style="font-size:.4em">위</small></div><div><div class="res-msg">${msg}</div><div class="sub">기록 ${fmtTime(me.time)} · 트릭 점수 ${me.score}</div></div></div>
        <div class="rt">${list.map((x) => `<div class="rr ${x.id === meId ? 'me' : ''}"><span class="pn">${x.place}</span><img src="${avatarURL(x.char, 68)}" alt=""><span>${esc(x.name)}${x.ai ? '<small>AI</small>' : ''}</span><span class="tm">${fmtTime(x.time)}</span><span class="sc">${x.score}점</span></div>`).join('')}</div>
        <div class="res-btns">
          ${mode === 'solo' ? '<button class="btn ghost" data-act="title">메뉴로</button><button class="btn go big" data-act="again">다시 달리기</button>' : '<button class="btn ghost" data-act="leave">방 나가기</button><button class="btn go big" data-act="again">대기실로</button>'}
        </div>
      </div>`;
    this.bind(e);
  }

  // ------------------------------------------------------------ 설정
  render_settings() {
    const s = this.app.settings;
    const seg = (k, opts) => `<div class="seg">${opts.map(([v, t]) => `<button class="${String(s[k]) === String(v) ? 'sel' : ''}" data-act="setting" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div>`;
    const e = this.el.settings;
    e.innerHTML = `
      <div class="panel glass" style="margin:auto;width:min(460px,100%)">
        <h2>설정</h2>
        <label class="f">그래픽 품질</label>${seg('quality', [['high', '높음'], ['low', '낮음 (모바일 추천)']])}
        <p class="hint">낮음: 그림자 끔 · 숲/눈 입자 감소 · 해상도 낮춤. 다음 레이스부터 적용돼요.</p>
        <label class="f" style="margin-top:16px">배경 음악</label>${seg('music', [['on', '켜기'], ['off', '끄기']])}
        <label class="f" style="margin-top:16px">소리</label>${seg('sound', [['on', '켜기'], ['off', '음소거']])}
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
