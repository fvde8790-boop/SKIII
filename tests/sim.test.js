// 시뮬레이션 테스트: 모든 맵에서 AI 10명이 완주하는지, 시간/트릭/충돌 통계 확인
import { MAPS, DIFFICULTIES } from '../shared/maps.js';
import { buildCourse } from '../shared/course.js';
import { createRacer, stepRacer, DT } from '../shared/sim.js';
import { createAI, aiInput } from '../shared/ai.js';

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('  ✗ ' + m); } else console.log('  ✓ ' + m); };

for (const map of MAPS) {
  const course = buildCourse(map);
  console.log(`\n[${map.id}] 장애물 ${course.obstacles.length}, 점프대 ${course.ramps.length}, 패드 ${course.pads.length}`);
  // 재현성
  const c2 = buildCourse(map);
  ok(c2.obstacles.length === course.obstacles.length && c2.height(3, 500) === course.height(3, 500), '시드 재현성');

  for (const diff of DIFFICULTIES) {
    const n = 10;
    const racers = [], ais = [];
    for (let i = 0; i < n; i++) { racers.push(createRacer(course, i, i, n)); ais.push(createAI(map.seed, diff, i)); }
    let t = 0;
    while (t < 240 && racers.some((r) => !r.finished)) {
      for (let i = 0; i < n; i++) stepRacer(racers[i], aiInput(racers[i], ais[i], course, DT), DT, course);
      t += DT;
    }
    const times = racers.filter((r) => r.finished).map((r) => r.finTime).sort((a, b) => a - b);
    const tr = racers.reduce((s, r) => s + r.tricks, 0), cr = racers.reduce((s, r) => s + r.crashes, 0);
    const stuck = racers.filter((r) => !r.finished).length;
    console.log(`  ${diff.id.padEnd(6)} 완주 ${times.length}/10  최고 ${times[0]?.toFixed(1)}s  꼴찌 ${times[times.length - 1]?.toFixed(1)}s  트릭 ${tr}  충돌 ${cr}`);
    ok(stuck === 0, `${diff.id}: 전원 완주`);
    ok(times[0] > 33 && times[times.length - 1] < 200, `${diff.id}: 레이스 시간 합리적`);
    ok(tr > 0, `${diff.id}: AI가 트릭을 사용`);
  }
}
console.log(fail ? `\n실패 ${fail}건` : '\n모든 시뮬레이션 테스트 통과');
process.exit(fail ? 1 : 0);
