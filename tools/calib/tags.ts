// 校准：tags。人生标签、小传里「少见的时刻」各有多少人生遇到（出现率），用来定标签的稀有度 r（story.ts 的 TAGS）和时刻的分量。
// 无界面的人生（抉择自动做掉）。运行：npm run calib -- tags [N]（默认 1500）
// 稀有度按出现率定：< 3% 罕见（3），3%–12% 少见（2），其余常见（1）。和标签上写的 r 对不上的标出来
// @ts-nocheck —— 统计用的一次性脚本，不做类型检查
import * as E from './lib';
import { TAGS, birth, lifeMoments, runHeadlessYear } from './lib';
const N = +process.argv[3] || 1500;
export const rOf = (p: number) => p < 0.03 ? 3 : p < 0.12 ? 2 : 1;

const tagN = {}, momN = {}, momTop = {}, momHow = [0, 0, 0, 0], rich = [], lateWed = [], ages = [];
for (let i = 0; i < N; i++) {
  birth(20000 + i * 7, { headless: true });
  const L = E.S;
  for (let g = 0; L.phase === 'life' && g < 130; g++) runHeadlessYear();
  for (const t of E.lifeTags(L)) tagN[t.k] = (tagN[t.k] || 0) + 1;
  const ms = lifeMoments(L);
  for (const m of ms) momN[m.k] = (momN[m.k] || 0) + 1;
  const top = E.storyMoments(L);
  for (const m of top) momTop[m.k] = (momTop[m.k] || 0) + 1;
  momHow[top.length]++;
  rich.push(L.stats.maxMoney); ages.push(L.death.age);
  if (L.fam.partner?.marriedAt != null) lateWed.push(L.fam.partner.marriedAt);
}
const pct = (x: number) => (x / N * 100).toFixed(1).padStart(5) + '%';
console.log(`${N} 局无界面人生\n\n--- 人生标签（出现率、现在的 r、按出现率该是的 r）---`);
for (const [t] of TAGS.slice().sort((a, b) => (tagN[b[0].k] || 0) - (tagN[a[0].k] || 0))) {
  const n = tagN[t.k] || 0, want = rOf(n / N);
  console.log(`${pct(n)}  r${t.r}${want !== t.r ? ` → r${want}` : '     '}  ${t.n}`);
}
// 时刻的 p 是写在 MOMENTS 里的出现率（挑进小传时按它打折）：和量出来的差一半以上、或者跨过「常见」那条线的标出来，改 p
console.log('\n--- 少见的时刻（出现率 / 写进小传的比例；p 是 MOMENTS 里写的出现率）---');
for (const m of E.MOMENTS) {
  const x = (momN[m.k] || 0) / N, c = E.STORY_MOMENTS.common;
  const off = (x >= c) !== (m.p >= c) && Math.abs(x - c) > 0.02 || x > 0.005 && (x / m.p > 1.5 || m.p / x > 1.5);
  console.log(`${pct(momN[m.k] || 0)} / ${pct(momTop[m.k] || 0)}  w${typeof m.w === "function" ? "*" : m.w}  p${(m.p * 100).toFixed(1).padStart(4)}%${off ? ' ←' : '  '}  ${m.k}`);
}
console.log(`小传里写了几件：${momHow.map((n, i) => `${i} 件 ${pct(n)}`).join('，')}`);
const q = (a: number[], p: number) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
console.log(`\n存款最多时：中位 ${E.wan(q(rich, 0.5))}，p80 ${E.wan(q(rich, 0.8))}，p90 ${E.wan(q(rich, 0.9))}，p95 ${E.wan(q(rich, 0.95))}，p97 ${E.wan(q(rich, 0.97))}，p99 ${E.wan(q(rich, 0.99))}`);
console.log(`离世：90 岁以后 ${pct(ages.filter(x => x >= 90).length)}，95 岁以后 ${pct(ages.filter(x => x >= 95).length)}，100 岁以后 ${pct(ages.filter(x => x >= 100).length)}`);
console.log(`现在这一段婚姻是几岁结的（有配偶的 ${lateWed.length} 人）：50 岁以后 ${pct(lateWed.filter(x => x >= 50).length)}，55 岁以后 ${pct(lateWed.filter(x => x >= 55).length)}，60 岁以后 ${pct(lateWed.filter(x => x >= 60).length)}`);
