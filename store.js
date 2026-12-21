// 계정/쿠폰 저장소
//  - DATABASE_URL 이 있으면 Postgres (Neon/Supabase/Render Postgres 등) — 재배포/재시작에도 유지됨
//  - 없으면 JSON 파일(DATA_DIR/accounts.json, DATA_DIR/coupons.json) — 로컬 개발용. Render 무료 플랜은 디스크가 임시라서 재시작 시 사라짐!
// 모든 계정을 메모리에 올려 두고(취미 규모), 변경 때마다 저장소에 반영한다.
import fs from 'fs';
import path from 'path';

class FileStore {
  constructor(dir) {
    this.kind = 'file';
    this.dir = dir;
    this.file = path.join(dir, 'accounts.json');
    this.couponFile = path.join(dir, 'coupons.json');
    this.map = new Map();
    this.coupons = new Map();          // code -> { code, coins, maxUses, usedBy, createdAt, createdBy }
    this.timer = null;
  }
  async init() {
    fs.mkdirSync(this.dir, { recursive: true });
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const [k, v] of Object.entries(data)) this.map.set(k, v);
    } catch (e) { if (e.code !== 'ENOENT') console.error('accounts.json 읽기 실패:', e.message); }
    try {
      const data = JSON.parse(fs.readFileSync(this.couponFile, 'utf8'));
      for (const [c, v] of Object.entries(data)) this.coupons.set(c, v);
    } catch (e) { if (e.code !== 'ENOENT') console.error('coupons.json 읽기 실패:', e.message); }
    return this;
  }
  get(k) { return this.map.get(k); }
  has(k) { return this.map.has(k); }
  values() { return [...this.map.values()]; }
  put(k, v) {
    this.map.set(k, v);
    this.schedule();
  }
  del(k) {
    const had = this.map.has(k);
    this.map.delete(k);
    if (had) this.schedule();
  }
  // 쿠폰(보상 코드)
  couponGet(code) { return this.coupons.get(code); }
  couponPut(code, v) { this.coupons.set(code, v); this.schedule(); }
  couponDel(code) { const had = this.coupons.delete(code); if (had) this.schedule(); return had; }
  couponValues() { return [...this.coupons.values()]; }
  schedule() {
    if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.writeNow(); }, 400);
  }
  writeNow() {
    const write = (file, obj) => {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(obj));
      fs.renameSync(tmp, file);          // 원자적 교체: 쓰는 도중 꺼져도 파일이 깨지지 않음
    };
    write(this.file, Object.fromEntries(this.map));
    write(this.couponFile, Object.fromEntries(this.coupons));
  }
  async flush() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } this.writeNow(); }
  size() { return this.map.size; }
}

class PgStore {
  constructor(pool) {
    this.kind = 'postgres';
    this.pool = pool;
    this.map = new Map();
    this.coupons = new Map();
    this.pending = new Map();          // key -> { op: 'put' | 'del', v }
    this.pendingCoupons = new Map();   // code -> { op: 'put' | 'del', v }
    this.writing = null;
  }
  async init() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS accounts (username_key text, data jsonb, updated_at timestamptz)');
    await this.pool.query('CREATE UNIQUE INDEX IF NOT EXISTS accounts_username_key_idx ON accounts (username_key)');
    await this.pool.query('CREATE TABLE IF NOT EXISTS coupons (code text, data jsonb, updated_at timestamptz)');
    await this.pool.query('CREATE UNIQUE INDEX IF NOT EXISTS coupons_code_idx ON coupons (code)');   // PRIMARY KEY 대신 고유 인덱스 (pg-mem 호환)
    const r = await this.pool.query('SELECT username_key, data FROM accounts');
    for (const row of r.rows) this.map.set(row.username_key, typeof row.data === 'string' ? JSON.parse(row.data) : row.data);
    const c = await this.pool.query('SELECT code, data FROM coupons');
    for (const row of c.rows) this.coupons.set(row.code, typeof row.data === 'string' ? JSON.parse(row.data) : row.data);
    return this;
  }
  get(k) { return this.map.get(k); }
  has(k) { return this.map.has(k); }
  values() { return [...this.map.values()]; }
  put(k, v) {
    this.map.set(k, v);
    this.pending.set(k, { op: 'put', v });
    this.kick();
  }
  del(k) {
    const had = this.map.has(k);
    this.map.delete(k);
    this.pending.set(k, { op: 'del' });
    if (had) this.kick();
  }
  // 쿠폰(보상 코드)
  couponGet(code) { return this.coupons.get(code); }
  couponPut(code, v) {
    this.coupons.set(code, v);
    this.pendingCoupons.set(code, { op: 'put', v });
    this.kick();
  }
  couponDel(code) {
    const had = this.coupons.delete(code);
    if (had) { this.pendingCoupons.set(code, { op: 'del' }); this.kick(); }
    return had;
  }
  couponValues() { return [...this.coupons.values()]; }
  kick() {
    if (this.writing) return;
    this.writing = (async () => {
      try {
        while (this.pending.size || this.pendingCoupons.size) {
          if (this.pending.size) {
            const [k, item] = this.pending.entries().next().value;
            this.pending.delete(k);
            try {
              if (item.op === 'del') {
                await this.pool.query('DELETE FROM accounts WHERE username_key = $1', [k]);
              } else {
                await this.pool.query(
                  'INSERT INTO accounts (username_key, data, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (username_key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()',
                  [k, JSON.stringify(item.v)],
                );
              }
            } catch (e) {
              console.error('계정 저장 실패:', e.message);
              if (!this.pending.has(k)) this.pending.set(k, item);     // 다시 시도
              await new Promise((r) => setTimeout(r, 1500));
            }
          }
          if (this.pendingCoupons.size) {
            const [code, item] = this.pendingCoupons.entries().next().value;
            this.pendingCoupons.delete(code);
            try {
              if (item.op === 'del') {
                await this.pool.query('DELETE FROM coupons WHERE code = $1', [code]);
              } else {
                await this.pool.query(
                  'INSERT INTO coupons (code, data, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (code) DO UPDATE SET data = EXCLUDED.data, updated_at = now()',
                  [code, JSON.stringify(item.v)],
                );
              }
            } catch (e) {
              console.error('쿠폰 저장 실패:', e.message);
              if (!this.pendingCoupons.has(code)) this.pendingCoupons.set(code, item);
              await new Promise((r) => setTimeout(r, 1500));
            }
          }
        }
      } finally { this.writing = null; }
    })();
  }
  async flush() {
    while (this.writing || this.pending.size || this.pendingCoupons.size) { this.kick(); await this.writing; }
  }
  size() { return this.map.size; }
}

export async function createStore({ databaseUrl, dataDir, pool } = {}) {
  if (pool) return new PgStore(pool).init();
  if (databaseUrl) {
    const { default: pg } = await import('pg');
    const local = /localhost|127\.0\.0\.1/.test(databaseUrl);
    const p = new pg.Pool({ connectionString: databaseUrl, ssl: local ? false : { rejectUnauthorized: false }, max: 4 });
    return new PgStore(p).init();
  }
  return new FileStore(dataDir || './data').init();
}
