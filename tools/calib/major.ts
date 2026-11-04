// 校准：major。运行：npm run calib -- major [N]
// 读了大专以上的人学的什么专业（按男女、学校层次分）、职高学的什么、做得最久的是哪一行：看有没有一种专业挤成一大块
// @ts-nocheck —— 统计用的一次性脚本，不做类型检查
import * as E from './lib';
import { birth, mainJob, runHeadlessYear } from './lib';
const N = +process.argv[3] || 2000;
const inc = (o, k) => { o[k] = (o[k] || 0) + 1; };
const maj = {}, majF = {}, majM = {}, byTier = {}, voc = {}, vocF = {}, job = {}, nurse = { F: 0, M: 0 };
let nm = 0, nF = 0, nM = 0, nv = 0, nvF = 0;
for (let i = 0; i < N; i++) {
  birth(1000 + i * 7, { headless: true }); const L = E.S; let g = 0;
  while (L.phase === 'life' && g++ < 130) runHeadlessYear();
  const m = L.flags.major, v = L.flags.vocMj;
  if (m && L.edu >= 5) { nm++; inc(maj, m); if (L.sex === 'F') { nF++; inc(majF, m); } else { nM++; inc(majM, m); } inc(byTier[L.flags.tier || '?'] ||= {}, m); }
  if (v) { nv++; inc(voc, v); if (L.sex === 'F') { nvF++; inc(vocF, v); } }
  const mj = mainJob(L) || '(none)'; inc(job, mj); if (mj === '护士') nurse[L.sex]++;
}
const pct = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + (v / n * 100).toFixed(1) + '%').join(', ');
console.log(`读了大专以上、有专业的 ${nm} 人（女 ${nF}）`);
console.log('专业：' + pct(maj, nm));
console.log('女：' + pct(majF, nF));
console.log('男：' + pct(majM, nM));
for (const t in byTier) { const n = Object.values(byTier[t]).reduce((a, b) => a + b, 0); console.log(`${t}（${n}）：` + pct(byTier[t], n)); }
console.log(`职高 ${nv} 人（女 ${nvF}）：` + pct(voc, nv));
console.log('职高女：' + pct(vocF, nvF));
console.log('做得最久：' + pct(job, N));
console.log(`护士 女 ${nurse.F} 男 ${nurse.M}`);
