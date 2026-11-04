// 高考的两张单子（content/decisions.ts 的抉择 gaokao）：先定想学什么，再定去哪读。
// 专业差不多定了以后做哪一行（career.ts 的 MAJOR_JOBS：学临床的多半当医生、学师范的多半当老师），这是一生最重的岔路口之一，所以先问专业：
// · 第一张「想学什么」：分数够得着的专业里按出身、性别（只是权重，不是限制）列 5–6 个，每个写以后多半做什么、苦不苦、好不好找工作、
//   这个分数读它能上哪一层的学校；热门的够不着好学校，冷门的能换一所好学校，两头至少各有一个。另有「不知道，先看学校」「复读一年」「不读了」。
// · 第二张「去哪读」：这个专业能去的 3–4 所学校，冲、稳、保（本省的）、离家近，写城市、层次、离家多远、录到这个专业的把握、被调剂的可能、
//   不行多半去哪。先看学校的，按学校列，写够得着哪些专业。最后是「自己一个个填」（ui/Modal.tsx 的志愿表）。
// 选了以后照平行志愿投档（education.ts 的 gkResolve），把握不等于录取。
//
// 一次抉择、一条输入：k =「第一张的 k|第二张」。第二张是第几所学校（「mj:临床医学|1」），或者自己填的那张表（「mj:临床医学|apply:{…}」）。
// 只有第一张的（「mj:临床医学」：自动的人生、开着自动抉择、「另一个你」换了专业重走）由 gkApps 按稳妥的填法挑学校。
// 岔路口记在第一张的那一项上（lifecycle.ts 的 resolveDec 用 DEC.gaokao.base），那一行写结果：「学了临床医学，去了武汉」。

import { MAJOR_JOBS } from '../career';
import { PBY, PROVS } from '../data';
import { GK, MAJOR_LIST, MAJOR_W, NO_TIAOJI, gkLines, gkOdds, groupP, majorP, majorsOf } from '../education';
import { fcos } from '../fmath';
import { autoPick } from '../lifecycle';
import { clamp, gauss, wpick } from '../rng';
import { S } from '../state';
import type { Choice, PZ, Uni } from '../types';

type Major = { n: string; heat: number; need?: string };
type App = { i: number; major: string };
/** 第二张上的一所学校：填进去的志愿（第一所就是它，后面是垫底的）、自动的人生挑它的权重 */
export interface GkSchool { label: string; sub: string; apps: App[]; w: number; tilt?: Partial<PZ> }

export const GK_ANY = 'any';
/** 「第一张|第二张」拆开 */
export const gkBase = (k: string) => { const i = k.indexOf('|'); return i < 0 ? k : k.slice(0, i); };
const tailOf = (k: string) => { const i = k.indexOf('|'); return i < 0 ? null : k.slice(i + 1); };
/** 想学的专业（先看学校的是 null） */
export const gkWant = (k: string) => k.startsWith('mj:') ? gkBase(k).slice(3) : null;

// ===== 学校的层次、离家多远 =====
const TIER_RANK: Record<string, number> = { '985': 6, '211': 5, ben1: 4, ben2: 3, minban: 2, zhuan: 1 };
// 公办高职比民办高职好一点（学费低、线高）
const rk = (u: any) => (TIER_RANK[u.tier] ?? 0) + (u.tier === 'zhuan' && !u.fee ? 0.5 : 0);
const good = (u: any) => rk(u) * 1000 + u.line;
const byGood = (a: { u: any }, b: { u: any }) => good(b.u) - good(a.u);
const TIER_T: Record<string, string> = { '985': '985', '211': '211', ben1: '省属重点', ben2: '普通本科', minban: '民办本科' };
const tierT = (u: any) => u.tier === 'zhuan' ? (u.fee ? '民办高职' : '公办高职') : TIER_T[u.tier];
const named = (u: any) => u.tier === '985' || u.tier === '211';
/** 「不行多半去哪」：名校写校名，普通院校写城市和层次（「郑州的省属重点」） */
const short = (u: any) => named(u) ? u.name : `${u.city}的${tierT(u)}`;

// 省会和几座有名校的城市的经纬度（约值）：只用来说「离家约多少公里」
const LL: Record<string, [number, number]> = {
  GD: [23.13, 113.26], HA: [34.75, 113.62], SD: [36.65, 117.12], ZJ: [30.27, 120.15], JS: [32.06, 118.8], SC: [30.66, 104.07], AH: [31.82, 117.23],
  HE: [38.04, 114.51], HN: [28.23, 112.94], GZ: [26.65, 106.63], GX: [22.82, 108.37], YN: [25.04, 102.71], HB: [30.59, 114.31], JX: [28.68, 115.86],
  FJ: [26.07, 119.3], SN: [34.34, 108.94], XJ: [43.83, 87.62], SX: [37.87, 112.55], GS: [36.06, 103.83], LN: [41.8, 123.43], CQ: [29.56, 106.55],
  NM: [40.84, 111.75], BJ: [39.9, 116.41], SH: [31.23, 121.47], HI: [20.04, 110.2], HL: [45.8, 126.53], JL: [43.82, 125.32], TJ: [39.13, 117.2],
  NX: [38.49, 106.23], QH: [36.62, 101.78], XZ: [29.65, 91.13],
};
const CITY_LL: Record<string, [number, number]> = { 大连: [38.91, 121.61], 青岛: [36.07, 120.38], 厦门: [24.48, 118.09], 苏州: [31.3, 120.62], 咸阳: [34.33, 108.71], 深圳: [22.54, 114.06] };
const RAD = Math.PI / 180;
function kmTo(u: any) {
  const a = CITY_LL[S.home.city] || LL[S.home.p], b = CITY_LL[u.city] || LL[u.prov];
  if (!a || !b) return 0;
  const x = (b[1] - a[1]) * RAD * fcos((a[0] + b[0]) / 2 * RAD), y = (b[0] - a[0]) * RAD;
  return Math.max(100, Math.round(6371 * Math.sqrt(x * x + y * y) / 100) * 100);
}
function whereOf(u: any) {
  if (u.city === S.home.city) return `就在${u.city}，周末能回家`;
  if (u.prov === S.home.p) return `本省，${u.city}`;
  const pn = PBY[u.prov].n, km = kmTo(u);
  return `${u.city.startsWith(pn) ? '' : pn}${u.city}${km ? `，离家约${km}公里` : ''}`;
}
/** 把握：很稳 / 约几成 */
const cheng = (p: number) => p >= 0.95 ? '很稳' : `约${'一二三四五六七八九'[clamp(Math.round(p * 10), 1, 9) - 1]}成`;

// ===== 想学什么：以后多半做什么、苦不苦、好不好找工作 =====
// 以后做什么从 MAJOR_JOBS 推（那边改了权重，这里跟着变）。base：各学历本来就有的去处（career.ts 的 EDU_JOBS 本科、大专那一行的权重和）
const JOB_DO: Record<string, string> = {
  doctor: '当医生', nurse: '当护士', teacher: '当老师', tech: '在大城市写代码', engineer: '当工程师', clerk: '坐办公室', sales: '跑业务',
  skilled: '当技术工人', shop: '开店', civil: '当公务员', factory: '进厂',
};
const JOB_DO_M: Record<string, Record<string, string>> = {
  会计: { clerk: '做会计' }, 金融: { clerk: '在银行上班', sales: '卖理财、卖保险' }, 法学: { clerk: '做法务' }, 土木工程: { engineer: '在工地当工程师' },
  机械工程: { engineer: '进厂当工程师' }, 化学: { engineer: '进厂当工程师' }, 地质: { engineer: '跑野外当工程师' }, 电子商务: { sales: '做电商' },
};
const JOB_DO_ZHUAN: Record<string, Record<string, string>> = { 临床医学: { doctor: '去乡镇卫生院当医生' }, 师范教育: { teacher: '当幼儿园、小学老师' } };
const topJob = (m: string) => Object.entries(MAJOR_JOBS[m] || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
function future(m: string, zhuan: boolean) {
  const xs = Object.entries(MAJOR_JOBS[m] || {}).sort((a, b) => b[1] - a[1]);
  if (!xs.length) return '以后做什么的都有';
  const tot = xs.reduce((t, x) => t + x[1], 0) + (zhuan ? 6.5 : 4.5);
  const say = (j: string) => {
    const s = (zhuan && JOB_DO_ZHUAN[m]?.[j]) || JOB_DO_M[m]?.[j] || JOB_DO[j] || '';
    // 县城、农村、一般城市出来的，当老师多半是回去当（户口、编制都在老家）
    return j === 'teacher' && (S.home.kind === 'rural' || S.home.kind === 'city') && !zhuan ? '回老家' + s : s;
  };
  const [a, b] = xs;
  if (a[1] / tot >= 0.42) return `以后多半${say(a[0])}`;
  if (b && (a[1] + b[1]) / tot >= 0.4) return `以后${say(a[0])}或者${say(b[0])}`;
  return `以后做什么的都有，${say(a[0])}的多一些`;
}
// 苦不苦、好不好找工作（估计，写给人看的大概印象）
const LIFE: Record<string, string> = {
  计算机: '加班多，三十五岁是道坎', 电子信息: '好找工作，加班也多', 临床医学: '读五年，毕业还要规培三年', 金融: '看学校，家里有门路的好找',
  法学: '要过法考，对口的工作难找', 会计: '学的人多，要考证', 机械工程: '好找工作，多在厂里', 土木工程: '常年在工地，这几年不好找',
  汉语言文学: '考公考编的多', 英语: '工作好不好找看城市', 师范教育: '考上编制就稳了', 护理: '三班倒，好找工作',
  农学: '冷门，分数要求低', 哲学: '冷门，对口的工作少', 地质: '冷门，常年在野外', 化学: '冷门，读研的多', 生物: '冷门，不读研难找工作', 历史: '冷门，考编的多',
};
const LIFE_ZHUAN: Record<string, string> = { 临床医学: '读三年，考了助理医师才能看病' };
// 专科里没有的专业（哲学、地质这些只在本科里招）
const NOT_ZHUAN = new Set(['哲学', '地质', '历史', '化学', '生物']);

// 想读哪个专业：MAJOR_W 是报这个专业的人多少；再按性别、家境、城乡乘一个倍数（估计：护理九成是女生，机械八成以上是男生；
// 家里条件好的学金融、法学的多，条件差的学师范、护理、临床的多，图个稳当）。两个性别的倍数平均是 1，人群里各专业的比例大致不变
const SEX_F: Record<string, number> = {
  护理: 0.8, 师范教育: 0.75, 英语: 0.8, 汉语言文学: 0.75, 会计: 0.7, 金融: 0.55, 法学: 0.6, 临床医学: 0.55, 历史: 0.6, 生物: 0.6,
  机械工程: 0.15, 土木工程: 0.2, 电子信息: 0.3, 计算机: 0.35, 地质: 0.3, 农学: 0.45, 哲学: 0.45, 化学: 0.45,
};
const RICH: Record<string, number> = { 金融: 1.6, 法学: 1.3, 计算机: 1.1, 师范教育: 0.75, 护理: 0.7, 农学: 0.6 };
const POOR: Record<string, number> = { 师范教育: 1.4, 护理: 1.15, 临床医学: 1.15, 金融: 0.6, 法学: 0.8 };
const RURAL: Record<string, number> = { 农学: 1.5, 师范教育: 1.2, 金融: 0.8 };
function likeW(m: string) {
  const f = SEX_F[m] ?? 0.5;
  let w = (MAJOR_W[m] ?? 1) * 2 * (S.sex === 'F' ? f : 1 - f);
  if (S.q >= 4) w *= RICH[m] ?? 1; else if (S.q <= 2) w *= POOR[m] ?? 1;
  if (S.home.kind === 'rural') w *= RURAL[m] ?? 1;
  return w;
}
// 性格的倾向（自动的人生）：认真的学临床、会计，敢闯的学计算机、金融，随和的学师范、护理
const TILT: Record<string, Partial<PZ>> = {
  计算机: { r: 0.2 }, 临床医学: { c: 0.3 }, 金融: { r: 0.3, e: 0.2 }, 法学: { e: 0.2, c: 0.2 }, 会计: { c: 0.2, r: -0.2 },
  汉语言文学: { n: 0.2 }, 英语: { e: 0.2 }, 师范教育: { a: 0.3, r: -0.2 }, 护理: { a: 0.3 }, 哲学: { n: 0.3 }, 历史: { n: 0.2 },
};

// ===== 够得着哪些学校 =====
type Row = { u: any; m: Major; p: number; g: number }; // p 录到这个专业的把握，g 投进这所学校（专业组）的把握
const majorOf = (n: string) => MAJOR_LIST.find(x => x.n === n) as Major;
// 名字一看就不招这个专业的学校（财经大学的机械工程、师范大学的土木工程），单子上不列（志愿表、调剂照旧按 majorsOf）
const ONLY_BIZ = new Set(['金融', '会计', '法学', '英语', '计算机', '汉语言文学', '哲学', '历史']);
const NOT_EDU = new Set(['机械工程', '土木工程', '地质', '临床医学', '护理', '电子信息']);
const offers = (u: any, m: Major) => majorsOf(u).some(x => x.n === m.n)
  && !(/财经|经济|政法/.test(u.name) && !ONLY_BIZ.has(m.n)) && !(/师范/.test(u.name) && NOT_EDU.has(m.n));
const rowsFor = (score: number, pool: any[], m: Major): Row[] =>
  pool.filter(u => offers(u, m)).map(u => ({ u, m, p: majorP(score, u, m), g: groupP(score, u, m) })).sort(byGood);
const CALLING = new Set(['护理', '师范教育', '临床医学']);
/** 心里想读的先后：按想读的人多少（likeW）抽一个排序。先看学校的照这个先后报专业（原来一律挑权重最大的：女生多半报护理） */
function wishOrder(): string[] {
  const left = (MAJOR_LIST as Major[]).map(m => [m.n, likeW(m.n)] as [string, number]), out: string[] = [];
  while (left.length) { const n = wpick(left); out.push(n); left.splice(left.findIndex(x => x[0] === n), 1); }
  return out;
}
/** 先看学校的：这所学校报哪个专业。够得着的（六成以上）里挑心里排得最前的；都够不着的，把握差不多大的几个冷门里挑（服从调剂） */
function anyMajor(score: number, u: any, order: string[]): Major {
  const ms = (majorsOf(u) as Major[]).filter(m => offers(u, m)), p = (m: Major) => majorP(score, u, m);
  let ok = ms.filter(m => p(m) >= 0.6);
  if (!ok.length) { const top = Math.max(...ms.map(p)); ok = ms.filter(m => p(m) >= top - 0.1); }
  // 当护士、当老师、当医生是认准了才报的：不挑专业的人不先报它们（调剂过去的照样有）
  const at = (m: Major) => { const i = order.indexOf(m.n); return (i < 0 ? 99 : i) + (CALLING.has(m.n) ? 50 : 0); };
  return ok.reduce((a, m) => at(m) < at(a) ? m : a);
}
/** 这个分数稳上哪一层（录到的把握六成以上）、冲一冲哪一层（两成到六成，比稳的那层高） */
function reach(rows: Row[], key: (r: Row) => number) {
  const st = rows.find(r => key(r) >= 0.6), ru = rows.find(r => key(r) >= 0.2 && key(r) < 0.6 && (!st || rk(r.u) > rk(st.u)));
  if (!st && !ru) return '';
  return st ? `这个分数多半上${tierT(st.u)}${ru ? `，冲一冲${tierT(ru.u)}` : ''}` : `这个分数要冲一冲${tierT(ru.u)}`;
}

// ===== 去哪读 =====
/** 第二张：冲（外省好一点的，把握两成到六成）、稳（六成到九成；没有的话是够得着的最好的一所）、保（九成以上，本省的）、离家近（老家那座城市的）。
 *  每一项是一张志愿表：头一所是它，后面垫着更稳的几所；还是九成把握都没有的，再垫一所最稳的（专业服从调剂），免得一下子滑档 */
function schoolsFor(score: number, hp: string, pool: any[], cands: any[], m: Major | null, order: string[]): GkSchool[] {
  const rows: Row[] = m ? rowsFor(score, pool, m) : pool.map(u => { const x = anyMajor(score, u, order); return { u, m: x, p: majorP(score, u, x), g: groupP(score, u, x) }; }).sort(byGood);
  const key = (r: Row) => m ? r.p : r.g; // 认准专业的看录到这个专业，先看学校的看进不进得去
  const used = new Set<string>();
  const take = (f: (r: Row) => boolean, pref?: (r: Row) => boolean) => {
    const xs = rows.filter(r => !used.has(r.u.name) && f(r));
    // 同一层次里先挑 pref 的（冲的挑外省的，保的挑本省的）
    const x = pref ? xs.find(r => pref(r) && rk(r.u) >= rk(xs[0].u)) || xs[0] : xs[0];
    if (x) used.add(x.u.name);
    return x || null;
  };
  // 稳：六成把握以上里最好的一所（本省的学校线低，九成把握的常常比六成的还好，所以不按把握分档）；
  // 冲：比稳的那所好、把握两成到六成的，同一层次里挑外省的；
  // 保：稳的那所还没有九成把握，或者在外省的：本省九成把握以上的，层次最多低一档（再低就不是「保」，是另一种日子了，见离家近）
  // 认准专业的，「稳」要七成把握录到这个专业（六成的话，进了学校也常被调剂走）
  const sure = m ? 0.7 : 0.6;
  const steady = take(r => key(r) >= sure);
  const rush = take(r => key(r) >= 0.15 && key(r) < sure && (!steady || good(r.u) > good(steady.u)), r => r.u.prov !== hp);
  const sk = steady ? rk(steady.u) : 0;
  const safe = !steady || key(steady) < 0.9 || steady.u.prov !== hp
    ? take(r => key(r) >= 0.9 && r.u.prov === hp && rk(r.u) >= sk - 1) || (!steady || key(steady) < 0.9 ? take(r => key(r) >= 0.9, r => r.u.prov === hp) : null) : null;
  // 离家近：老家那座城市的学校，层次最多比稳的低一档
  const near = ![steady, safe].some(r => r?.u.city === S.home.city) ? take(r => r.u.city === S.home.city && key(r) >= 0.5 && rk(r.u) >= sk - 1) : null;
  // 垫底：把握最大的那所，报它最稳的专业
  const best = (u: any) => (majorsOf(u) as Major[]).reduce((a, x) => groupP(score, u, x) > groupP(score, u, a) ? x : a);
  const back = (have: Row[]) => {
    let b: Row | null = null;
    for (const u of pool) {
      if (have.some(r => r.u.name === u.name)) continue;
      const x = best(u), g = groupP(score, u, x);
      if (!b || g > b.g) b = { u, m: x, p: majorP(score, u, x), g };
    }
    return b && b.g >= 0.3 ? b : null;
  };
  const out: GkSchool[] = [];
  const add = (tag: string, list: (Row | null)[], w: number, tilt?: Partial<PZ>) => {
    if (!list[0]) return; // 没有这一档的学校（够不着冲的、本市没有学校）
    const rs = list.filter(Boolean) as Row[];
    let o = gkOdds(rs.map(r => ({ c: r.u, major: r.m.n })), score, true);
    if (o.slip > 0.1) { const b = back(rs); if (b) { rs.push(b); o = gkOdds(rs.map(r => ({ c: r.u, major: r.m.n })), score, true); } }
    if (o.slip + o.rej > 0.8) return; // 十有八九落空的不列
    const u = rs[0].u, f = o.r[0];
    const alt = o.r.slice(1).reduce((a, x) => !a || x.p > a.p ? x : a, null as (typeof f) | null);
    let odd: string;
    if (m) odd = `录到${m.n}${cheng(f.ok)}${f.adj >= 0.08 ? `，${cheng(f.adj)}调剂到别的专业` : ''}`;
    else {
      // 先看学校的：进得去的话能读哪几个专业（热门的在前）；都够不着的，多半调剂到冷门
      const ms = (majorsOf(u) as Major[]).filter(x => offers(u, x) && majorP(score, u, x) >= 0.6).sort((a, b) => a.heat - b.heat).slice(0, 3).map(x => x.n);
      odd = `进得去${cheng(f.p)}，${ms.length ? `够得着${ms.join('、')}` : `多半读${rs[0].m.n}这类冷门`}`;
    }
    if (f.p < 0.75 && alt && alt.p >= 0.1) odd += `；不行多半去${short(alt.c)}`;
    const miss = o.slip + o.rej;
    if (miss >= 0.1) odd += `；${cheng(miss)}落空`;
    const sub = [tag, named(u) ? u.tier : '', whereOf(u), u.fee ? '学费一年两三万' : '', odd].filter(Boolean).join(' · ');
    // 比稳的那所低一层的（保底的是高职、离家近的是普通本科），为了离家近、图稳当才这么填：每低一层少一半多的人
    const low = steady ? Math.max(0, rk(steady.u) - rk(u)) : 0;
    // 认准专业的，自动挑的时候看这张表最后读到这个专业的把握（被调剂走的多，挑它的人就少）
    const keep = m ? o.r.reduce((a, x) => a + x.ok, 0) : 1;
    out.push({ label: u.name, sub, apps: rs.map(r => ({ i: idx(cands, r.u), major: r.m.n })), w: w * 0.4 ** low * keep * keep, tilt });
  };
  // 自动的人生挑哪一所：多半挑稳的；敢闯的冲，不爱折腾的、和家里亲的留在近处。先看学校的冲得多一些
  // 冲的那所高出一截的（稳的是专科、冲的是本科；冲的是 985、211，稳的不是这一层）：冲的人多一倍
  const leap = !!rush && !!steady && rk(rush.u) - rk(steady.u) >= 1 && (steady.u.tier === 'zhuan' && rush.u.tier !== 'zhuan' || named(rush.u));
  add('冲', [rush, steady, safe], (m ? 1.6 : 2) * (leap ? 2 : 1), { r: 0.4 });
  add('稳', [steady, safe], m ? 2.5 : 2);
  add(safe && safe.u.prov === hp ? '保' : '保底', [safe], m ? 1.2 : 1, { r: -0.3 });
  add('离家近', [near, safe], m ? 0.7 : 0.6, { a: 0.3, r: -0.3 });
  return out;
}
/** 志愿表里的这所学校是候选表（cands）里的第几个；候选表里没有的补在后面（「自己一个个填」只列冲、稳、保三组） */
function idx(cands: any[], u: any) {
  let i = cands.findIndex(c => c.name === u.name);
  if (i < 0) { cands.push({ name: u.name, city: u.city, prov: u.prov, tier: u.tier, attr: u.attr, line: u.line, ml: u.ml, w: u.w, p: u.p, nt: u.nt, fee: u.fee || 0, group: '' }); i = cands.length - 1; }
  return i;
}

// ===== 分数不高的，多几所学校可挑 =====
// genericUnis 里本科线附近、专科的学校只有本省的一所民办本科、两所高职：刚过本科线、只够专科的，第二张上常常只剩一所，没得挑。
// 补上外省的一所民办本科、一所公办高职（在本省招得少，线高一点），老家那座城市没有高职的补一所：远近、学费、本科还是专科，有得取舍。
// 只有考得不高（没过特控线）的才补，线的定法和 genericUnis 一样（GK.pos）
export function gkMore(hp: string, score: number): Uni[] {
  const L = gkLines(hp), P = PBY[hp], G = GK.pos, out: Uni[] = [];
  if (score >= L.special) return out;
  const ben = (x: number) => Math.round(L.benke + (L.special - L.benke) * Math.max(0, x + gauss(0, GK.posSd)));
  const zhuan = (y: number) => Math.round(L.zhuanke + (L.benke - L.zhuanke) * clamp(y + gauss(0, GK.posSd), 0, 1.1));
  const fp = wpick(PROVS.filter(p => p.id !== hp).map(p => [p, p.b])), fc = fp.cities[0], fn = fc.startsWith(fp.n) ? '' : fp.n;
  out.push({ name: `${fn}${fc}的一所民办本科`, city: fc, prov: fp.id, tier: 'minban', line: ben(G.minban + 0.15), attr: '', fee: 1 });
  out.push({ name: `${fn}${fc}的一所公办高职`, city: fc, prov: fp.id, tier: 'zhuan', line: zhuan(G.zhuanPub + 0.05), attr: '' });
  // 老家那座城市（genericUnis 的高职在省城和第二座城市）
  const hc = S.home.city;
  if (P.cities.includes(hc) && hc !== P.cities[0] && hc !== P.cities[1]) out.push({ name: `${hc}的一所公办高职`, city: hc, prov: hp, tier: 'zhuan', line: zhuan(G.zhuanPub - 0.1), attr: '' });
  return out;
}

// ===== 两张单子 =====
export interface GkSheet { choices: Choice[]; opts: Record<string, GkSchool[]>; head: Record<string, string> }
/** 第一张的几个专业和「先看学校」（复读、不读了由 decisions.ts 接在后面），连同每一项的第二张。
 *  plansW：这几项合起来的自动抉择权重（和原来的「填报志愿」一样多），先看学校的占三成多（考得好的占一半），其余是专业 */
export function gkSheet(score: number, rank: number, hp: string, pool: any[], cands: any[], plansW: number): GkSheet {
  const zhuan = score < gkLines(hp).benke, opts: Record<string, GkSchool[]> = {}, head: Record<string, string> = {};
  // 够得着的专业：至少有一所学校录到它的把握有三成；够得着的不到三个（分数刚压线，只有最冷的专业稳），把握最大的几个也列上，读起来是「要冲一冲」
  const mx = (rows: Row[]) => Math.max(0, ...rows.map(r => r.p));
  const cand = (MAJOR_LIST as Major[]).filter(m => !(zhuan && NOT_ZHUAN.has(m.n))).map(m => ({ m, rows: rowsFor(score, pool, m) })).filter(x => mx(x.rows) >= 0.08);
  const all = cand.filter(x => mx(x.rows) >= 0.3);
  if (all.length < 3) all.push(...cand.filter(x => !all.includes(x)).sort((a, b) => mx(b.rows) - mx(a.rows)).slice(0, 3 - all.length));
  // 抽 5–6 个：一个热门的（够不着好学校）、一个冷门的（能换一所好学校），其余按想读的人多少抽；同一个去处（都是当老师）最多两个
  const n = zhuan ? 5 : 6, got: typeof all = [], jobs: Record<string, number> = {};
  const left = all.slice();
  const draw = (f: (m: Major) => boolean) => {
    const c = left.filter(x => f(x.m) && (jobs[topJob(x.m.n)] || 0) < 2);
    if (!c.length) return;
    const x = wpick(c.map(x => [x, likeW(x.m.n)]));
    got.push(x); left.splice(left.indexOf(x), 1); jobs[topJob(x.m.n)] = (jobs[topJob(x.m.n)] || 0) + 1;
  };
  draw(m => m.heat <= 0.75);
  draw(m => m.heat >= 1.3);
  while (got.length < n && left.some(x => (jobs[topJob(x.m.n)] || 0) < 2)) draw(() => true);
  got.sort((a, b) => a.m.heat - b.m.heat);
  // 自动的人生：想读的人多少 × 这个分数读它亏不亏（为了专业掉一层学校的，少一些人这么选）
  const order = wishOrder(), allRows = pool.map(u => ({ u, p: groupP(score, u, anyMajor(score, u, order)) })).sort(byGood);
  const topRk = rk(allRows.find(r => r.p >= 0.6)?.u || { tier: 'zhuan', fee: 1 });
  // 够得上本科、为了这个专业去读专科的，更少一些（学历差了一截）
  const fit = (rows: Row[]) => { const st = rows.find(r => r.p >= 0.6)?.u || { tier: 'zhuan', fee: 1 }; return 0.4 ** Math.max(0, topRk - rk(st)) * (topRk >= 2 && st.tier === 'zhuan' ? 0.35 : 1); };
  const choices: Choice[] = [], mw: number[] = [];
  for (const { m, rows } of got) {
    const k = 'mj:' + m.n, sc = schoolsFor(score, hp, pool, cands, m, order);
    if (!sc.length) continue;
    opts[k] = sc;
    // 这个分数读它多半是专科的（稳的那所是高职），按专科说：临床读三年、去乡镇卫生院
    const zh = (rows.find(r => r.p >= 0.6) || rows[0]).u.tier === 'zhuan', life = (zh && LIFE_ZHUAN[m.n]) || LIFE[m.n] || '', fu = future(m.n, zh);
    head[k] = `${m.n}：${[fu, life].filter(Boolean).join('，')}。`;
    choices.push({ k, label: '学' + m.n, sub: [fu, life, reach(rows, r => r.p)].filter(Boolean).join(' · '), tilt: TILT[m.n] });
    // 热门专业（计算机、电子信息、金融）掉一层学校也要读的人多一些；学医的更是认准了才报（只有医科强的学校和普通本科招，一掉就是一两层）
    mw.push(likeW(m.n) * fit(rows) * (m.n === '临床医学' ? 2.2 : m.heat < 0.8 ? 1.4 : 1));
  }
  const sc = schoolsFor(score, hp, pool, cands, null, order);
  // 考得越好，先看学校（名校优先、专业服从调剂）的越多
  const tot = mw.reduce((a, b) => a + b, 0) || 1, anyW = sc.length ? (rank < 0.05 ? 0.5 : 0.35) : 0;
  choices.forEach((c, i) => { c.w = plansW * (1 - anyW) * mw[i] / tot; });
  if (sc.length) {
    opts[GK_ANY] = sc; head[GK_ANY] = '先看学校：专业服从调剂。';
    choices.push({ k: GK_ANY, label: '不知道，先看学校', sub: [reach(allRows as Row[], r => (r as any).p), '专业服从调剂'].filter(Boolean).join(' · '), w: plansW * (choices.length ? anyW : 1), tilt: { a: 0.2 } });
  }
  return { choices, opts, head };
}

/** 选的这一项填的是哪张志愿表：第二张选了第几所的照那一所；自己填的照那张表；只定了第一张的，按稳妥的填法挑一所（多半是稳的，见 schoolsFor 的权重） */
export function gkApps(k: string, ctx: any): { apps: { c: any; major: string }[]; adjust: boolean } {
  const b = gkBase(k), t = tailOf(k), opts: GkSchool[] = ctx.opts?.[b] || [];
  let sel: { apps: App[]; adjust: boolean };
  if (t && t.startsWith('apply:')) sel = JSON.parse(t.slice(6));
  else {
    let i = t != null ? +t : -1;
    if (!(i >= 0 && i < opts.length)) {
      i = opts.length > 1 ? +autoPick({ title: '', body: '', choices: opts.map((o, j) => ({ k: String(j), label: o.label, w: o.w, tilt: o.tilt })) }) : 0;
      ctx.autoI = i; // 读一生（tools/life.ts）时标出挑的是哪一所
    }
    sel = { apps: opts[i]?.apps || [], adjust: true };
  }
  return { apps: sel.apps.map(a => ({ c: ctx.cands[a.i], major: a.major })), adjust: sel.adjust };
}

/** 时间线上「高考 —— …」那一行：选的是什么 */
export function gkLabel(k: string, d: any) {
  const b = gkBase(k), t = tailOf(k), c = d.choices.find((x: Choice) => x.k === b);
  const head = b === GK_ANY ? '先看学校' : c ? c.label : k;
  if (t == null) return head;
  if (t.startsWith('apply:')) return `${head}，自己填了${JSON.parse(t.slice(6)).apps.map((a: App) => d.ctx.cands[a.i].name).join('、')}`;
  const o = d.ctx.opts?.[b]?.[+t];
  return o ? `${head}，第一志愿${o.label}` : head;
}

/** 结局页岔路口那一行：学了什么、去了哪（「学了临床医学，去了武汉」）；调剂、退档、滑档的说清楚 */
export function gkPick(k: string, r: { ok: boolean; c?: any; major?: string; adjusted?: boolean; rejected?: any }) {
  const want = gkWant(k);
  if (!r.ok) return `${want ? `报了${want}，` : ''}${r.rejected ? '被退档了' : '滑档了'}`;
  const go = r.c.city === S.home.city ? `留在${r.c.city}读` : `去了${r.c.city}`;
  if (r.adjusted && want && want !== r.major) return `报了${want}，调剂到了${r.major}，${go}`;
  return `学了${r.major}，${go}`;
}
