// 高考的两张单子（content/decisions.ts 的抉择 gaokao），照真的填志愿：先挑学校，再挑这所学校的专业。
// · 第一张「去哪读」：这个分数能填的 4–6 所学校（schoolsFor：冲、稳、保、公办便宜的、离家近、外省、省城），985、211 写校名，
//   别的写「一所省属重点大学 · 南昌」；几率是进这所学校的把握。另有「复读一年」「不读了，去工作」。
// · 第二张「读什么」：这所学校够得着的专业（最多七个，热门的在前），几率是录到这个专业的把握；最后是「专业服从调剂」，
//   还有「自己一个个填」（ui/Modal.tsx 的志愿表）、「回去重选」。好学校的冷门专业，还是差一档学校的热门专业，在这两张单子上取舍。
// 专业定了以后多半就定了做哪一行（career.ts 的 MAJOR_JOBS：学临床的多半当医生、学师范的多半当老师）。
// 选了以后照平行志愿投档（education.ts 的 gkResolve），把握不等于录取：每一行都是一张志愿表，后面垫着更稳的几所。
// 两张单子上的选项不写备注：冲、稳、保不写字，几率本身就说明了（ui/Odds.tsx 的五个圆点加「约X%」）。后果留到这一生里慢慢揭开（结局的「另一个你」）。
//
// 一次抉择、一条输入：k =「第一张的 k|第二张」。第二张是第几行（「u:1|0」），或者自己填的那张表（「u:1|apply:{…}」）。
// 只有第一张的（「u:1」：自动的人生、开着自动抉择、「另一个你」换了学校重走）由 gkApps 按权重挑专业。
// 岔路口记在第一张的那一项上（lifecycle.ts 的 resolveDec 用 DEC.gaokao.base），那一行写结果：「学了临床医学，去了武汉」。

import { BIG, PBY } from '../data';
import { MAJOR_LIST, NEAR, gkLines, gkOdds, groupP, majorOrder, majorP, majorsOf, wishW } from '../education';
import { autoPick } from '../lifecycle';
import { S } from '../state';
import type { Choice, PZ } from '../types';

type Major = { n: string; heat: number; need?: string; lv?: 'ben' | 'zhuan' };
type App = { i: number; major: string };
/** 单子上的一行：第一张是一所学校（校名 · 城市），第二张是一个专业；校名、几率、填进去的志愿（第一所就是它，后面是垫底的）、自动的人生挑它的权重、报的专业（服从调剂的没有） */
export interface GkSchool { label: string; name: string; p: number; apps: App[]; w: number; tilt?: Partial<PZ>; major?: string }

/** 「第一张|第二张」拆开 */
export const gkBase = (k: string) => { const i = k.indexOf('|'); return i < 0 ? k : k.slice(0, i); };
const tailOf = (k: string) => { const i = k.indexOf('|'); return i < 0 ? null : k.slice(i + 1); };

// ===== 学校的层次 =====
// 职业技术大学（公办的职业本科）和民办本科算一档：一个学费便宜、学的是手艺，一个学费贵
const TIER_RANK: Record<string, number> = { '985': 6, '211': 5, ben1: 4, ben2: 3, minban: 2, zhiben: 2, zhuan: 1 };
// 公办高职比民办高职好一点（学费低、线高）
const rk = (u: any) => (TIER_RANK[u.tier] ?? 0) + (u.tier === 'zhuan' && !u.fee ? 0.5 : 0);
const good = (u: any) => rk(u) * 1000 + u.line;
const byGood = (a: { u: any }, b: { u: any }) => good(b.u) - good(a.u);
const named = (u: any) => u.tier === '985' || u.tier === '211';

// 性格的倾向（自动的人生）：认真的学临床、会计，敢闯的学计算机、金融，随和的学师范、护理
const TILT: Record<string, Partial<PZ>> = {
  计算机: { r: 0.2 }, 临床医学: { c: 0.3 }, 金融: { r: 0.3, e: 0.2 }, 法学: { e: 0.2, c: 0.2 }, 会计: { c: 0.2, r: -0.2 },
  汉语言文学: { n: 0.2 }, 英语: { e: 0.2 }, 师范教育: { a: 0.3, r: -0.2 }, 护理: { a: 0.3 }, 哲学: { n: 0.3 }, 历史: { n: 0.2 },
};

// ===== 够得着哪些学校 =====
type Row = { u: any; m: Major; p: number; g: number }; // p 录到这个专业的把握，g 投进这所学校（专业组）的把握
const majorOf = (n: string) => MAJOR_LIST.find(x => x.n === n) as Major;
// 名字一看就不招这个专业的学校（财经大学的机械工程、师范大学的土木工程），单子上不列（志愿表、调剂照旧按 majorsOf）
const ONLY_BIZ = new Set(['金融', '会计', '法学', '英语', '计算机', '汉语言文学', '哲学', '历史', '数学', '电子商务', '市场营销', '物流管理']);
const NOT_EDU = new Set(['机械工程', '土木工程', '地质', '临床医学', '护理', '电子信息', '汽车维修']);
const offers = (u: any, m: Major) => majorsOf(u).some(x => x.n === m.n)
  && !(/财经|经济|政法/.test(u.name) && !ONLY_BIZ.has(m.n)) && !(/师范/.test(u.name) && NOT_EDU.has(m.n));
const rowsFor = (score: number, pool: any[], m: Major): Row[] =>
  pool.filter(u => offers(u, m)).map(u => ({ u, m, p: majorP(score, u, m), g: groupP(score, u, m) })).sort(byGood);
const CALLING = new Set(['护理', '师范教育', '临床医学', '学前教育']);
/** 先看学校的：这所学校报哪个专业。够得着的（六成以上）里挑心里排得最前的（education.ts 的 majorOrder）；都够不着的，把握差不多大的几个冷门里挑（服从调剂） */
function anyMajor(score: number, u: any, order: string[]): Major {
  const ms = (majorsOf(u) as Major[]).filter(m => offers(u, m)), p = (m: Major) => majorP(score, u, m);
  let ok = ms.filter(m => p(m) >= 0.6);
  if (!ok.length) { const top = Math.max(...ms.map(p)); ok = ms.filter(m => p(m) >= top - 0.1); }
  // 当护士、当老师、当医生是认准了才报的：不挑专业的人不先报它们（调剂过去的照样有）
  const at = (m: Major) => { const i = order.indexOf(m.n); return (i < 0 ? 99 : i) + (CALLING.has(m.n) ? 50 : 0); };
  return ok.reduce((a, m) => at(m) < at(a) ? m : a);
}
// ===== 去哪读 =====
// 离家多远：老家那座城市、本省的省城、本省别的城市、邻省、更远的地方
const placeOf = (u: any, hp: string) => u.city === S.home.city ? 0 : u.prov !== hp ? (NEAR[hp]?.includes(u.prov) ? 3 : 4) : u.city === PBY[hp].cities[0] ? 1 : 2;
/** 第二张：每一项都是一种真的取舍，至少三所（够得着的学校实在太少的除外），最多四所。按这个先后列：
 *  · 冲：比稳的高一截（高一档：专科冲民办本科、民办本科冲公办本科；够不着高一档的，同一档里线高出一截的也算：小城的公办高职冲省城最好的那所），
 *    把握一成半到七成；先找本省、邻省的（985、211 不论远近），再挑高一档的、把握大的（原来同一层次里专挑外省的，嘉兴的孩子冲贵阳的一所高职）；
 *  · 稳：七成把握以上（先看学校的六成）里最好的一所；保：稳的还没有九成把握、或者在外省的，列一所本省九成把握以上的；
 *  · 便宜：稳的是民办的（学费两三万），另列一所够得着的公办的（多半低一档：民办本科对公办高职，读本科还是省钱）；
 *  · 离家近：老家那座城市的；外省：列的都在本省的，再列一所外省同一档的（先邻省）；省城：列的都在小城的，再列一所省城、大城市的；
 *  · 还不到三所的，再列几所够得着的、和已经列的不一样的（远近不同、学费不同、层次不同），实在没有，同一种学校换一座城市。
 *  比列过的一所又差、又贵、又没把握多少、还在差不多的地方的不列（临沂的公办高职稳稳的，就不再列临沂的民办高职；省城的省属重点稳稳的，就不再列外省的普通本科）。
 *  单子上从最没把握的排到最稳的，冲、稳、保不写字，看几率就知道。
 *  每一项是一张志愿表：头一所是它，后面垫着更稳的几所；还有落空可能的，再垫一两所最稳的（先挑本省的，专业服从调剂），免得一下子滑档 */
function schoolsFor(score: number, hp: string, pool: any[], cands: any[], m: Major | null, order: string[], max = 4): GkSchool[] {
  const rows: Row[] = m ? rowsFor(score, pool, m) : pool.map(u => { const x = anyMajor(score, u, order); return { u, m: x, p: majorP(score, u, x), g: groupP(score, u, x) }; }).sort(byGood);
  const key = (r: Row) => m ? r.p : r.g; // 认准专业的看录到这个专业，先看学校的看进不进得去
  const L = gkLines(hp), used = new Set<string>();
  const take = (f: (r: Row) => boolean, pref?: (r: Row) => boolean) => {
    const xs = rows.filter(r => !used.has(r.u.name) && f(r));
    // 同一层次里先挑 pref 的（保的挑本省的）
    const x = pref ? xs.find(r => pref(r) && rk(r.u) >= rk(xs[0].u)) || xs[0] : xs[0];
    if (x) used.add(x.u.name);
    return x || null;
  };
  // 认准专业的，「稳」要七成把握录到这个专业（六成的话，进了学校也常被调剂走）
  const sure = m ? 0.7 : 0.6;
  // 稳：够得着的里最好的一所（本省的学校线低，九成把握的常常比六成的还好，所以不按把握分档）
  const steady = take(r => key(r) >= sure);
  const sk = steady ? rk(steady.u) : 0;
  // 冲：高一截。先找高一档的；没有的（分数在专科里，够不着本科），同一档里线高出一截的也算（小城的公办高职冲省城最好的那所）；
  // 985、211 之间，线更高的就算。同一档里要高出多少：专科线到本科线（本科是本科线到特控线）的 8%
  const bigC = (u: any) => !!BIG[u.city] || PBY[u.prov]?.cities[0] === u.city;
  const bump = (u: any) => named(u) ? 5 : (rk(u) < 2 ? L.benke - L.zhuanke : L.special - L.benke) * 0.08;
  // 同一档的只在本省、邻省里找（同一档的冲到远处，换的只是地方）
  const far = (r: Row) => named(r.u) ? 0 : Math.max(0, placeOf(r.u, hp) - 2); // 0 本省，1 邻省，2 更远
  const above = (r: Row) => !steady || rk(r.u) > sk || (rk(r.u) === sk && r.u.line >= steady.u.line + bump(r.u) && far(r) <= 1);
  // 先挑本省、邻省的，再挑高一档的（同一档的往后放），再挑本省的，层次低的（只高一档）、把握大的在前
  const rc = rows.filter(r => !used.has(r.u.name) && key(r) >= 0.15 && key(r) < sure && above(r))
    .sort((a, b) => +(far(a) > 1) - +(far(b) > 1) || +(rk(a.u) === sk) - +(rk(b.u) === sk) || far(a) - far(b) || rk(a.u) - rk(b.u) || key(b) - key(a));
  const rush = rc[0] || null;
  if (rush) used.add(rush.u.name);
  // 保：稳的那所还没有九成把握，或者在外省的：本省九成把握以上的，层次最多低一档（再低就不是「保」，是另一种日子了，见离家近）
  const safe = !steady || key(steady) < 0.9 || steady.u.prov !== hp
    ? take(r => key(r) >= 0.9 && r.u.prov === hp && rk(r.u) >= sk - 1) || (!steady || key(steady) < 0.9 ? take(r => key(r) >= 0.9, r => r.u.prov === hp) : null) : null;
  const out: (GkSchool & { good: number })[] = [], got: Row[] = [];
  // 比列过的一所又差、又贵、又没把握多少（九成以上就算稳了）、还在一样的地方（本省小城的比不过省城、老家的，外省远处的比不过邻省的）：不列；
  // 比列过的一所低一档、又没它稳、又不比它便宜的，只有在老家那座城市的才列（为了留在家门口）
  const placeOK = (py: number, px: number) => py === px || (px === 2 && py <= 1) || (px === 4 && py === 3);
  const worse = (x: Row) => got.some(y => (y.u.fee || 0) <= (x.u.fee || 0) && (key(y) >= key(x) - 0.03 || key(y) >= 0.9)
    && (rk(y.u) >= rk(x.u) && placeOK(placeOf(y.u, hp), placeOf(x.u, hp)) || rk(y.u) > rk(x.u) && placeOf(x.u, hp) !== 0));
  // force：凑够三所时，同一种学校换一座城市也列
  const add = (list: (Row | null)[], w: number, tilt?: Partial<PZ>, force = false) => {
    const x = list[0];
    if (!x || out.length >= max || (!force && worse(x))) return; // 没有这一档的学校（够不着冲的、本市没有学校），或者不值得列
    const rs = list.filter(Boolean) as Row[];
    let o = gkOdds(rs.map(r => ({ c: r.u, major: r.m.n })), score, true);
    // 平行志愿能填好几所：还有落空的可能，就再垫一两所最稳的（只有一所的那一项，九成把握也会一下子滑档）
    for (let n = 0; n < 2 && o.slip > 0.005; n++) { const b = back(rs); if (!b) break; rs.push(b); o = gkOdds(rs.map(r => ({ c: r.u, major: r.m.n })), score, true); }
    if (o.slip + o.rej > 0.8) return; // 十有八九落空的不列
    const u = x.u, f = o.r[0];
    used.add(u.name); got.push(x);
    // 比稳的那所低一层的（保底的是高职、离家近的是普通本科），为了离家近、图稳当、省钱才这么填：每低一层少一半多的人
    const low = steady ? Math.max(0, sk - rk(u)) : 0;
    // 认准专业的，自动挑的时候看这张表最后读到这个专业的把握（被调剂走的多，挑它的人就少）
    const keep = m ? o.r.reduce((a, y) => a + y.ok, 0) : 1;
    // 单子上只写校名和城市（普通院校的名字里已经有城市）。几率：认准专业的是这所学校录到这个专业的把握（进了学校、被调剂走的不算），
    // 先看学校的是进这所学校的把握——冲、稳、保不写字，看几率就知道
    // 没有校名的（「河南郑州的一所省属重点大学」）也写成「一所省属重点大学 · 郑州」，和有校名的一个格式
    out.push({ label: schoolLine(u), name: u.name, p: m ? f.ok : f.p, apps: rs.map(r => ({ i: idx(cands, r.u), major: r.m.n })), w: w * 0.4 ** low * keep * keep, tilt, good: good(u) });
  };
  // 垫底：九成把握以上的里最好的一所，先挑本省的（没有的话是把握最大的那所），报它最稳的专业
  const best = (u: any) => (majorsOf(u) as Major[]).reduce((a, x) => groupP(score, u, x) > groupP(score, u, a) ? x : a);
  const back = (have: Row[]) => {
    let b: Row | null = null;
    const home = (x: Row) => +(x.u.prov === hp);
    const better = (x: Row) => !b || (x.g >= 0.9 && b.g >= 0.9 ? (home(x) - home(b) || good(x.u) - good(b.u)) > 0 : x.g > b.g);
    for (const u of pool) {
      if (have.some(r => r.u.name === u.name)) continue;
      const x = best(u), r = { u, m: x, p: majorP(score, u, x), g: groupP(score, u, x) };
      if (better(r)) b = r;
    }
    return b && b.g >= 0.3 ? b : null;
  };
  // 自动的人生挑哪一所：多半挑稳的；敢闯的冲，不爱折腾的、和家里亲的留在近处；家里穷的多挑公办的（一年学费差两万多）。先看学校的冲得多一些
  // 冲的那所高出一截的（稳的是专科、冲的是本科；冲的是 985、211，稳的不是这一层）：冲的人多一倍
  const leap = !!rush && !!steady && rk(rush.u) - sk >= 1 && (steady.u.tier === 'zhuan' && rush.u.tier !== 'zhuan' || named(rush.u));
  const poor = S.q <= 2 ? 2 : S.q >= 4 ? 0.5 : 1;
  const here = (r: Row | null) => !!r && r.u.prov === hp;
  add([rush, steady, safe], (m ? 1.6 : 2) * (leap ? 2 : 1), { r: 0.4 });
  add([steady, safe], (m ? 2.5 : 2) * (steady?.u.fee ? 1 / Math.sqrt(poor) : 1));
  // 保先列上（后面几项和它比：同一座城市有了公办的保底，就不再列那里的民办高职）
  add([safe], m ? 1.2 : 1, { r: -0.3 });
  const ok = (r: Row) => !worse(r);
  // 便宜：稳的是民办的，另列一所够得着的公办的
  if (steady?.u.fee) add([take(r => ok(r) && !r.u.fee && key(r) >= sure, r => r.u.prov === hp), safe], (m ? 1.2 : 1) * poor, { r: -0.2 });
  // 离家近：老家那座城市的学校，层次最多比稳的低一档
  if (!got.some(r => r.u.city === S.home.city)) add([take(r => ok(r) && r.u.city === S.home.city && key(r) >= 0.5 && rk(r.u) >= sk - 1), safe], m ? 0.7 : 0.6, { a: 0.3, r: -0.3 });
  // 外省：列的都在本省的，再列一所外省的同一档的，先邻省（离开家，去另一个地方读书）
  if (got.every(here)) add([take(r => ok(r) && r.u.prov !== hp && key(r) >= sure && rk(r.u) >= sk, r => placeOf(r.u, hp) === 3), safe || steady], m ? 0.6 : 0.5, { r: 0.3, e: 0.2 });
  // 省城：列的都在小城的，再列一所省城、大城市的（多半是民办的：去大城市，学费贵）
  if (!got.some(r => bigC(r.u))) add([take(r => ok(r) && bigC(r.u) && key(r) >= sure && rk(r.u) >= sk - 0.5, r => r.u.prov === hp), safe || steady], m ? 0.5 : 0.4, { e: 0.2 });
  // 还不到三所的：够得着的里和已经列的不一样的（远近、学费、层次），本省、邻省的先挑；实在没有，同一种学校换一座城市；
  // 再没有（分数刚过专科线），把握三成以上的也列
  const nearFirst = (f: (r: Row) => boolean) => take(r => f(r) && far(r) === 0) || take(r => f(r) && far(r) === 1) || take(f);
  for (let n = 0; out.length < 3 && n < 8; n++) {
    const fresh = (r: Row) => !got.some(y => placeOf(y.u, hp) === placeOf(r.u, hp) && (y.u.fee || 0) === (r.u.fee || 0) && rk(y.u) === rk(r.u));
    const lowOK = (r: Row) => rk(r.u) >= sk - 1.5, city = (r: Row) => lowOK(r) && !got.some(y => y.u.city === r.u.city);
    const x = nearFirst(r => ok(r) && key(r) >= 0.5 && lowOK(r) && fresh(r)) || nearFirst(r => ok(r) && key(r) >= 0.5 && lowOK(r))
      || nearFirst(r => key(r) >= 0.5 && city(r)) || nearFirst(r => key(r) >= 0.3 && city(r));
    if (!x) break;
    add([x, safe || steady], (m ? 2.5 : 2) * 0.4, undefined, true);
  }
  // 最上面是最没把握的（冲的），最下面是最稳的；把握差不多的，好学校在前
  const bucket = (p: number) => Math.round(p * 20);
  return out.sort((a, b) => bucket(a.p) - bucket(b.p) || b.good - a.good).map(({ good: _g, ...o }) => o);
}
/** 志愿表里的这所学校是候选表（cands）里的第几个；候选表里没有的补在后面（「自己一个个填」只列冲、稳、保三组） */
function idx(cands: any[], u: any) {
  let i = cands.findIndex(c => c.name === u.name);
  if (i < 0) { cands.push({ name: u.name, city: u.city, prov: u.prov, tier: u.tier, attr: u.attr, line: u.line, ml: u.ml, w: u.w, p: u.p, nt: u.nt, fee: u.fee || 0, group: '' }); i = cands.length - 1; }
  return i;
}

// ===== 两张单子 =====
/** top、topRk：够得着（六成把握）的最好一所是哪一档（复读完再考，时间线上和这一回比） */
export interface GkSheet { choices: Choice[]; opts: Record<string, GkSchool[]>; head: Record<string, string>; top: string; topRk: number; slots: GkSlot[] }
/** 志愿表的一行（冲、稳、保底）：下拉框里能挑的学校（候选表 cands 的下标）和默认填的那一所、那个专业（没有能填的是 null） */
export interface GkSlot { g: '冲' | '稳' | '保'; us: number[]; d: App | null }
/** 这所学校能报的专业和录到它的把握（界面上志愿表的专业下拉框；不耗随机数）：名字一看就不招的不列，考得不错的不列只有高职才开的，热门的在前 */
export function gkMajors(u: any, score: number, hp: string): { n: string; p: number }[] {
  const L = gkLines(hp), hi = score >= (L.benke + L.special) / 2;
  return (majorsOf(u) as Major[]).filter(m => offers(u, m) && !(hi && m.lv === 'zhuan')).sort((a, b) => a.heat - b.heat).map(m => ({ n: m.n, p: majorP(score, u, m) }));
}
export const GK_FORM = 'zy';
/** 志愿表上换了一所学校，专业默认填什么：够得着五成的里最热门的，都够不着就挑把握最大的；keep：原来填的专业这所学校也有、就留着 */
export function gkFit(u: any, score: number, hp: string, keep?: string): string {
  const xs = gkMajors(u, score, hp);
  return (xs.find(m => m.n === keep) || xs.find(m => m.p >= 0.5) || xs.reduce((a, m) => m.p > a.p ? m : a, xs[0]))?.n || '';
}
/** 第一张上给自动的人生的那几所（「另一个你」的说法）：985、211 写校名和城市，别的写「一所省属重点大学 · 郑州」 */
const schoolLine = (u: any) => named(u) ? `${u.name} · ${u.city}` : `${u.name.slice(u.name.lastIndexOf('的') + 1)} · ${u.city}`;
// 志愿表上的说法：985、211 写真名和层次（「南昌大学 · 211」）；别的只分一本、二本、专科（民办本科、职业本科算二本），
// 后面写在哪座城市（「一本 · 南昌」「专科 · 北京」）。具体是哪一所，录上了看通知书
const LV: Record<string, string> = { ben1: '一本', ben2: '二本', minban: '二本', zhiben: '二本', zhuan: '专科' };
export const gkSchoolLabel = (u: any) => named(u) ? `${u.name} · ${u.tier}` : `${LV[u.tier] || '专科'} · ${u.city}`;
// 第二张最多列几个专业（不算「专业服从调剂」）：热门的先占四个，其余挑把握大的
const MAJORS = 7;
/** 第一张：4–6 所学校（schoolsFor：冲、稳、保、便宜的、离家近、外省、省城），几率是进这所学校的把握（专业服从调剂）；
 *  第二张：这所学校够得着的专业，几率是录到这个专业的把握，最后是「专业服从调剂」。复读、不读了由 decisions.ts 接在第一张后面。
 *  每一行都是一张志愿表：头一所是这所学校、这个专业，后面垫着第一张算好的那几所（schoolsFor 的垫底）。
 *  plansW：第一张合起来的自动抉择权重（和原来的「填报志愿」一样多），按 schoolsFor 的权重分给每所学校 */
export function gkSheet(score: number, rank: number, hp: string, pool: any[], cands: any[], plansW: number): GkSheet {
  const opts: Record<string, GkSchool[]> = {}, head: Record<string, string> = {};
  // 考得不错的（本科线和特控线中间往上）不列只有高职才开的专业（汽修）：够得着本科的人不会为它去读专科
  const L = gkLines(hp), hi = score >= (L.benke + L.special) / 2;
  const order = majorOrder(), allRows = pool.map(u => ({ u, p: groupP(score, u, anyMajor(score, u, order)) })).sort(byGood);
  const topU = allRows.find(r => r.p >= 0.6)?.u || { tier: 'zhuan', fee: 1 }, topRk = rk(topU);
  // 为了一个专业要掉几层学校（这个专业稳稳够得着的最好一所比总的最好一所差几档）：每掉一层少一半多的人；够得上本科、为它去读专科的更少
  const fit = (rows: Row[]) => { const st = rows.find(r => r.p >= 0.6)?.u || { tier: 'zhuan', fee: 1 }; return 0.4 ** Math.max(0, topRk - rk(st)) * (topRk >= 2 && st.tier === 'zhuan' ? 0.35 : 1); };
  const sc = schoolsFor(score, hp, pool, cands, null, order, 6);
  // 再补几所热门专业（计算机、电子信息、临床、金融）稳得住的学校：冲稳保是按进校的把握挑的，想读热门专业的人
  // 稳稳录上的那所（多半低一档）常常不在里面。补上的那所写的还是进这所学校的把握，最多六所
  // 认准了才报的（护理、师范、学前、临床）也算：想当护士、当老师的人，也是专门去找能稳稳录上的学校。按这个人想读的多少排（wishW 里有性别、出身）
  const hot = (MAJOR_LIST as Major[]).filter(m => (m.heat < 0.8 || CALLING.has(m.n)) && !(hi && m.lv === 'zhuan')).sort((a, b) => wishW(b.n) - wishW(a.n));
  for (const m of hot) {
    if (sc.length >= 6) break;
    const tmp = cands.slice(), st = schoolsFor(score, hp, pool, tmp, m, order).filter(x => x.p >= 0.7).sort((a, b) => b.w - a.w)[0];
    if (!st || sc.some(x => x.name === st.name)) continue;
    const u = tmp[st.apps[0].i], am = anyMajor(score, u, order), back = st.apps.slice(1).map(a => ({ i: idx(cands, tmp[a.i]), major: a.major }));
    const apps = [{ i: idx(cands, u), major: am.n }, ...back], f = gkOdds(apps.map(a => ({ c: cands[a.i], major: a.major })), score, true).r[0];
    sc.push({ ...st, p: f.p, apps, tilt: undefined });
  }
  sc.sort((a, b) => Math.round(a.p * 20) - Math.round(b.p * 20));
  // 考得越好，不挑专业（服从调剂、只要进这所学校）的越多
  const anyW = rank < 0.05 ? 0.5 : 0.35;
  const choices: Choice[] = [], lists: { k: string; o: GkSchool; u: any; rows: { m: Major; p: number; apps: App[] }[] }[] = [];
  sc.forEach((o, i) => {
    const k = 'u:' + i, u = cands[o.apps[0].i], back = o.apps.slice(1);
    const all = (majorsOf(u) as Major[]).filter(m => offers(u, m) && !(hi && m.lv === 'zhuan'));
    const row = (m: Major) => {
      const apps = [{ i: o.apps[0].i, major: m.n }, ...back];
      return { m, apps, p: gkOdds(apps.map(a => ({ c: cands[a.i], major: a.major })), score, true).r[0].ok };
    };
    let rows = all.map(row).filter(r => r.p >= 0.05);
    if (!rows.length) rows = all.map(row).sort((a, b) => b.p - a.p).slice(0, 3);
    // 太多的：热门的四个（够不着也列：读起来是「要冲一冲」），其余挑把握大的
    if (rows.length > MAJORS) {
      const byHeat = rows.slice().sort((a, b) => a.m.heat - b.m.heat), keep = byHeat.slice(0, 4);
      keep.push(...byHeat.slice(4).sort((a, b) => b.p - a.p).slice(0, MAJORS - 4));
      rows = keep;
    }
    rows.sort((a, b) => a.m.heat - b.m.heat || a.p - b.p);
    lists.push({ k, o, u, rows });
    // 专业服从调剂：报够得着的专业里心里排得最前的那个（anyMajor），没录上就调剂，进了学校就行。第一张上这所学校的几率就是它。
    // 不同的专业组分数线不一样，别的组里的冷门专业可能比它还好进（单子上照实写）
    head[k] = `${u.name}。`; // 没有校名的是「江西南昌的另一所省属重点大学」
    choices.push({ k, label: o.label, p: o.p, tilt: o.tilt });
  });
  // 自动的人生和原来先定专业一样：先按想读的人多少分到每个专业（为了这个专业掉一层学校的少一些：fit），
  // 再在列着它的几所学校里按那所学校的权重 × 录得上的把握（三次方：没把握的少有人填，填了多半被调剂走）分。服从调剂的按学校的权重分
  const mW = new Map<string, number>(), z = new Map<string, number>();
  for (const { o, rows } of lists) for (const r of rows) {
    // 1.6 次方：原来是先按想读的人多少抽五六个专业、再按它挑，想读的人多的翻着倍地占得多；现在够得着的都在单子上，补回这一层
    // 热门专业（计算机、电子信息、临床、金融）掉一档学校也要读的人多（×2）；冷门的够得着最好的学校，也不是人人都去读
    if (!mW.has(r.m.n)) mW.set(r.m.n, (wishW(r.m.n) * fit(rowsFor(score, pool, r.m)) * (r.m.heat < 0.8 ? 2 : 1)) ** 1.6);
    z.set(r.m.n, (z.get(r.m.n) || 0) + o.w * r.p ** 3);
  }
  const ow = sc.reduce((a, o) => a + o.w, 0) || 1, raw: number[] = [];
  let mt = 0;
  for (const m of mW.values()) mt += m;
  const anyT = mt * anyW / (1 - anyW);
  for (const { k, o, u, rows } of lists) {
    const w = rows.map(r => mW.get(r.m.n)! * o.w * r.p ** 3 / (z.get(r.m.n) || 1)), aw = anyT * o.w / ow;
    opts[k] = rows.map((r, j) => ({ label: r.m.n, name: u.name, major: r.m.n, p: r.p, apps: r.apps, w: w[j], tilt: TILT[r.m.n] }));
    opts[k].push({ label: '专业服从调剂', name: u.name, p: o.p, apps: o.apps, w: aw, tilt: { a: 0.2 } });
    raw.push(w.reduce((a, b) => a + b, 0) + aw);
  }
  const rt = raw.reduce((a, b) => a + b, 0) || 1;
  choices.forEach((c, i) => { c.w = plansW * raw[i] / rt; });
  // 志愿表：冲、稳、保底三行，下拉框里是这个分数能填的学校（gkPool 里进得去的把握有半成以上的），按把握从低到高排：
  // 985、211 一所一项（写真名，最多四所，把握大的先）；别的同一个层次、同一座城市（「一本 · 南昌」）只留一所：三成把握以上的先，再挑公办的、线高的。
  // 这样的最多八项：本省的、大城市的（一样要紧）、有三成把握的、层次高的先留。
  // 默认：冲的是一成不到到六成把握里层次最高的，稳的是六成以上里层次最高的，保底的是九成把握以上里层次最高的（再挑本省的）；
  // 专业默认是够得着五成的里最热门的（gkFit）。第一张上的几所学校（u:0…）界面上不列，留给自动的人生和「另一个你」
  const better = (a: any, b: any) => (+(a.p >= 0.3) - +(b.p >= 0.3)) || (+!a.fee - +!b.fee) || (a.line - b.line);
  const reach = pool.filter(u => u.p >= 0.05), rep = new Map<string, any>();
  for (const u of reach.filter(u => !named(u))) { const key = gkSchoolLabel(u), x = rep.get(key); if (!x || better(u, x) > 0) rep.set(key, u); }
  const keep = (u: any) => (u.prov === hp ? 3 : 0) + (BIG[u.city] ? 3 : 0) + (u.p >= 0.3 ? 1 : 0) + rk(u) * 0.3;
  const plain = [...rep.values()].sort((a, b) => keep(b) - keep(a) || b.line - a.line).slice(0, 8);
  const us = [...reach.filter(named).sort((a, b) => b.p - a.p).slice(0, 4), ...plain].sort((x, y) => x.p - y.p || y.line - x.line).map(u => idx(cands, u));
  const used = new Set<number>(), take = (f: (c: any) => boolean, by: (a: any, b: any) => number) => {
    const i = us.filter(i => !used.has(i) && f(cands[i])).sort((a, b) => by(cands[a], cands[b]))[0];
    if (i == null) return null; used.add(i); return { i, major: gkFit(cands[i], score, hp) };
  };
  const rushD = take(c => c.p >= 0.08 && c.p < 0.6, (a, b) => rk(b) - rk(a) || b.p - a.p);
  let steadyD = take(c => c.p >= 0.6, (a, b) => rk(b) - rk(a) || b.line - a.line);
  let safeD = take(() => true, (a, b) => (+(b.p >= 0.9) - +(a.p >= 0.9)) || rk(b) - rk(a) || b.p - a.p || +(b.prov === hp) - +(a.prov === hp));
  // 能填的只有两三所的：保底的比稳的还没把握，两行对调（稳的在上、更稳的在下）
  if (steadyD && safeD && cands[safeD.i].p < cands[steadyD.i].p) [steadyD, safeD] = [safeD, steadyD];
  const slots: GkSlot[] = [{ g: '冲', us, d: rushD }, { g: '稳', us, d: steadyD }, { g: '保', us, d: safeD }];
  if (slots.some(x => x.d)) choices.unshift({ k: GK_FORM, label: '冲稳保各填一所', w: 0 });
  return { choices, opts, head, top: allRows.length ? tierWord(topU) : '', topRk: allRows.length ? topRk : 0, slots };
}

/** 选的这一项填的是哪张志愿表：第二张选了第几所的照那一所；自己填的照那张表；只定了第一张的，按稳妥的填法挑一所（多半是稳的，见 schoolsFor 的权重） */
export function gkApps(k: string, ctx: any): { apps: { c: any; major: string }[]; adjust: boolean; want: string | null } {
  const b = gkBase(k), t = tailOf(k), opts: GkSchool[] = ctx.opts?.[b] || [];
  let sel: { apps: App[]; adjust: boolean }, want: string | null = null;
  if (t && t.startsWith('apply:')) { sel = JSON.parse(t.slice(6)); want = sel.apps[0]?.major ?? null; }
  else if (b === GK_FORM) { sel = { apps: (ctx.slots || []).map((x: GkSlot) => x.d).filter(Boolean), adjust: true }; want = sel.apps[0]?.major ?? null; }
  else {
    let i = t != null ? +t : -1;
    if (!(i >= 0 && i < opts.length)) {
      i = opts.length > 1 ? +autoPick({ title: '', body: '', choices: opts.map((o, j) => ({ k: String(j), label: o.label, w: o.w, tilt: o.tilt })) }) : 0;
      ctx.autoI = i; // 读一生（tools/life.ts）时标出挑的是哪一所
    }
    sel = { apps: opts[i]?.apps || [], adjust: true }; want = opts[i]?.major ?? null;
  }
  return { apps: sel.apps.map(a => ({ c: ctx.cands[a.i], major: a.major })), adjust: sel.adjust, want };
}

/** 时间线上「高考 —— …」那一行：选的是什么 */
export function gkLabel(k: string, d: any) {
  const b = gkBase(k), t = tailOf(k), c = d.choices.find((x: Choice) => x.k === b);
  const head = c ? c.label : k;
  if (t == null) return head;
  if (t.startsWith('apply:')) return `填了${JSON.parse(t.slice(6)).apps.map((a: App) => `${d.ctx.cands[a.i].name}（${a.major}）`).join('、')}`;
  const o: GkSchool | undefined = d.ctx.opts?.[b]?.[+t];
  return o ? `${head}，${o.label}` : head;
}

/** 结局页岔路口那一行：学了什么、去了哪（「学了临床医学，去了武汉」）；调剂、退档、滑档的说清楚（第一志愿没够上的，写在下面那一条原话里：gkMiss） */
export function gkPick(want: string | null, r: { ok: boolean; c?: any; major?: string; adjusted?: boolean; rejected?: any }) {
  if (!r.ok) return `${want ? `报了${want}，` : ''}${r.rejected ? '被退档了' : '滑档了'}`;
  const go = r.c.city === S.home.city ? `留在${r.c.city}读` : `去了${r.c.city}`;
  if (r.adjusted && want && want !== r.major) return `报了${want}，调剂到了${r.major}，${go}`;
  return `学了${r.major}，${go}`;
}
/** 说起一所学校：有校名的说校名，没有的说「贵阳那所公办高职」 */
const gkCall = (u: any) => named(u) ? u.name : `${u.city}那所${u.name.slice(u.name.lastIndexOf('所') + 1)}`;
/** 志愿落空、按后面垫着的学校走了：录取那一行前面写一句（「第一志愿贵阳那所公办高职没够上，」） */
export const gkMiss = (first: any, r: { ok: boolean; c?: any }) => r.ok && first && first.name !== r.c.name ? `第一志愿${gkCall(first)}没够上，` : '';

// ===== 复读完再考 =====
// 够得着的最好一所是哪一档（说给人听的）
function tierWord(u: any) {
  if (named(u)) return u.tier === '985' ? '985' : '211';
  return ({ ben1: '省属重点', ben2: '公办本科', minban: '民办本科', zhiben: '职业本科' } as Record<string, string>)[u.tier] || (u.fee ? '民办高职' : '公办高职');
}
/** 复读这一年值不值：多考了几分，够得着的学校换没换一档。分数没变、考砸了的照直说；
 *  benke：本省本科线（两年都在专科里的，说「还是没过本科线」）；work：考完不读了（只说分数，不说值不值） */
export function gkAgain(last: { score: number; top: string; rk?: number }, score: number, top: string, topRk: number, benke: number, work = false) {
  const d = score - last.score;
  if (d <= -8) return `复读这一年反而考砸了，比去年少了${-d}分。`;
  if (d < 10) return `复读了一年，分数和去年差不多（去年${last.score}分）。`;
  if (work) return `复读一年，比去年多考了${d}分。`;
  if (top && last.top && topRk > (last.rk ?? 0)) return `复读这一年没白熬，比去年多考了${d}分：去年只够得上${last.top}，今年够得上${top}了。`;
  if (score < benke) return `复读一年，比去年多考了${d}分，还是没过本科线。`;
  return `复读一年，比去年多考了${d}分，能上的学校还是和去年一个档次。`;
}
