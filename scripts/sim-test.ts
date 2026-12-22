// 가짜 기록 시험: npm run sim
// 30분 동안 2,250m를 걷고 중간에 3분 쉰다. 1초마다 위치가 온다 (쉬는 동안은 안 온다).
// 위치 오차 3m·5m·8m로 20번씩 돌려 거리 오차가 모두 10% 안쪽인지 본다.
// 쉬는 3분은 끊김 0번, 걷는 중 5분이 빠지면 끊김 1번이어야 한다.
// 좌표는 실제 장소가 아니라 바다 위의 임의 점에서 시작한다.

import { summarize, type Pt } from '../src/track';

const ORIGIN = { lat: 10, lon: 150 };
const M_PER_DEG_LAT = 111_320;
const mPerDegLon = M_PER_DEG_LAT * Math.cos((ORIGIN.lat * Math.PI) / 180);

const TOTAL_S = 30 * 60;
const REST_S = 3 * 60;
const WALK_M = 2250;
const SPEED = WALK_M / (TOTAL_S - REST_S); // 약 1.39 m/s
const REST_AT_S = 12 * 60; // 12분째에 3분 쉰다

// 꺾이는 길: 동 600m → 북 400m → 동 300m → 남 250m → 서 ... (총 2,250m를 다 쓸 만큼)
const LEGS: [number, number, number][] = [
  [1, 0, 600],
  [0, 1, 400],
  [1, 0, 300],
  [0, -1, 250],
  [1, 0, 350],
  [0, 1, 350],
];

function positionAt(dist: number): { x: number; y: number } {
  let x = 0;
  let y = 0;
  let left = dist;
  for (const [dx, dy, len] of LEGS) {
    const step = Math.min(left, len);
    x += dx * step;
    y += dy * step;
    left -= step;
    if (left <= 0) break;
  }
  return { x, y };
}

// 시드가 있는 난수 (매번 같은 결과)
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
function gauss(r: () => number) {
  const u = Math.max(r(), 1e-12);
  const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

type Walk = { points: Pt[]; trueKeptM: number };

/** errM: 위치 오차(m). 동서·남북 각각 이 크기의 표준편차로 흔든다. */
function makeWalk(errM: number, seed: number, missFromS?: number, missS = 0): Walk {
  const r = rng(seed);
  const points: Pt[] = [];
  const t0 = 1_700_000_000_000;
  let walked = 0;
  let missedM = 0;
  for (let s = 0; s <= TOTAL_S; s++) {
    const resting = s > REST_AT_S && s <= REST_AT_S + REST_S;
    if (s > 0 && !resting) walked += SPEED;
    const missing = missFromS != null && s > missFromS && s <= missFromS + missS;
    if (missing && !resting) missedM += SPEED;
    if (resting || missing) continue; // 멈춰 있거나 빠진 동안은 점이 오지 않는다
    const p = positionAt(walked);
    const x = p.x + gauss(r) * errM;
    const y = p.y + gauss(r) * errM;
    points.push({
      t: t0 + s * 1000,
      lat: ORIGIN.lat + y / M_PER_DEG_LAT,
      lon: ORIGIN.lon + x / mPerDegLon,
    });
  }
  return { points, trueKeptM: WALK_M - missedM };
}

let failed = 0;
function check(ok: boolean, msg: string) {
  if (!ok) failed++;
  console.log(`${ok ? '통과' : '실패'}  ${msg}`);
}

console.log(`걷는 속도 ${SPEED.toFixed(3)} m/s, 쉬는 시간 ${REST_S}초\n`);

for (const err of [3, 5, 8]) {
  let worst = 0;
  let gapsOk = true;
  const errs: number[] = [];
  for (let i = 0; i < 20; i++) {
    const { points } = makeWalk(err, err * 1000 + i);
    const s = summarize(points);
    const e = Math.abs(s.distanceM - WALK_M) / WALK_M;
    errs.push(e);
    worst = Math.max(worst, e);
    if (s.gapCount !== 0) gapsOk = false;
  }
  const avg = errs.reduce((a, b) => a + b, 0) / errs.length;
  check(worst < 0.1, `오차 ${err}m: 20번 중 가장 큰 거리 오차 ${(worst * 100).toFixed(1)}% (평균 ${(avg * 100).toFixed(1)}%)`);
  check(gapsOk, `오차 ${err}m: 쉬는 3분 동안 점이 안 와도 끊김 0번 (20번 모두)`);
}

console.log('');
for (const err of [3, 5, 8]) {
  let gapsOk = true;
  let worst = 0;
  let longestOk = true;
  for (let i = 0; i < 20; i++) {
    // 20분째부터 5분 동안 걷는 중에 위치가 빠진다
    const { points, trueKeptM } = makeWalk(err, 77_000 + err * 100 + i, 20 * 60, 5 * 60);
    const s = summarize(points);
    if (s.gapCount !== 1) gapsOk = false;
    if (Math.abs(s.longestGapMs - 301_000) > 2000) longestOk = false;
    worst = Math.max(worst, Math.abs(s.distanceM - trueKeptM) / trueKeptM);
  }
  check(gapsOk, `오차 ${err}m: 걷는 중 5분이 빠지면 끊김 1번 (20번 모두)`);
  check(longestOk, `오차 ${err}m: 가장 길게 끊긴 시간이 약 5분`);
  check(worst < 0.1, `오차 ${err}m: 끊긴 구간을 뺀 거리 오차 가장 큰 값 ${(worst * 100).toFixed(1)}%`);
}

console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
