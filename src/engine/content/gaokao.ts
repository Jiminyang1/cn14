// 高考：一张志愿表，冲、稳、保三行（content/decisions.ts 的抉择 gaokao）。每一行自己挑学校、挑专业，右边是录到这个专业的几率。
// · 每一行只有自己那一档的两三所（gkBands），按这个人的分数挑：以「稳」为中心——
//   稳：够得着的（六成把握以上）里最好的两三所，只在最好的那一档里挑；
//   冲：比稳的好一截的学校里离你的分数最近的两三所（尖子生冲 985、211，中等的冲省城的重点、北上广深，只够专科的冲本科线附近的）；
//   保：九成五把握以上、比稳的最多低一档的两三所，本省的先。
//   985、211 写校名，别的写「省属重点大学 · 长沙」「民办高职 · 宝鸡」，只列本省的学校和北上广深的（外省普通城市的不列：换的只是地方）。
// · 专业：每所学校六七个（热门的几个、录得上的几个、最想学的那个），几率是录到这个专业的把握。专业多半定了这辈子做哪一行。
// · 投档：冲、稳、保一行一行投，第一行够得上的录取（education.ts 的 gkResolve）。保那一行就是退路；三行都没够上的滑档。冲那一行可以不填。
// 单子（d.choices）上是几种有代表性的填法（gkPicks：照常填、冲高一点、为了专业降一档、留在家门口、去大城市），开着自动抉择时列成按钮，
// 自动的人生在里面挑；也是结局里「当年没走的路」。都是志愿表上列着的学校和专业，玩家见过。
// k =「冲;稳;保」，每一行是「学校在 ctx.us 里的下标:专业」（不填的是空的），不服从调剂的再加「|x」；复读、不读了是 redo、work。

import { PBY } from '../data';
import { MAJOR_LIST, gkLines, majorP, majorsOf } from '../education';
import { S } from '../state';
import type { Choice, PZ } from '../types';

type Major = (typeof MAJOR_LIST)[number];
const majorOf = (n: string) => MAJOR_LIST.find(x => x.n === n) as Major;

// ===== 学校的层次 =====
// 职业技术大学（公办的职业本科）和民办本科算一档：一个学费便宜、学的是手艺，一个学费贵
const TIER_RANK: Record<string, number> = { '985': 6, '211': 5, ben1: 4, ben2: 3, minban: 2, zhiben: 2, zhuan: 1 };
// 公办高职比民办高职好一点（学费低、线高）
const rk = (u: any) => (TIER_RANK[u.tier] ?? 0) + (u.tier === 'zhuan' && !u.fee ? 0.5 : 0);
const good = (u: any) => rk(u) * 1000 + u.line;
const named = (u: any) => u.tier === '985' || u.tier === '211';

// 名字一看就不招这个专业的学校（财经大学的机械工程、师范大学的土木工程），不列
const ONLY_BIZ = new Set(['金融', '会计', '法学', '英语', '计算机', '汉语言文学', '哲学', '历史', '数学', '电子商务', '市场营销', '物流管理']);
const NOT_EDU = new Set(['机械工程', '土木工程', '地质', '临床医学', '护理', '电子信息', '汽车维修']);
const offers = (u: any, m: Major) => majorsOf(u).some(x => x.n === m.n)
  && !(/财经|经济|政法/.test(u.name) && !ONLY_BIZ.has(m.n)) && !(/师范/.test(u.name) && NOT_EDU.has(m.n));

/** 志愿表上怎么写一所学校：985、211 写校名和层次（「南昌大学 · 211」），别的写哪一种学校和城市（「省属重点大学 · 南昌」「民办高职 · 宝鸡」） */
export const gkSchoolLabel = (u: any) => named(u) ? `${u.name} · ${u.tier}` : `${u.name.slice(u.name.lastIndexOf('所') + 1)} · ${u.city}`;
/** 短的说法：有校名的说校名，没有的说「长沙省属重点」「乌鲁木齐公办高职」 */
const gkShort = (u: any) => named(u) ? u.name : `${u.city}${u.name.slice(u.name.lastIndexOf('所') + 1).replace(/大学$|院校$/, '')}`;
/** 说起一所学校：有校名的说校名，没有的说「长沙那所省属重点大学」 */
const gkCall = (u: any) => named(u) ? u.name : `${u.city}那所${u.name.slice(u.name.lastIndexOf('所') + 1)}`;

// ===== 专业 =====
// 每所学校列几个：热门的三个（够不着也列：读起来是「要冲一冲」）、录得上的里心里排得前的三个、心里最想学的那个
const HOT_N = 3, SURE_N = 3;
/** 这所学校能报的专业和录到它的把握（不耗随机数），热门的在前：名字一看就不招的不列，考得不错的不列只有高职才开的 */
export function gkMajors(u: any, score: number, hi: boolean, order: string[] = [], want?: string | null): { n: string; p: number }[] {
  const all = (majorsOf(u) as Major[]).filter(m => offers(u, m) && !(hi && m.lv === 'zhuan')).map(m => ({ n: m.n, heat: m.heat, p: majorP(score, u, m) }));
  const pick = new Set<string>(all.slice().sort((a, b) => a.heat - b.heat).slice(0, HOT_N).map(m => m.n));
  // 录得上的（把握不比进这所学校差两成以上）里，心里排得前的几个（每个人列的不一样）；没有先后的按把握
  const at = (n: string) => { const i = order.indexOf(n); return i < 0 ? 99 : i; };
  const okM = all.filter(m => !pick.has(m.n) && m.p >= 0.8 * u.p).sort((a, b) => at(a.n) - at(b.n) || b.p - a.p);
  for (const m of (okM.length ? okM : all.filter(m => !pick.has(m.n)).sort((a, b) => b.p - a.p)).slice(0, SURE_N)) pick.add(m.n);
  // 心里排第一的那个、志愿表上为它填的那个（want：稳、保里录得上的、排得最前的）
  for (const n of [order.find(n => all.some(m => m.n === n)), want]) if (n && all.some(m => m.n === n)) pick.add(n);
  return all.filter(m => pick.has(m.n)).sort((a, b) => a.heat - b.heat).map(({ n, p }) => ({ n, p }));
}
/** 这所学校的专业默认填什么（want：志愿表为它填的那个专业，列表上总有它）：原来填的这所也有就留着；不然是心里排得最前、录得上的那个（把握不比进这所学校差两成以上）；都不行就挑把握最大的 */
export function gkFit(u: any, score: number, hi: boolean, order: string[], keep?: string, want?: string | null): string {
  const xs = gkMajors(u, score, hi, order, want);
  if (keep && xs.some(m => m.n === keep)) return keep;
  const at = (n: string) => { const i = order.indexOf(n); return i < 0 ? 99 : i; };
  const ok = xs.filter(m => m.p >= 0.8 * u.p).sort((a, b) => at(a.n) - at(b.n));
  return (ok[0] || xs.reduce((a, m) => m.p > a.p ? m : a, xs[0]))?.n || '';
}

// ===== 冲、稳、保各列哪几所 =====
const BIG4 = new Set(['北京', '上海', '广州', '深圳']);
const slim = (u: any) => ({ name: u.name, city: u.city, prov: u.prov, tier: u.tier, attr: u.attr, line: u.line, ml: u.ml, w: u.w, p: u.p, fee: u.fee || 0 });
const BAND_N = 3;
/** 冲、稳、保三档，每档最多三所（从好到差）。985、211 写校名；同一种学校、同一座城市只留一所。
 *  稳、保只在本省、北上广深和 985、211 里挑；冲不限地方（外省省城的同一种学校线高一截，正好是中等分数的人冲的）。
 *  稳稳够得着公办本科的不列专科，考得不错的（hi）也不列民办的（保底实在没有的除外）。 */
export function gkBands(score: number, hp: string, pool: any[], hi: boolean): { rush: any[]; steady: any[]; safe: any[] } {
  const all = pool.filter(u => u.p >= 0.01);
  const benOK = all.some(u => u.tier !== 'zhuan' && !u.fee && u.p >= 0.9);
  const near = (u: any) => named(u) || u.prov === hp || BIG4.has(u.city);
  const xs = all.filter(u => !(benOK && u.tier === 'zhuan') && !(hi && benOK && u.fee));
  // 同一种学校、同一座城市三档合起来只留一所（先到的那所；长沙的两所省属重点，一所在稳、一所在保，读起来分不清）
  const seen = new Set<string>(), one = (ys: any[], n: number) => {
    const out: any[] = [];
    for (const u of ys) { const k = gkSchoolLabel(u); if (out.length < n && !seen.has(k)) { seen.add(k); out.push(u); } }
    return out;
  };
  // 好坏：层次高的先；同一层次本省的先（外省的线高，不见得更好），再看线
  const best = (a: any, b: any) => rk(b) - rk(a) || +(b.prov === hp) - +(a.prov === hp) || b.line - a.line;
  // 稳：七成把握以上里最好的那一档（最多三所）；都没有七成的，把握最大的那一所
  const ok = xs.filter(u => u.p >= 0.7 && near(u)).sort(best);
  const steady: any[] = ok.length ? one(ok.filter(u => rk(u) === rk(ok[0])), BAND_N) : one(xs.filter(near).sort((a, b) => b.p - a.p), 1);
  const top = steady.length ? Math.max(...steady.map(good)) : -1, low = steady.length ? Math.min(...steady.map(good)) : Infinity;
  const lowRk = steady.length ? Math.min(...steady.map(rk)) : 0;
  // 冲：比稳的好、把握不到七成的里，离你的分数最近的（把握大的先）；一成以上的没有，就是够一够的（百分之一以上）
  const up = xs.filter(u => good(u) > top && !steady.includes(u) && u.p < 0.7);
  let rush = one(up.filter(u => u.p >= 0.1).sort((a, b) => b.p - a.p), BAND_N);
  if (!rush.length) rush = one(up.sort((a, b) => b.p - a.p), 2);
  // 保：九成把握以上、比稳的差、最多低一档的，本省的先、好的先；没有的话放宽到低两档，再没有，专科、民办的也算
  const down = (ys: any[], gap: number) => one(ys.filter(u => u.p >= 0.9 && near(u) && good(u) < low && rk(u) >= lowRk - gap && !steady.includes(u))
    .sort((a, b) => +(b.prov === hp) - +(a.prov === hp) || good(b) - good(a)), BAND_N);
  let safe = down(xs, 1);
  if (!safe.length) safe = down(xs, 2);
  if (!safe.length) safe = down(all, 9);
  // 还是没有（稳的那几所已经是最低的一档）：稳里最稳的那所挪到保
  let st = steady;
  if (!safe.length && st.length >= 2) { const sure = st.reduce((a, u) => u.p > a.p ? u : a); st = st.filter(u => u !== sure); safe = [sure]; }
  return { rush: rush.sort((a, b) => good(b) - good(a)), steady: st, safe };
}

// ===== 志愿表 =====
export type GkRow = { i: number; major: string } | null;
export const GK_ROWS = ['冲', '稳', '保'] as const;
/** 「冲;稳;保」一条输入：每一行「学校下标:专业」，不填的是空的；不服从调剂的加「|x」 */
export const gkKey = (rows: GkRow[], adjust = true) => rows.map(r => r ? `${r.i}:${r.major}` : '').join(';') + (adjust ? '' : '|x');
export const gkParse = (k: string) => {
  const [a, x] = k.split('|');
  return { rows: a.split(';').map(t => { if (!t) return null; const j = t.indexOf(':'); return { i: +t.slice(0, j), major: t.slice(j + 1) }; }) as GkRow[], adjust: x !== 'x' };
};
/** 单子上的哪一项（去掉不服从调剂的「|x」） */
export const gkBase = (k: string) => k.split('|')[0];
/** 填进去的那几行（不填的跳过），按冲、稳、保的先后 */
export const gkApps = (us: any[], rows: GkRow[]) => rows.filter(Boolean).map(r => ({ c: us[r!.i], major: r!.major }));

// ===== 几种有代表性的填法（自动的人生、结局里没走的路） =====
/** 为了最想学的专业（每一行只填报得上它的学校，没有的空着）、照常填（冲离分数最近的、稳最好的、保最好的，专业是心里排得最前、录得上的）、
 *  冲高一点、留在家门口、去大城市：最多四项。自动的人生多半先定专业，其次照常填；敢闯的冲高一点，不爱折腾的、和家里亲的留在近处 */
function gkPicks(score: number, hp: string, us: any[], slots: number[][], order: string[], hi: boolean) {
  const out: (Choice & { w: number; rows: GkRow[] })[] = [];
  const fit = (i: number) => ({ i, major: gkFit(us[i], score, hi, order) });
  const [R, St, Sa] = slots;
  // 最想学的专业：心里排得最前、稳或保的那几所里录得上（七成）的
  const want = order.find(n => [...St, ...Sa].some(i => offers(us[i], majorOf(n)) && majorP(score, us[i], majorOf(n)) >= 0.7));
  const row = (is: number[], f: (u: any) => boolean = () => true) => { const i = is.find(j => f(us[j])); return i == null ? null : fit(i); };
  // 单子上（开着自动抉择时的按钮、结局里没走的路）只写一句短的：这种填法多半去哪、读什么（「长沙省属重点 · 计算机」）；
  // 冲高一点的写冲的那所（「冲西南交通大学 · 地质」），留在家门口、去大城市的写地方。三行都写出来太长，手机上放不下
  const add = (rows: GkRow[], w: number, tilt?: Partial<PZ>, how?: (r: GkRow) => string) => {
    const k = gkKey(rows), main = rows[1] || rows[2] || rows[0];
    if (!main || out.some(c => c.k === k)) return;
    let label = how ? how(main) : `${gkShort(us[main.i])} · ${main.major}`;
    if (out.some(c => c.label === label) && rows[0]) label = `冲${gkShort(us[rows[0].i])} · ${rows[0].major}`;
    if (out.some(c => c.label === label)) return;
    out.push({ k, label, w, tilt, rows });
  };
  const base: GkRow[] = [row(R), row(St), row(Sa)];
  // 为了最想学的专业：每一行只填报得上它的学校，三行都报它；这一档里没有的就空着（稳的那几所只能调剂到别的专业的，宁可不填，落到保的那所去读它）。
  // 报得上：录到它的把握不到进这所学校的一半的不算（报了多半被调剂走）；稳、保先挑录得上它（七成）的那所
  const m = want ? majorOf(want) : null, can = (i: number) => !!m && offers(us[i], m) && majorP(score, us[i], m) >= 0.5 * us[i].p;
  // 志愿表默认填的：三行都填照常的那所，报得上最想学的专业就报它，不然照常挑
  const d: GkRow[] = base.map(r => r && (can(r.i) ? { i: r.i, major: want! } : r));
  if (want) {
    const sure = (i: number) => can(i) && majorP(score, us[i], m) >= 0.7;
    const at = (is: number[], f: (i: number) => boolean): GkRow => { const i = is.find(f); return i == null ? null : { i, major: want }; };
    add([at(R, can), at(St, sure) || at(St, can), at(Sa, sure) || at(Sa, can)], 3.5);
  }
  add(base, 2);
  if (R.length > 1) { const r0 = fit(R[R.length - 1]); add([r0, base[1], base[2]], 0.8, { r: 0.4 }, () => `冲${gkShort(us[r0.i])} · ${r0.major}`); }
  // 留在家门口：不冲，稳（老家的学校在稳那一档的话）、保都填老家那座城市的
  const hs = St.find(i => us[i].city === S.home.city), hb = Sa.find(i => us[i].city === S.home.city);
  if ((hs ?? hb) != null && (hs ?? hb) !== base[1]?.i) add([null, hs != null ? fit(hs) : base[1], hb != null ? fit(hb) : base[2]], 0.7, { a: 0.3, r: -0.3 }, r => `留在${S.home.city} · ${r!.major}`);
  const big = [...R, ...St].find(i => BIG4.has(us[i].city) && us[i].prov !== hp);
  if (big != null && out.length < 4) { const b = fit(big); add([R.includes(big) ? b : base[0], St.includes(big) ? b : base[1], base[2]], 0.6, { r: 0.3, e: 0.2 }, () => `去${us[big].city} · ${b.major}`); }
  return { picks: out.slice(0, 4), d, want: want || null };
}
/** 一张志愿表说成一句：「冲上海大学 · 计算机，稳福州大学 · 电子信息，保长沙那所省属重点大学 · 会计」 */
export function gkRowsLabel(us: any[], rows: GkRow[], adjust = true) {
  const t = rows.map((r, j) => r ? `${GK_ROWS[j]}${gkCall(us[r.i])} · ${r.major}` : '').filter(Boolean).join('，');
  return t + (adjust ? '' : '，不服从调剂');
}

// ===== 整张单子 =====
/** us：志愿表上的学校（冲、稳、保三档连在一起）；slots：每一档是 us 的哪几个；d：志愿表默认填的（自动的人生最常走的那一种）；
 *  order：心里想读的先后（education.ts 的 majorOrder）；want：最想学的、稳或保里录得上的那个专业（每所学校的专业列表上总有它）；hi：考得不错的（本科线和特控线中间往上）；top、topRk：够得着的最好一所是哪一档（复读完再考，和这一回比）。
 *  plansW：几种填法合起来的自动抉择权重 */
export interface GkSheet { choices: Choice[]; us: any[]; slots: number[][]; d: GkRow[] | null; want: string | null; top: string; topRk: number }
export function gkSheet(score: number, hp: string, pool: any[], order: string[], hi: boolean, plansW: number): GkSheet {
  const b = gkBands(score, hp, pool, hi), us = [...b.rush, ...b.steady, ...b.safe].map(slim);
  const n1 = b.rush.length, n2 = n1 + b.steady.length, slots = [us.map((_, i) => i).slice(0, n1), us.map((_, i) => i).slice(n1, n2), us.map((_, i) => i).slice(n2)];
  const { picks, d: d0, want } = gkPicks(score, hp, us, slots, order, hi);
  const tw = picks.reduce((a, c) => a + c.w, 0) || 1;
  const d = d0.some(Boolean) ? d0 : null;
  const choices: Choice[] = picks.map(({ rows: _r, ...c }) => ({ ...c, w: plansW * c.w / tw }));
  const topU = pool.filter(u => u.p >= 0.6).sort((a, b) => good(b) - good(a))[0];
  return { choices, us, slots, d, want, top: topU ? tierWord(topU) : '', topRk: topU ? rk(topU) : 0 };
}

/** 时间线上「高考 —— …」那一行：填了哪几所、什么专业 */
export function gkLabel(k: string, d: any) {
  if (!k.includes(':')) return d.choices.find((x: Choice) => x.k === k)?.label || k;
  const g = gkParse(k);
  return gkRowsLabel(d.ctx.us, g.rows, g.adjust);
}

/** 结局页岔路口那一行：学了什么、去了哪（「学了临床医学，去了武汉」）；调剂、退档、滑档的说清楚 */
export function gkPick(r: { ok: boolean; c?: any; major?: string; adjusted?: boolean; rejected?: any; want?: string | null }) {
  const want = r.want;
  if (!r.ok) return `${want ? `报了${want}，` : ''}${r.rejected ? '被退档了' : '滑档了'}`;
  const go = r.c.city === S.home.city ? `留在${r.c.city}读` : `去了${r.c.city}`;
  if (r.adjusted && want && want !== r.major) return `报了${want}，调剂到了${r.major}，${go}`;
  return `学了${r.major}，${go}`;
}
/** 前面几行没够上、按后面那一行录了：录取那一行前面写一句（「冲的上海大学没够上，」「冲的上海大学、稳的福州大学都没够上，」） */
export function gkMiss(us: any[], rows: GkRow[], r: { ok: boolean; c?: any }) {
  if (!r.ok) return '';
  const miss: string[] = [];
  for (let j = 0; j < rows.length; j++) { const x = rows[j]; if (!x) continue; if (us[x.i].name === r.c.name) break; miss.push(`${GK_ROWS[j]}的${gkCall(us[x.i])}`); }
  return miss.length ? `${miss.join('、')}${miss.length > 1 ? '都' : ''}没够上，` : '';
}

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
