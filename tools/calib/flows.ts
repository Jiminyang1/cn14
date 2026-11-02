// 校准：flows（钱从哪来、到哪去）。运行：npm run calib -- flows [N]（默认 200）
// 按年龄段汇总每月账单的每一行（每人每年平均），再看一辈子继承了多少、理财和基金赚了多少
// @ts-nocheck —— 统计用的一次性脚本，不做类型检查
import * as E from './lib';
import { birth } from './lib';
const N = +process.argv[3] || 200;
const BANDS = [[15, 30], [30, 45], [45, 60], [60, 75], [75, 120]];
const keys = ['income', 'living', 'rent', 'mortgage', 'plans', 'events', 'transfers', 'depositInterest', 'debtRepaid'];
const agg = BANDS.map(() => Object.fromEntries(keys.map(k => [k, 0]).concat([['n', 0]])));
let inh = 0, inv = 0, nL = 0; const gw = [], gf = [], ih = [];
for (let i = 0; i < N; i++) {
  birth(7000 + i * 13, { headless: true });
  const L = E.S; let g = 0;
  while (L.phase === 'life' && g++ < 130 * 12) {
    const a = L.age;
    E.tickTo((L.month + 1) / 12);
    const b = L.statement;
    if (!b || L.indep === false) continue;
    const bi = BANDS.findIndex(([lo, hi]) => a >= lo && a < hi); if (bi < 0) continue;
    const A = agg[bi]; A.n++;
    for (const k of keys) A[k] += b[k] || 0;
  }
  nL++; inh += L.stats.inherit || 0; if (L.inv) { inv += L.inv.cw + L.inv.cf; gw.push(L.inv.cw); gf.push(L.inv.cf); } ih.push(L.stats.inherit || 0);
}
const f = x => (x / 1e4).toFixed(2).padStart(7);
console.log('每人每年平均（万）       ' + keys.map(k => k.slice(0, 8).padStart(9)).join(''));
BANDS.forEach(([lo, hi], i) => { const A = agg[i]; console.log(`${lo}-${hi}`.padEnd(8) + ` 人年${(A.n / 12).toFixed(0).padStart(6)} ` + keys.map(k => f(A[k] / (A.n / 12)).padStart(9)).join('')); });
console.log(`一生平均：继承 ${f(inh / nL)}万，理财基金收益 ${f(inv / nL)}万`);
const qq = (a, p) => { const t = a.slice().sort((x, y) => x - y); return t[Math.floor(t.length * p)] || 0; };
console.log(`买过理财的 ${gw.filter(x => x > 0).length}/${nL}，一生理财收益 p50 ${f(qq(gw.filter(x => x > 0), 0.5))} p90 ${f(qq(gw.filter(x => x > 0), 0.9))}；买过基金的 ${gf.filter(x => x !== 0).length}，基金收益 p50 ${f(qq(gf.filter(x => x !== 0), 0.5))} p90 ${f(qq(gf.filter(x => x !== 0), 0.9))}；继承 p50 ${f(qq(ih, 0.5))} p90 ${f(qq(ih, 0.9))}`);
