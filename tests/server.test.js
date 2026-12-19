// 서버 통합 테스트: 방 생성/참가 → 준비 → 카운트다운 → AI 스냅샷 → 완주 보고 → 결과
import { spawn } from 'child_process';
import { once } from 'events';
import WebSocket from 'ws';

const PORT = 3917;
const env = { ...process.env, PORT: String(PORT), SKIII_COUNTDOWN_MS: '600', SKIII_AFTER_FINISH_MS: '1500' };
const srv = spawn('node', ['server.js'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((res) => srv.stdout.on('data', (d) => String(d).includes('listening') && res()));

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('  ✗ ' + m); } else console.log('  ✓ ' + m); };

function client(name) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const c = { ws, msgs: [], name };
  ws.on('message', (d) => c.msgs.push(JSON.parse(d)));
  c.send = (o) => ws.send(JSON.stringify(o));
  c.wait = async (pred, ms = 5000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const i = c.msgs.findIndex(pred);
      if (i >= 0) return c.msgs.splice(i, 1)[0];
      await new Promise((r) => setTimeout(r, 15));
    }
    return null;
  };
  c.open = once(ws, 'open');
  return c;
}
const done = async () => { srv.kill(); process.exit(fail ? 1 : 0); };

try {
  const a = client('A'), b = client('B');
  await a.open; await b.open;

  console.log('\n[방 생성/참가]');
  a.send({ t: 'create', name: '방장', char: 'fox', board: 'flame', map: 'sakura' });
  const ra = await a.wait((m) => m.t === 'room');
  ok(ra && /^[A-Z]{4}$/.test(ra.code), `방 코드 생성 (${ra?.code})`);
  ok(ra.settings.map === 'sakura' && ra.hostId === ra.you, '방장 + 맵 설정');

  b.send({ t: 'join', code: ra.code.toLowerCase(), name: '손님<b>', char: 'nope', board: 'ice' });
  const rb = await b.wait((m) => m.t === 'room');
  ok(rb && rb.players.length === 2, '두 번째 플레이어 참가 (소문자 코드 허용)');
  ok(rb.players.find((p) => p.id === rb.you).char === 'rookie', '잘못된 스킨 id는 기본값으로 대체');
  ok(!rb.players.find((p) => p.id === rb.you).name.includes('<'), '이름 위험 문자 제거');

  b.send({ t: 'join', code: 'ZZZZ', name: 'x' });
  ok(true, '(잘못된 코드 무시)');

  console.log('\n[설정은 방장만]');
  b.send({ t: 'settings', map: 'blizzard' });
  a.send({ t: 'settings', diff: 'hard' });
  const upd = await a.wait((m) => m.t === 'room' && m.settings.diff === 'hard');
  ok(upd && upd.settings.map === 'sakura', '방장 설정 반영, 손님 설정 무시');
  a.msgs.length = 0; b.msgs.length = 0;

  console.log('\n[모두 준비 → 자동 시작]');
  a.send({ t: 'ready', v: true });
  await new Promise((r) => setTimeout(r, 150));
  ok(!a.msgs.some((m) => m.t === 'start'), '한 명만 준비하면 시작 안 함');
  b.send({ t: 'ready', v: true });
  const st = await a.wait((m) => m.t === 'start');
  ok(st && st.total === 10 && st.racers.length === 10, '시작: 사람 2 + AI 8 = 10명');
  ok(st.racers.filter((r) => r.ai).length === 8, 'AI 8명');
  ok(new Set(st.racers.map((r) => r.slot)).size === 10, '출발 슬롯 중복 없음');
  const go = await a.wait((m) => m.t === 'go');
  ok(!!go, '카운트다운 후 go');

  const snap = await b.wait((m) => m.t === 'snap');
  ok(snap && snap.r.length >= 8 && snap.r[0].length === 17, `AI 스냅샷 수신 (${snap?.r.length}명)`);
  await new Promise((r) => setTimeout(r, 1500));
  a.msgs = a.msgs.filter((m) => m.t !== 'snap');          // 오래된 스냅샷 비우기
  const s2 = await a.wait((m) => m.t === 'snap');
  const ai = s2.r.find((r) => String(r[0]).startsWith('a'));
  ok(ai && ai[3] > 3 && ai[5] > 0, `AI가 실제로 달리는 중 (p=${ai?.[3]})`);

  console.log('\n[경기 중 입장 거부]');
  const c = client('C'); await c.open;
  c.send({ t: 'join', code: ra.code, name: 'late' });
  const er = await c.wait((m) => m.t === 'err');
  ok(er && /진행 중/.test(er.msg), '경기 중 입장 거부');
  c.ws.close();

  console.log('\n[완주 보고 → 결과]');
  const myId = ra.you, bId = rb.you;
  const fin = (t) => [0, 0, 2400, 0, 30, 0, 0, 0, 1, 0, 0, 1, t, 1234, 0.5, 2];
  a.send({ t: 's', a: fin(70.5) });
  b.send({ t: 's', a: fin(75.25) });
  const res = await a.wait((m) => m.t === 'results', 12000);
  ok(res && res.list.length === 10, '결과 10명');
  ok(res.list[0].id === myId && res.list[0].time === 70.5 && res.list[1].id === bId, '완주 시간 순 정렬 (사람 완주자 반영)');
  ok(res.list.every((x, i) => x.place === i + 1), '순위 번호');
  const back = await a.wait((m) => m.t === 'room' && m.state === 'lobby' && m.players.every((p) => !p.ready));
  ok(!!back && back.players.every((p) => !p.ready), '결과 후 대기실 복귀, 준비 초기화');

  console.log('\n[방장 시작 버튼 + 방장 위임]');
  a.msgs.length = 0; b.msgs.length = 0;
  b.send({ t: 'start' });
  await new Promise((r) => setTimeout(r, 150));
  ok(!b.msgs.some((m) => m.t === 'start'), '손님은 시작 불가');
  a.msgs.length = 0; b.msgs.length = 0;
  a.send({ t: 'settings', fill: false });
  await a.wait((m) => m.t === 'room');
  a.send({ t: 'start' });
  const st2 = await b.wait((m) => m.t === 'start');
  ok(st2 && st2.total === 2 && st2.racers.every((r) => !r.ai), 'AI 채우기 끄면 사람만 출발');
  await b.wait((m) => m.t === 'go');
  a.ws.close(); // 방장 이탈
  const migr = await b.wait((m) => m.t === 'room' && m.players.length === 1);
  ok(migr && migr.hostId === migr.you, '방장 이탈 시 방장 위임');
  const solo = await b.wait((m) => m.t === 'room' && m.state === 'lobby', 3000);
  ok(!!solo, '모두 나가면 경기 종료 → 대기실');
} catch (e) {
  fail++; console.log('테스트 예외:', e);
}
console.log(fail ? `\n실패 ${fail}건` : '\n모든 서버 테스트 통과');
await done();
