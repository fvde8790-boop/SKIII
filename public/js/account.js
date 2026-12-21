// 자체 계정: 토큰은 localStorage, 데이터(코인/스킨/설정/키/기록)는 서버에 저장
const TK = 'skiii.token';
const rd = () => { try { return localStorage.getItem(TK) || ''; } catch { return ''; } };
const wr = (v) => { try { v ? localStorage.setItem(TK, v) : localStorage.removeItem(TK); } catch {} };

export class Account {
  constructor() {
    this.token = rd();
    this.user = null;
    this.offline = false;          // 토큰은 있지만 서버에 못 닿은 상태
    this.syncTimer = null;
    this.onChange = null;
  }
  get loggedIn() { return !!this.user; }

  async api(path, body, method) {
    const r = await fetch('/api' + path, {
      method: method || (body ? 'POST' : 'GET'),
      headers: { 'content-type': 'application/json', ...(this.token ? { authorization: 'Bearer ' + this.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || '요청에 실패했어요.'); e.status = r.status; throw e; }
    return j;
  }
  set(user) { this.user = user; this.onChange?.(user); }

  async init() {
    if (!this.token) return null;
    try { this.set((await this.api('/me')).user); this.offline = false; }
    catch (e) {
      if (e.status === 401) { this.token = ''; wr(''); }
      else this.offline = true;
    }
    return this.user;
  }
  async auth(kind, username, password) {
    const j = await this.api('/' + kind, { username, password });
    this.token = j.token; wr(j.token); this.offline = false; this.set(j.user);
    return j.user;
  }
  login(u, p) { return this.auth('login', u, p); }
  register(u, p) { return this.auth('register', u, p); }
  logout() { this.token = ''; wr(''); this.user = null; clearTimeout(this.syncTimer); this.onChange?.(null); }

  // 장착/설정/키는 잠깐 모았다가 한 번에 저장
  queueSync(getPayload) {
    if (!this.user) return;
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => this.syncNow(getPayload()), 700);
  }
  async syncNow(payload) {
    if (!this.user) return;
    try { this.user = (await this.api('/sync', payload)).user; } catch (e) { if (e.status === 401) this.logout(); }
  }
  async buy(kind, id) { const j = await this.api('/buy', { kind, id }); this.set(j.user); return j.user; }
  async reportSolo(body) { const j = await this.api('/solo-result', body); this.set(j.user); return j; }
  async refresh() { try { this.set((await this.api('/me')).user); } catch {} }

  // 보상 코드(쿠폰)
  async redeem(code) { const j = await this.api('/redeem', { code }); this.set(j.user); return j; }

  // ⚡ 데일리 미션 · 🏅 업적 보상 수령
  async claimMission(kind, id) { const j = await this.api('/missions/claim', { kind, id }); this.set(j.user); return j; }

  // 👥 친구
  async friends() { return this.api('/friends'); }
  async friendRequest(username) { const j = await this.api('/friends/request', { username }); if (j.user) this.set(j.user); return j; }
  async friendAccept(username) { const j = await this.api('/friends/accept', { username }); if (j.user) this.set(j.user); return j; }
  async friendReject(username) { const j = await this.api('/friends/reject', { username }); if (j.user) this.set(j.user); return j; }
  async friendRemove(username) { const j = await this.api('/friends/remove', { username }); if (j.user) this.set(j.user); return j; }

  // 글로벌 리더보드 (공개)
  async leaderboard(mapId) { return this.api('/leaderboard?map=' + encodeURIComponent(mapId)); }

  // 관리자 전용
  async adminAccounts() { return this.api('/admin/accounts'); }
  async adminCoins(username, payload) { return this.api('/admin/coins', { username, ...payload }); }
  async adminUnlockAll(username) { return this.api('/admin/unlock-all', { username }); }
  async adminDelete(username) { return this.api('/admin/delete', { username }); }
  async adminResetRecord(username, mapId) { return this.api('/admin/reset-record', { username, mapId }); }
  async adminCoupons() { return this.api('/admin/coupons'); }
  async adminCreateCoupon(body) { return this.api('/admin/coupons', body); }
  async adminDeleteCoupon(code) { return this.api('/admin/coupons/' + encodeURIComponent(code), null, 'DELETE'); }
}
