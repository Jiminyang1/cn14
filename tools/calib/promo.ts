// 校准：promo。运行：npm run calib -- promo [N]
// 有单位的几行：一辈子升了几回、头一回和最后一回在几岁、30 岁时的学识（升职看本事和年头，按行当看是不是到岁数就升）
// @ts-nocheck —— 统计用的一次性脚本，不做类型检查
import * as E from './lib';
import { birth, mainWork, runHeadlessYear, JOBS } from './lib';
const N = +process.argv[3] || 2000;
const R = {}, kn = [];
for (let i = 0; i < N; i++) {
  birth(1000 + i * 7, { headless: true }); const L = E.S; let g = 0, k30 = null;
  const ages = [];
  while (L.phase === 'life' && g++ < 130) { const n0 = L.evN?.promo || 0; runHeadlessYear(); if ((L.evN?.promo || 0) > n0) ages.push(L.age); if (L.age === 30) k30 = L.st.kn; }
  if (k30 != null) kn.push(k30);
  const j = mainWork(L).job; if (!j) continue;
  const r = R[j] ||= { n: 0, cnt: [], first: [], last: [] };
  r.n++; r.cnt.push(ages.length); if (ages.length) { r.first.push(ages[0]); r.last.push(ages[ages.length - 1]); }
}
const q = (a, p) => { if (!a.length) return '-'; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
const mean = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : '-';
console.log('30 岁学识 p10/p50/p90：', q(kn, 0.1), q(kn, 0.5), q(kn, 0.9));
for (const [j, r] of Object.entries(R).sort((a, b) => b[1].n - a[1].n)) {
  if (r.n < 20) continue;
  const c = r.cnt, hist = [0, 1, 2, 3, 4, 5, 6].map(k => c.filter(x => x === k).length);
  console.log(`${JOBS[j].n}（${r.n}）升职次数均值 ${mean(c)} 分布 ${hist.join('/')}　头一回 p10/p50/p90 ${q(r.first, 0.1)}/${q(r.first, 0.5)}/${q(r.first, 0.9)}　最后一回 p50 ${q(r.last, 0.5)}`);
}
