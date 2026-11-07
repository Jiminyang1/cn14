// 校准：org。运行：npm run calib -- org [N]
// 单位类型（org.ts）：22–60 岁在岗的年份里各类单位占多少；第一份工作（应届）的年包、35 岁的年包，按单位 × 城市级别的中位数。
// 对照：一线大厂应届开发 35–55 万；普通公司（民企）本科应届七八万到十来万；外企应届 18–30 万；央企 12–18 万；体制内 6–12 万
// @ts-nocheck —— 统计用的一次性脚本，不做类型检查
import * as E from './lib';
import { birth, runHeadlessYear, JOBS, ORGS, wageRate } from './lib';
const N = +process.argv[3] || 1500;
const T1 = new Set(['北京', '上海', '深圳', '广州']);
const tierOf = L => T1.has(L.city) ? '一线' : L.kind === 'big' || L.kind === 'capital' ? '新一线省会' : '其他';
const years = {}, first = {}, at35 = {}, special = { btDev1: [], btDev35: [], privBen1: {}, gradPick: {} };
let wy = 0;
const add = (m, k, v) => (m[k] ||= []).push(v);
for (let i = 0; i < N; i++) {
  birth(3000 + i * 11, { headless: true }); const L = E.S; let g = 0, got = false;
  while (L.phase === 'life' && g++ < 130) {
    const n0 = L.jobs.length;
    runHeadlessYear();
    const working = L.job && JOBS[L.job]?.m > 0;
    if (working && L.age >= 22 && L.age <= 60) { years[L.org || 'self'] = (years[L.org || 'self'] || 0) + 1; wy++; }
    if (!got && working && L.jobs.length > n0 && L.edu >= 5 && L.age <= 30) {
      got = true; const w = wageRate(), t = tierOf(L.loc);
      add(first, `${L.org}|${t}`, w);
      if (L.org === 'bigtech' && L.job === 'tech' && T1.has(L.loc.city)) special.btDev1.push(w);
      if (L.org === 'private' && L.edu === 6) add(special.privBen1, `${JOBS[L.job].n}|${t}`, w);
      add(special.gradPick, `${L.flags.tier || '-'}`, L.org);
    }
    if (L.age === 35 && working) { add(at35, `${L.org}|${tierOf(L.loc)}`, wageRate()); if (L.org === 'bigtech' && L.job === 'tech') special.btDev35.push(wageRate()); }
  }
}
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
const w = x => x == null ? '-' : (x / 1e4).toFixed(1) + '万';
console.log(`${N} 局，22–60 岁在岗 ${wy} 人年`);
console.log('单位占比（人年）：' + Object.entries(years).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${ORGS[k]?.n || k} ${(v / wy * 100).toFixed(1)}%`).join('，'));
const show = (title, m) => {
  console.log(title);
  for (const k of Object.keys(m).sort()) { const a = m[k]; if (a.length < 5) continue; const [o, t] = k.split('|'); console.log(`  ${ORGS[o]?.n || o} · ${t}  n=${a.length}  p25 ${w(q(a, 0.25))}  中位 ${w(q(a, 0.5))}  p75 ${w(q(a, 0.75))}`); }
};
show('第一份工作（大专以上，30 岁前）的年包：', first);
show('35 岁的年包：', at35);
const sb = special.btDev1; console.log(`一线大厂程序员 应届 n=${sb.length} p10 ${w(q(sb, 0.1))} 中位 ${w(q(sb, 0.5))} p90 ${w(q(sb, 0.9))}；35 岁 n=${special.btDev35.length} 中位 ${w(q(special.btDev35, 0.5))}`);
console.log('民企本科应届（行当|城市）：'); for (const [k, a] of Object.entries(special.privBen1).sort()) if (a.length >= 8) console.log(`  ${k} n=${a.length} 中位 ${w(q(a, 0.5))}`);
console.log('第一份工作的单位，按学校层次：'); for (const [t, a] of Object.entries(special.gradPick)) { const c = {}; a.forEach(o => c[o] = (c[o] || 0) + 1); console.log(`  ${t} n=${a.length}：` + Object.entries(c).sort((x, y) => y[1] - x[1]).map(([o, n]) => `${ORGS[o]?.n || o} ${Math.round(n / a.length * 100)}%`).join('，')); }
