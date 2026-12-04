// 規則引擎測試：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const code = html.split('/* ENGINE-START */')[1].split('/* ENGINE-END */')[0];
const E = new Function(code + '\nreturn HorseEngine;')();

// 甲：pick(own, target)，1-based 方便閱讀
const p = (own, target) => ({ own: own - 1, target: target - 1 });
const powers = (s, side) => s.horses[side].map(h => (h.alive ? h.power : 'x'));

test('情況一：四匹各不相同，分開兩場', () => {
  const s = E.newGame();
  // 甲 5 打 乙 1；乙 4 打 甲 3
  const { state, report } = E.resolveRound(s, p(5, 1), p(4, 3));
  assert.equal(report.caseType, 1);
  assert.equal(report.duels.length, 2);
  assert.deepEqual(report.duels.map(d => d.result), ['A', 'B']);
  assert.deepEqual(powers(state, 'A'), [1, 2, 'x', 4, 4]);
  assert.deepEqual(powers(state, 'B'), ['x', 2, 3, 3, 5]);
});

test('情況二：完全相同，合併一場（甲 4 對 乙 3）', () => {
  const s = E.newGame();
  const { state, report } = E.resolveRound(s, p(4, 3), p(3, 4));
  assert.equal(report.caseType, 2);
  assert.equal(report.duels.length, 1);
  assert.equal(report.duels[0].result, 'A');
  assert.deepEqual(powers(state, 'A'), [1, 2, 3, 3, 5]);
  assert.deepEqual(powers(state, 'B'), [1, 2, 'x', 4, 5]);
});

test('情況三（甲馬重疊）：甲 5 vs 乙 5+4，合力方贏，兩匹都 -1', () => {
  const s = E.newGame();
  // 甲用 5 打乙 4；乙用 5 打甲 5
  const { state, report } = E.resolveRound(s, p(5, 4), p(5, 5));
  assert.equal(report.caseType, 3);
  const d = report.duels[0];
  assert.deepEqual([d.sumA, d.sumB, d.result], [5, 9, 'B']);
  assert.deepEqual(powers(state, 'A'), [1, 2, 3, 4, 'x']);
  assert.deepEqual(powers(state, 'B'), [1, 2, 3, 3, 4]);
});

test('情況三（乙馬重疊）：乙 4 vs 甲 3+2，合力方贏', () => {
  const s = E.newGame();
  // 甲用 3 打乙 4；乙用 4 打甲 2
  const { state, report } = E.resolveRound(s, p(3, 4), p(4, 2));
  assert.equal(report.caseType, 3);
  const d = report.duels[0];
  assert.deepEqual([d.sumA, d.sumB, d.result], [5, 4, 'A']);
  assert.deepEqual(powers(state, 'A'), [1, 1, 2, 4, 5]);
  assert.deepEqual(powers(state, 'B'), [1, 2, 3, 'x', 5]);
});

test('情況三：合力方輸，兩匹一起陣亡', () => {
  const s = E.newGame();
  // 甲用 1 打乙 5；乙用 5 打甲 2 → 乙 5 vs 甲 1+2
  const { state, report } = E.resolveRound(s, p(1, 5), p(5, 2));
  assert.deepEqual([report.duels[0].sumA, report.duels[0].sumB, report.duels[0].result], [3, 5, 'B']);
  assert.deepEqual(powers(state, 'A'), ['x', 'x', 3, 4, 5]);
  assert.deepEqual(powers(state, 'B'), [1, 2, 3, 4, 4]);
});

test('平手：雙方的馬全部陣亡（包括合力的三匹）', () => {
  const s = E.newGame();
  // 甲 5 vs 乙 3+2
  const { state, report } = E.resolveRound(s, p(5, 3), p(2, 5));
  assert.equal(report.duels[0].result, 'tie');
  assert.deepEqual(powers(state, 'A'), [1, 2, 3, 4, 'x']);
  assert.deepEqual(powers(state, 'B'), [1, 'x', 'x', 4, 5]);
});

test('被對方指定也算出戰：不會回復', () => {
  let s = E.newGame();
  // 第 1 回合：甲 5 打 乙 1（甲 5 → 4）；乙 2 打 甲 1（乙 2 → 1）
  s = E.resolveRound(s, p(5, 1), p(2, 1)).state;
  assert.deepEqual(powers(s, 'A'), ['x', 2, 3, 4, 4]);
  // 第 2 回合：甲 4 打乙 2（乙 2 戰力 1，只是被指定）；乙 3 打甲 5（甲 5 只是被指定）
  const r = E.resolveRound(s, p(4, 2), p(3, 5));
  // 甲 4(4) vs 乙 2(1) → 甲勝；乙 3(3) vs 甲 5(4) → 甲勝
  assert.deepEqual(r.report.duels.map(d => d.result), ['A', 'A']);
  assert.deepEqual(powers(r.state, 'A'), ['x', 2, 3, 3, 3]); // 甲 5 被指定 → 出戰，勝出再 -1
});

test('Q9 疲勞時間線：5 → 4 → 3 → 休息 4 → 休息 5（上限）', () => {
  let s = E.newGame();
  const track = [];
  // 第 1 回合：甲 5 打 乙 1，乙 2 打 甲 1
  s = E.resolveRound(s, p(5, 1), p(2, 1)).state; track.push(s.horses.A[4].power);
  // 第 2 回合：甲 5(4) 打 乙 2(1)，乙 3 打 甲 2
  s = E.resolveRound(s, p(5, 2), p(3, 2)).state; track.push(s.horses.A[4].power);
  // 第 3 回合：甲 5 休息。甲 4 打 乙 3(2)，乙 4 打 甲 3
  s = E.resolveRound(s, p(4, 3), p(4, 3)).state; track.push(s.horses.A[4].power);
  // 第 4 回合：甲 5 再休息
  assert.ok(s.horses.B[3].alive && s.horses.A[3].alive);
  s = E.resolveRound(s, p(4, 4), p(4, 4)).state; track.push(s.horses.A[4].power);
  assert.deepEqual(track, [4, 3, 4, 5]);
  // 再休息一回合也不會超過基礎戰力
  assert.equal(s.horses.A[4].power, 5);
});

test('戰力無下限：1 號馬勝出後變 0，再勝變 -1，仍存活', () => {
  let s = E.newGame();
  // 讓乙的馬先疲勞到 0 以下不太容易，直接手動設定盤面
  s.horses.B[0].power = -3;
  s = E.resolveRound(s, p(1, 1), p(5, 5)).state; // 甲 1(1) vs 乙 1(-3)：甲勝；乙 5 vs 甲 5：平手
  assert.equal(s.horses.A[0].power, 0);
  assert.equal(s.horses.A[0].alive, true);
  s.horses.B[1].power = -5;
  s = E.resolveRound(s, p(1, 2), p(4, 4)).state; // 甲 1(0) vs 乙 2(-5)：甲勝
  assert.equal(s.horses.A[0].power, -1);
  assert.equal(s.horses.A[0].alive, true);
});

test('勝負判定：全滅即輸，同時全滅為和局', () => {
  const s = E.newGame();
  s.horses.A.forEach((h, i) => { h.alive = i === 2; });
  s.horses.B.forEach((h, i) => { h.alive = i === 2; });
  const r = E.resolveRound(s, p(3, 3), p(3, 3));
  assert.equal(r.report.winner, 'draw');

  const s2 = E.newGame();
  s2.horses.B.forEach((h, i) => { h.alive = i === 0; });
  const r2 = E.resolveRound(s2, p(5, 1), p(1, 5));
  assert.equal(r2.report.winner, 'A');
  assert.throws(() => E.resolveRound(r2.state, p(5, 1), p(1, 5)));
});

test('不合法選擇會被拒絕', () => {
  const s = E.newGame();
  s.horses.A[0].alive = false;
  assert.throws(() => E.resolveRound(s, p(1, 2), p(1, 2)));
  assert.throws(() => E.resolveRound(s, p(2, 2), p(1, 1)));
});

test('每回合至少一匹馬陣亡 → 隨機對局最多 10 回合結束', () => {
  for (let g = 0; g < 2000; g++) {
    let s = E.newGame(), rounds = 0;
    while (!s.winner) {
      const before = E.aliveIdx(s, 'A').length + E.aliveIdx(s, 'B').length;
      s = E.resolveRound(s, E.aiPick(s, 'A', 'easy'), E.aiPick(s, 'B', 'easy')).state;
      const after = E.aliveIdx(s, 'A').length + E.aliveIdx(s, 'B').length;
      assert.ok(after < before);
      rounds++;
    }
    assert.ok(rounds <= 10);
  }
});

test('困難 AI 明顯勝過簡單 AI', () => {
  let hard = 0, easy = 0, draw = 0;
  const N = 300;
  for (let g = 0; g < N; g++) {
    let s = E.newGame();
    const hardSide = g % 2 ? 'A' : 'B';
    while (!s.winner) {
      const a = E.aiPick(s, 'A', hardSide === 'A' ? 'hard' : 'easy');
      const b = E.aiPick(s, 'B', hardSide === 'B' ? 'hard' : 'easy');
      s = E.resolveRound(s, a, b).state;
    }
    if (s.winner === 'draw') draw++; else if (s.winner === hardSide) hard++; else easy++;
  }
  console.log(`困難 ${hard} 勝 / 簡單 ${easy} 勝 / 和 ${draw}`);
  assert.ok(hard > easy * 1.5, `hard=${hard} easy=${easy}`);
});

test('矩陣博弈求解：猜硬幣的值為 0、策略各半', () => {
  const sol = E.solveZeroSum([[1, -1], [-1, 1]], 3000);
  assert.ok(Math.abs(sol.v) < 0.02);
  sol.x.forEach(p => assert.ok(Math.abs(p - 0.5) < 0.03));
  sol.y.forEach(p => assert.ok(Math.abs(p - 0.5) < 0.03));
  // 有優勢策略時應選它
  const dom = E.solveZeroSum([[3, 2], [1, 0]], 1000);
  assert.ok(dom.x[0] > 0.97 && dom.y[1] > 0.97);
});

test('大師：馬越少看得越深', () => {
  const s = E.newGame();
  assert.equal(E.masterDepth(s), 2);
  s.horses.A.forEach((h, i) => { h.alive = i < 2; });
  s.horses.B.forEach((h, i) => { h.alive = i < 2; });
  assert.ok(E.masterDepth(s) >= 4); // 2 對 2 最多 4 回合，可以算到終局
});

test('大師 AI 明顯勝過簡單 AI', () => {
  let master = 0, easy = 0, draw = 0;
  for (let g = 0; g < 60; g++) {
    let s = E.newGame();
    const ms = g % 2 ? 'A' : 'B';
    while (!s.winner) {
      const a = E.aiPick(s, 'A', ms === 'A' ? 'master' : 'easy');
      const b = E.aiPick(s, 'B', ms === 'B' ? 'master' : 'easy');
      s = E.resolveRound(s, a, b).state;
    }
    if (s.winner === 'draw') draw++; else if (s.winner === ms) master++; else easy++;
  }
  console.log(`大師 ${master} 勝 / 簡單 ${easy} 勝 / 和 ${draw}`);
  assert.ok(master > easy * 2, `master=${master} easy=${easy}`);
});

test('完美表：開局價值為 0，對稱局面互為相反數', async () => {
  globalThis.window = {};
  await import(new URL('../perfect.js', import.meta.url));
  E.setPerfectTable(globalThis.window.HORSE_PERFECT);
  const s = E.newGame();
  assert.equal(E.perfectValue(s), 0);
  // 第一回合殺掉對方 5 號而不失馬 = 必勝
  const won = E.resolveRound(s, p(2, 5), p(5, 4)).state;
  assert.ok(E.perfectValue(won) > 0.95);
  // 換邊看同一局面，價值相反
  const swapped = E.cloneState(won);
  [swapped.horses.A, swapped.horses.B] = [swapped.horses.B, swapped.horses.A];
  assert.equal(E.perfectValue(swapped), -E.perfectValue(won));
});

test('完美 AI 明顯勝過困難 AI，且所有局面都在表內', () => {
  let perfect = 0, hard = 0, draw = 0;
  for (let g = 0; g < 100; g++) {
    let s = E.newGame();
    const ps = g % 2 ? 'A' : 'B';
    while (!s.winner) {
      const a = E.aiPick(s, 'A', ps === 'A' ? 'perfect' : 'hard');
      const b = E.aiPick(s, 'B', ps === 'B' ? 'perfect' : 'hard');
      s = E.resolveRound(s, a, b).state;
      E.perfectValue(s); // 表缺局面時會拋出錯誤
    }
    if (s.winner === 'draw') draw++; else if (s.winner === ps) perfect++; else hard++;
  }
  console.log(`完美 ${perfect} 勝 / 困難 ${hard} 勝 / 和 ${draw}`);
  assert.ok(perfect > hard * 1.5, `perfect=${perfect} hard=${hard}`);
});
