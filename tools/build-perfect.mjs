// 產生「完美」級的局面價值表 perfect.js：node tools/build-perfect.mjs [迭代次數]
// 做法：列出所有可到達的局面，從馬最少的殘局開始倒推（每回合至少死一匹馬，所以子局面一定已經算好），
// 每個局面都是一個同時出招的零和矩陣博弈，求出均衡值。
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8');
const E = new Function(html.split('/* ENGINE-START */')[1].split('/* ENGINE-END */')[0] + '\nreturn HorseEngine;')();
const ITERS = +process.argv[2] || 5000;

// 1. 列出所有可到達的局面
const start = E.newGame();
const states = new Map([[E.sideKey(start, 'A') + E.sideKey(start, 'B'), start]]);
let frontier = [start];
while (frontier.length) {
  const next = [];
  for (const s of frontier) {
    if (s.winner) continue;
    for (const p of E.legalPicks(s, 'A')) for (const q of E.legalPicks(s, 'B')) {
      const n = E.resolveRound(s, p, q).state;
      const k = E.sideKey(n, 'A') + E.sideKey(n, 'B');
      if (!states.has(k)) { states.set(k, n); next.push(n); }
    }
  }
  frontier = next;
}

// 2. 由殘局倒推
const alive = s => E.aliveIdx(s, 'A').length + E.aliveIdx(s, 'B').length;
const order = [...states.values()].sort((a, b) => alive(a) - alive(b));
const table = {};
E.setPerfectTable(table);            // 讓 E.perfectValue 讀取正在建立的表
let maxGap = 0, solved = 0;
const t0 = Date.now();
for (const s of order) {
  if (s.winner) continue;
  const ka = E.sideKey(s, 'A'), kb = E.sideKey(s, 'B');
  if (ka === kb) continue;            // 對稱局面，價值必定為 0
  if (ka > kb) continue;             // 由對稱的另一半負責
  const pa = E.legalPicks(s, 'A'), pb = E.legalPicks(s, 'B');
  const M = pa.map(p => pb.map(q => E.perfectValue(E.resolveRound(s, p, q).state)));
  const sol = E.solveZeroSum(M, ITERS);
  // 誤差上界：雙方對對方策略的最佳回應之差
  let best = -Infinity, worst = Infinity;
  for (let i = 0; i < pa.length; i++) best = Math.max(best, M[i].reduce((t, v, j) => t + v * sol.y[j], 0));
  for (let j = 0; j < pb.length; j++) worst = Math.min(worst, M.reduce((t, row, i) => t + row[j] * sol.x[i], 0));
  maxGap = Math.max(maxGap, best - worst);
  table[ka + kb] = Math.round(((best + worst) / 2) * 1000);
  solved++;
}
console.log(`局面 ${states.size}，需儲存 ${solved}，用時 ${((Date.now() - t0) / 1000).toFixed(0)} 秒，最大誤差 ${maxGap.toFixed(4)}`);

writeFileSync(new URL('perfect.js', root),
  '// 由 tools/build-perfect.mjs 產生，請勿手動修改。鍵：甲五匹馬＋乙五匹馬的戰力編碼；值：甲的價值 ×1000（勝 +1000、負 −1000）。\n' +
  'window.HORSE_PERFECT=' + JSON.stringify(table) + ';\n');
