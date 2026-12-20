// 계정 저장소
//  - DATABASE_URL 이 있으면 Postgres (Neon/Supabase/Render Postgres 등) — 재배포/재시작에도 유지됨
//  - 없으면 JSON 파일(DATA_DIR/accounts.json) — 로컬 개발용. Render 무료 플랜은 디스크가 임시라서 재시작 시 사라짐!
// 모든 계정을 메모리에 올려 두고(취미 규모), 변경 때마다 저장소에 반영한다.
import fs from 'fs';
import path from 'path';

class FileStore {
  constructor(dir) {
    this.kind = 'file';
    this.dir = dir;
    this.file = path.join(dir, 'accounts.json');
    this.map = new Map();
    this.timer = null;
  }
  async init() {
    fs.mkdirSync(this.dir, { recursive: true });
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const [k, v] of Object.entries(data)) this.map.set(k, v);
    } catch (e) { if (e.code !== 'ENOENT') console.error('accounts.json 읽기 실패:', e.message); }
    return this;
  }
  get(k) { return this.map.get(k); }
  has(k) { return this.map.has(k); }
  put(k, v) {
    this.map.set(k, v);
    if (!this.timer) this.timer = setTimeout(() => { this.timer = null; this.writeNow(); }, 400);
  }
  writeNow() {
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.map)));
    fs.renameSync(tmp, this.file);          // 원자적 교체: 쓰는 도중 꺼져도 파일이 깨지지 않음
  }
  async flush() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } this.writeNow(); }
  size() { return this.map.size; }
}

class PgStore {
  constructor(pool) {
    this.kind = 'postgres';
    this.pool = pool;
    this.map = new Map();
    this.pending = new Map();      // key -> 최신 값 (저장 대기)
    this.writing = null;
  }
  async init() {
    await this.pool.query('CREATE TABLE IF NOT EXISTS accounts (username_key text, data jsonb, updated_at timestamptz)');
    await this.pool.query('CREATE UNIQUE INDEX IF NOT EXISTS accounts_username_key_idx ON accounts (username_key)');
    const r = await this.pool.query('SELECT username_key, data FROM accounts');
    for (const row of r.rows) this.map.set(row.username_key, typeof row.data === 'string' ? JSON.parse(row.data) : row.data);
    return this;
  }
  get(k) { return this.map.get(k); }
  has(k) { return this.map.has(k); }
  put(k, v) {
    this.map.set(k, v);
    this.pending.set(k, v);
    this.kick();
  }
  kick() {
    if (this.writing) return;
    this.writing = (async () => {
      try {
        while (this.pending.size) {
          const [k, v] = this.pending.entries().next().value;
          this.pending.delete(k);
          try {
            await this.pool.query(
              'INSERT INTO accounts (username_key, data, updated_at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (username_key) DO UPDATE SET data = EXCLUDED.data, updated_at = now()',
              [k, JSON.stringify(v)],
            );
          } catch (e) {
            console.error('계정 저장 실패:', e.message);
            if (!this.pending.has(k)) this.pending.set(k, v);     // 다시 시도
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
      } finally { this.writing = null; }
    })();
  }
  async flush() { while (this.writing || this.pending.size) { this.kick(); await this.writing; } }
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
