// 校准：purse（一生的存款有没有分量）。运行：npm run calib -- purse [N]（默认 400）
// 钱不随年份涨，存款就是今天的钱。看的是玩家读得到的几个数：一生里存款最多时、30 / 45 / 60 / 75 岁的存款（现金加理财基金，不含房子、公积金），
// 按家境、学历、城乡分开看；上千万的是哪些人；到老攒不下钱、欠着钱的有多少。目标（估计）见 docs/finance.md「钱的分量」
// @ts-nocheck —— 统计用的一次性脚本，不做类型检查
import * as E from './lib';
import { birth, mainJob, runHeadlessYear } from './lib';
import { applyInput } from '../../src/game/replay';
const N = +process.argv[3] || 400;
// PASSIVE=1：像界面上不动「行动」、不勾自动抉择的玩家那样过（弹窗按自动抉择的权重选，行动一样不做，理财全存银行）
const PASSIVE = process.env.PASSIVE === '1';
function passiveYear(L) {
  const a = L.age;
  for (let k = 0; L.phase === 'life' && L.age === a && k < 5000; k++) {
    const P = L.pending;
    if (P && P.type === 'dec') applyInput({ a: L.age, t: L.t, type: 'decide', id: P.id, k: E.autoPick(P.d) });
    else if (P) L.pending = null;
    else E.tick(1);
  }
}
const AGES = [30, 45, 60, 75];

const q = (a, p) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const w = x => Number.isFinite(x) ? (Math.abs(x) >= 1e4 ? Math.round(x / 1e4) + '万' : (x / 1e4).toFixed(1) + '万') : '-';
const cash = L => L.money + (L.inv ? L.inv.w + L.inv.f : 0) - (L.debt || 0);
const at = {}, atQ = {}, atE = {}, atU = {}, maxQ = {}, maxE = {}, maxU = {}, maxAll = [], rich = [], t0 = Date.now();
const tierN = [0, 0, 0, 0, 0], hAt = { 40: [], 70: [] }, hT = [[], [], [], [], []], tierQ = {};
let upN = 0, carN = 0, uniN = 0, nurseN = 0, kidWedAll = 0, kidWed = 0;
let errs = 0, poor60 = 0, debt60 = 0, n60 = 0, poor75 = 0, n75 = 0;
const eduK = e => e >= 6 ? '本科及以上' : e === 5 ? '大专' : '高中及以下';
const push = (o, k, v) => (o[k] ||= []).push(v);
for (let i = 0; i < N; i++) {
  try {
    birth(7000 + i * 13, { headless: !PASSIVE });
    const L = E.S; let g = 0, peak = 0;
    if (PASSIVE) L.auto = false;
    while (L.phase === 'life' && g++ < 130) {
      if (PASSIVE) passiveYear(L); else runHeadlessYear();
      if (L.phase !== 'life') break;
      const c = cash(L); if (c > peak) peak = c;
      if (AGES.includes(L.age)) {
        push(at, L.age, c);
        push(atQ, L.age + '-' + L.q, c); push(atU, L.age + '-' + (L.rural ? 'r' : 'u'), c);
        if (L.age === 60) { n60++; if (c < 5e4) poor60++; if ((L.debt || 0) > 1e3) debt60++; }
        if (L.age === 75) { n75++; if (c < 5e4) poor75++; }
      }
      if (L.age === 60) push(atE, eduK(L.edu), c);
      if (L.indep && L.age >= 25 && L.age < 60 && L.tier != null) { tierN[L.tier]++; (tierQ[L.q] ||= [0, 0, 0, 0, 0])[L.tier]++; if (L.age === 40) hT[L.tier].push(L.st.h); }
      if (hAt[L.age]) hAt[L.age].push(L.st.h);
    }
    const m = Math.max(L.stats.maxMoney, peak);
    if (L.log.some(e => e.t.includes('平米的，'))) upN++;
    if (L.log.some(e => e.t.startsWith('买了一辆车'))) carN++;
    if (L.fam.kids.some(k => k.uni != null)) uniN++;
    if (L.fam.mom.nurse || L.fam.dad.nurse) nurseN++;
    for (const e of L.log) if (e.t.startsWith('儿子的婚房') || e.t.startsWith('女儿的陪嫁')) { kidWed++; if (!e.t.includes('自己想办法') && !e.t.includes('原样带过去')) kidWedAll++; }
    maxAll.push(m); push(maxQ, L.q, m); push(maxE, eduK(L.edu), m); push(maxU, L.rural ? '农村' : '城镇', m);
    if (m >= 1e7) rich.push(`${w(m)} 家境${L.q} ${E.EDU_LV[L.edu]} ${mainJob(L) || '-'} ${L.places.slice(-1)[0] || ''}${L.stats.inherit > 1e6 ? ` 继承${w(L.stats.inherit)}` : ''}${L.flags.demol != null ? ' 拆迁' : ''}`);
  } catch (e) { errs++; if (errs < 4) console.log('ERR', e.stack.split('\n').slice(0, 3).join(' | ')); }
}
const n = maxAll.length, pct = x => (x * 100).toFixed(1) + '%';
console.log(`${n} 局，报错 ${errs}，耗时 ${((Date.now() - t0) / 1000).toFixed(0)} 秒。存款 = 现金 + 理财基金 − 欠款（不含房子、公积金）`);
console.log(`一生里存款最多时：p25 ${w(q(maxAll, 0.25))}  p50 ${w(q(maxAll, 0.5))}  p75 ${w(q(maxAll, 0.75))}  p90 ${w(q(maxAll, 0.9))}  p99 ${w(q(maxAll, 0.99))}；≥1000万 ${pct(maxAll.filter(x => x >= 1e7).length / n)}，≥2000万 ${pct(maxAll.filter(x => x >= 2e7).length / n)}`);
for (const a of AGES) { const x = at[a] || []; console.log(`${a}岁（${x.length}）：p10 ${w(q(x, 0.1))}  p25 ${w(q(x, 0.25))}  p50 ${w(q(x, 0.5))}  p75 ${w(q(x, 0.75))}  p90 ${w(q(x, 0.9))}　城镇 ${w(q(atU[a + '-u'] || [], 0.5))} / 农村 ${w(q(atU[a + '-r'] || [], 0.5))}`); }
console.log(`60 岁存款不到 5 万 ${pct(poor60 / Math.max(1, n60))}，欠着钱 ${pct(debt60 / Math.max(1, n60))}；75 岁不到 5 万 ${pct(poor75 / Math.max(1, n75))}`);
console.log('按家境（最多时中位 / 60 岁中位 / 60 岁 p90）：' + [1, 2, 3, 4, 5].map(k => `${k} 档 ${w(q(maxQ[k] || [], 0.5))} / ${w(q(atQ['60-' + k] || [], 0.5))} / ${w(q(atQ['60-' + k] || [], 0.9))}`).join('，'));
console.log('按学历（最多时中位 / 60 岁中位）：' + ['高中及以下', '大专', '本科及以上'].map(k => `${k} ${w(q(maxE[k] || [], 0.5))} / ${w(q(atE[k] || [], 0.5))}`).join('，'));
console.log('按城乡出生（最多时中位）：' + ['城镇', '农村'].map(k => `${k} ${w(q(maxU[k] || [], 0.5))}`).join('，'));
const tn = tierN.reduce((a, b) => a + b, 0);
console.log('25–60 岁的档位：' + E.TIERS.map((t, i) => `${t.n} ${pct(tierN[i] / tn)}`).join('，') + `；幸福中位 40 岁 ${q(hAt[40], 0.5)?.toFixed(0)}，70 岁 ${q(hAt[70], 0.5)?.toFixed(0)}`);
console.log('按家境的档位（拮据 / 普通 / 小康 / 宽裕 / 富足）：' + [1, 2, 3, 4, 5].map(k => { const a = tierQ[k] || [0]; const s = a.reduce((x, y) => x + y, 0); return `${k} 档 ${a.map(x => Math.round(x * 100 / s)).join('/')}`; }).join('，'));
console.log('40 岁幸福中位按档位：' + E.TIERS.map((t, i) => `${t.n} ${q(hT[i], 0.5)?.toFixed(0) ?? '-'}`).join('，'));
console.log(`换过大房子 ${pct(upN / n)}，买过车 ${pct(carN / n)}，供孩子上过大学 ${pct(uniN / n)}，给爸妈请过护工 ${pct(nurseN / n)}；孩子结婚 ${kidWed} 回，其中家里出了婚房或陪嫁 ${kidWedAll} 回`);
if (rich.length) console.log('上千万的：\n  ' + rich.join('\n  '));
