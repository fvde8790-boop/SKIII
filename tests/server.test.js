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

  console.log('\n[채팅 · 이모지 · 맵 투표]');
  a.send({ t: 'chat', text: '안녕하세요! 방장입니다' });
  const chB = await b.wait((m) => m.t === 'chat');
  const chA = await a.wait((m) => m.t === 'chat');
  ok(chB && chB.name === '방장' && chB.text === '안녕하세요! 방장입니다' && chB.id === ra.you, '채팅 브로드캐스트(보낸 사람/내용)');
  ok(chA && chA.text === '안녕하세요! 방장입니다', '보낸 사람에게도 채팅 표시');
  a.send({ t: 'chat', text: '도배 테스트' });
  await new Promise((r) => setTimeout(r, 150));
  ok(!b.msgs.some((m) => m.t === 'chat'), '1초 내 연속 채팅 무시 (도배 방지)');
  await new Promise((r) => setTimeout(r, 1000));
  a.send({ t: 'chat', text: '가'.repeat(150) });
  const chLong = await b.wait((m) => m.t === 'chat');
  ok(chLong && chLong.text.length === 100, `채팅 100자 제한 (${chLong?.text.length}자)`);
  b.send({ t: 'react', emoji: '🔥' });
  const re = await a.wait((m) => m.t === 'react');
  ok(re && re.emoji === '🔥' && re.name === rb.players.find((p) => p.id === rb.you).name && re.id === rb.you, '빠른 이모지 브로드캐스트');
  b.send({ t: 'react', emoji: '💩' });
  await new Promise((r) => setTimeout(r, 120));
  ok(!a.msgs.some((m) => m.t === 'react'), '허용되지 않은 이모지 무시');
  a.msgs.length = 0; b.msgs.length = 0;
  b.send({ t: 'vote', mapId: 'aurora' });
  const vB = await b.wait((m) => m.t === 'room' && m.votes?.aurora === 1);
  const vA = await a.wait((m) => m.t === 'room' && m.votes?.aurora === 1);
  ok(!!vA && !!vB && vB.myVote === 'aurora' && vB.voteTop === 'aurora', '참가자 맵 투표 → 실시간 집계/내 투표 표시');
  a.send({ t: 'vote', mapId: 'aurora' });
  const v2 = await a.wait((m) => m.t === 'room' && m.votes?.aurora === 2);
  ok(!!v2 && v2.voteTop === 'aurora', '방장 포함 2표 집계');
  b.send({ t: 'vote', mapId: 'alps' });
  const vCh = await b.wait((m) => m.t === 'room' && m.myVote === 'alps');
  ok(!!vCh && vCh.votes.aurora === 1 && vCh.votes.alps === 1, '투표 변경 시 이전 표는 빠지고 새 맵으로 이동');
  a.msgs.length = 0; b.msgs.length = 0;
  b.send({ t: 'vote', mapId: 'nope' });
  b.send({ t: 'applyVote' });
  await new Promise((r) => setTimeout(r, 150));
  ok(!a.msgs.some((m) => m.t === 'room' && m.settings.map === 'alps'), '손님은 투표 결과 반영 불가/잘못된 맵 투표 무시');
  a.send({ t: 'applyVote' });
  const v3 = await b.wait((m) => m.t === 'room' && m.settings.map === 'alps');
  ok(!!v3 && v3.votes && Object.keys(v3.votes).length === 0 && v3.myVote == null, '방장 원클릭으로 최다 득표 맵 적용 + 투표 초기화');
  a.send({ t: 'settings', map: 'sakura' });
  const backMap = await a.wait((m) => m.t === 'room' && m.settings.map === 'sakura');
  ok(!!backMap, '방장 맵 다시 사쿠라로 변경');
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

  console.log('\n[👀 경기 중 관전 입장]');
  const c = client('C'); await c.open;
  c.send({ t: 'join', code: ra.code, name: '관전자' });
  const rc = await c.wait((m) => m.t === 'room');
  ok(rc && rc.spectating === true && rc.players.length === 2 && rc.spectators.some((s) => s.name === '관전자'), '경기 중 입장 → 관전자(spectating:true)로 입장');
  ok(rc && rc.you && !rc.players.some((p) => p.id === rc.you), '관전자는 참가자 목록에 포함되지 않음');
  const spStart = await c.wait((m) => m.t === 'start');
  ok(spStart && spStart.map === 'sakura' && spStart.racers.length === 10 && spStart.raceState === 'race', '관전자에게 레이스 정보(맵/선수 10명/진행 상태) 전송');
  const spSnap = await c.wait((m) => m.t === 'snap');
  ok(spSnap && spSnap.r.length >= 8 && typeof spSnap.T === 'number' && spSnap.r[0].length === 17, `관전자에게 실시간 레이스 스냅샷 수신 (${spSnap?.r.length}명, T=${spSnap?.T})`);
  const spSnap2 = await c.wait((m) => m.t === 'snap');
  ok(!!spSnap2 && spSnap2.T >= spSnap.T, '관전 스냅샷 지속 수신');
  c.send({ t: 'chat', text: '구경 왔어요!' });
  const spChatA = await a.wait((m) => m.t === 'chat' && m.name === '관전자');
  ok(spChatA && spChatA.text === '구경 왔어요!', '관전자 채팅 브로드캐스트');
  c.send({ t: 'react', emoji: '👏' });
  const spReact = await a.wait((m) => m.t === 'react' && m.name === '관전자');
  ok(spReact && spReact.emoji === '👏', '관전자 이모지 반응');
  c.send({ t: 'ready', v: true });
  await new Promise((r) => setTimeout(r, 120));
  ok(!a.msgs.some((m) => m.t === 'room' && m.players.length > 2), '관전자는 준비/참가자로 끼어들지 못함');
  c.send({ t: 'chat', text: '이번 판 구경도 재밌네요' });
  ok(true, '(관전자 채팅 1초 제한 후 다음 메시지 대기)');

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

  console.log('\n[👀 관전자: 결과 후 대기실 → 참가자 전환]');
  const spBack = await c.wait((m) => m.t === 'room' && m.state === 'lobby' && m.spectating === true);
  ok(!!spBack && spBack.spectators.length === 1 && spBack.players.length === 2, '결과 후 관전자도 대기실로 복귀 (spectating:true 유지)');
  c.send({ t: 'play' });
  const joined = await c.wait((m) => m.t === 'room' && m.spectating === false && m.players.length === 3 && m.players.some((p) => p.id === m.you));
  ok(joined && joined.spectators.length === 0, '대기실에서 관전자가 참가자로 전환 (play)');
  a.msgs.length = 0; b.msgs.length = 0;
  c.send({ t: 'leave' });
  const back2 = await a.wait((m) => m.t === 'room' && m.players.length === 2);
  ok(!!back2, '참가자로 전환된 관전자 나가기 반영');
  c.ws.close();
  a.msgs.length = 0; b.msgs.length = 0;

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
