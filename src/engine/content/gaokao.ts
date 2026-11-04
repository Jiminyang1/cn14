// 高考的两张单子（content/decisions.ts 的抉择 gaokao）：先定想学什么，再定去哪读。
// 专业差不多定了以后做哪一行（career.ts 的 MAJOR_JOBS：学临床的多半当医生、学师范的多半当老师），这是一生最重的岔路口之一，所以先问专业：
// · 第一张「想学什么」：分数够得着的专业里按出身、性别（education.ts 的 wishW，只是权重）列 5–6 个；热门的够不着好学校，冷门的能换一所好学校，
//   两头至少各有一个。另有「先看学校」「复读一年」「不读了，去工作」。
// · 第二张「去哪读」：这个专业能去的 1–4 所学校：冲、稳、保（本省的）、离家近。最后是「自己一个个填」（ui/Modal.tsx 的志愿表）。
// 选了以后照平行志愿投档（education.ts 的 gkResolve），把握不等于录取。
// 两张单子上的选项不写备注：第一张只有专业名，第二张只有校名和城市；第二张每所学校带一个几率 p（gkOdds 算的录取把握：认准专业的是录到这个专业），
// 界面上画成五个圆点加「约X%」（ui/Odds.tsx）。冲、稳、保不写字，几率本身就说明了。后果留到这一生里慢慢揭开（结局的「另一个你」）。
//
// 一次抉择、一条输入：k =「第一张的 k|第二张」。第二张是第几所学校（「mj:临床医学|1」），或者自己填的那张表（「mj:临床医学|apply:{…}」）。
// 只有第一张的（「mj:临床医学」：自动的人生、开着自动抉择、「另一个你」换了专业重走）由 gkApps 按稳妥的填法挑学校。
// 岔路口记在第一张的那一项上（lifecycle.ts 的 resolveDec 用 DEC.gaokao.base），那一行写结果：「学了临床医学，去了武汉」。

import { MAJOR_JOBS } from '../career';
import { PBY, PROVS } from '../data';
import { GK, MAJOR_LIST, NO_TIAOJI, gkLines, gkOdds, groupP, majorOrder, majorP, majorsOf, wishW } from '../education';
import { autoPick } from '../lifecycle';
import { clamp, gauss, wpick } from '../rng';
import { S } from '../state';
import type { Choice, PZ, Uni } from '../types';

type Major = { n: string; heat: number; need?: string; lv?: 'ben' | 'zhuan' };
type App = { i: number; major: string };
/** 第二张上的一所学校：单子上那一行（校名 · 城市）、校名、录取的几率（schoolsFor）、填进去的志愿（第一所就是它，后面是垫底的）、自动的人生挑它的权重 */
export interface GkSchool { label: string; name: string; p: number; apps: App[]; w: number; tilt?: Partial<PZ> }

export const GK_ANY = 'any';
/** 「第一张|第二张」拆开 */
export const gkBase = (k: string) => { const i = k.indexOf('|'); return i < 0 ? k : k.slice(0, i); };
const tailOf = (k: string) => { const i = k.indexOf('|'); return i < 0 ? null : k.slice(i + 1); };
/** 想学的专业（先看学校的是 null） */
export const gkWant = (k: string) => k.startsWith('mj:') ? gkBase(k).slice(3) : null;

// ===== 学校的层次 =====
const TIER_RANK: Record<string, number> = { '985': 6, '211': 5, ben1: 4, ben2: 3, minban: 2, zhuan: 1 };
// 公办高职比民办高职好一点（学费低、线高）
const rk = (u: any) => (TIER_RANK[u.tier] ?? 0) + (u.tier === 'zhuan' && !u.fee ? 0.5 : 0);
const good = (u: any) => rk(u) * 1000 + u.line;
const byGood = (a: { u: any }, b: { u: any }) => good(b.u) - good(a.u);
const named = (u: any) => u.tier === '985' || u.tier === '211';

const topJob = (m: string) => Object.entries(MAJOR_JOBS[m] || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || '';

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
/** 第二张：冲（外省好一点的，把握两成到六成）、稳（六成到九成；没有的话是够得着的最好的一所）、保（九成以上，本省的）、离家近（老家那座城市的）。
 *  每一项是一张志愿表：头一所是它，后面垫着更稳的几所；还有落空可能的，再垫一两所最稳的（专业服从调剂），免得一下子滑档 */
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
  // 垫底：九成把握以上的里最好的一所（没有的话是把握最大的那所），报它最稳的专业
  const best = (u: any) => (majorsOf(u) as Major[]).reduce((a, x) => groupP(score, u, x) > groupP(score, u, a) ? x : a);
  const back = (have: Row[]) => {
    let b: Row | null = null;
    const better = (x: Row) => !b || (x.g >= 0.9 && b.g >= 0.9 ? good(x.u) > good(b.u) : x.g > b.g);
    for (const u of pool) {
      if (have.some(r => r.u.name === u.name)) continue;
      const x = best(u), r = { u, m: x, p: majorP(score, u, x), g: groupP(score, u, x) };
      if (better(r)) b = r;
    }
    return b && b.g >= 0.3 ? b : null;
  };
  const out: GkSchool[] = [];
  const add = (_tag: string, list: (Row | null)[], w: number, tilt?: Partial<PZ>) => {
    if (!list[0]) return; // 没有这一档的学校（够不着冲的、本市没有学校）
    const rs = list.filter(Boolean) as Row[];
    let o = gkOdds(rs.map(r => ({ c: r.u, major: r.m.n })), score, true);
    // 平行志愿能填好几所：还有落空的可能，就再垫一两所最稳的（只有一所的那一项，九成把握也会一下子滑档）
    for (let n = 0; n < 2 && o.slip > 0.005; n++) { const b = back(rs); if (!b) break; rs.push(b); o = gkOdds(rs.map(r => ({ c: r.u, major: r.m.n })), score, true); }
    if (o.slip + o.rej > 0.8) return; // 十有八九落空的不列
    const u = rs[0].u, f = o.r[0];
    // 比稳的那所低一层的（保底的是高职、离家近的是普通本科），为了离家近、图稳当才这么填：每低一层少一半多的人
    const low = steady ? Math.max(0, rk(steady.u) - rk(u)) : 0;
    // 认准专业的，自动挑的时候看这张表最后读到这个专业的把握（被调剂走的多，挑它的人就少）
    const keep = m ? o.r.reduce((a, x) => a + x.ok, 0) : 1;
    // 单子上只写校名和城市（普通院校的名字里已经有城市）。几率：认准专业的是这所学校录到这个专业的把握（进了学校、被调剂走的不算），
    // 先看学校的是进这所学校的把握——冲、稳、保不写字，看几率就知道
    // 没有校名的（「河南郑州的一所省属重点大学」）也写成「一所省属重点大学 · 郑州」，和有校名的一个格式
    out.push({ label: named(u) ? `${u.name} · ${u.city}` : `${u.name.slice(u.name.lastIndexOf('的') + 1)} · ${u.city}`, name: u.name, p: m ? f.ok : f.p, apps: rs.map(r => ({ i: idx(cands, r.u), major: r.m.n })), w: w * 0.4 ** low * keep * keep, tilt });
  };
  // 自动的人生挑哪一所：多半挑稳的；敢闯的冲，不爱折腾的、和家里亲的留在近处。先看学校的冲得多一些
  // 冲的那所高出一截的（稳的是专科、冲的是本科；冲的是 985、211，稳的不是这一层）：冲的人多一倍
  const leap = !!rush && !!steady && rk(rush.u) - rk(steady.u) >= 1 && (steady.u.tier === 'zhuan' && rush.u.tier !== 'zhuan' || named(rush.u));
  add('冲', [rush, steady, safe], (m ? 1.6 : 2) * (leap ? 2 : 1), { r: 0.4 });
  add('稳', [steady, safe], m ? 2.5 : 2);
  add(safe && safe.u.prov === hp ? '保' : '保底', [safe], m ? 1.2 : 1, { r: -0.3 });
  add('离家近', [near, safe], m ? 0.7 : 0.6, { a: 0.3, r: -0.3 });
  // 只剩一两所的（最好的那所就在家门口、又很稳）：再列一两所差不多的，外省的先列，有得比
  for (let n = 0; out.length < 3 && n < 2; n++) {
    const x = take(r => key(r) >= sure && rk(r.u) >= sk - 1, r => r.u.prov !== hp);
    if (!x) break;
    add('稳', [x, safe || steady], (m ? 2.5 : 2) * 0.5);
  }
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
  // 考得不错的（本科线和特控线中间往上）不列只有高职才开的专业（汽修）：够得着本科的人不会为它去读专科
  const L = gkLines(hp), hi = score >= (L.benke + L.special) / 2;
  const cand = (MAJOR_LIST as Major[]).filter(m => !(hi && m.lv === 'zhuan')).map(m => ({ m, rows: rowsFor(score, pool, m) })).filter(x => mx(x.rows) >= 0.08);
  const all = cand.filter(x => mx(x.rows) >= 0.3);
  if (all.length < 3) all.push(...cand.filter(x => !all.includes(x)).sort((a, b) => mx(b.rows) - mx(a.rows)).slice(0, 3 - all.length));
  // 抽 5–6 个：一个热门的（够不着好学校）、一个冷门的（能换一所好学校），其余按想读的人多少抽；同一个去处（都是当老师）最多两个
  const n = zhuan ? 5 : 6, got: typeof all = [], jobs: Record<string, number> = {};
  const left = all.slice();
  const draw = (f: (m: Major) => boolean) => {
    const c = left.filter(x => f(x.m) && (jobs[topJob(x.m.n)] || 0) < 2);
    if (!c.length) return;
    const x = wpick(c.map(x => [x, wishW(x.m.n)]));
    got.push(x); left.splice(left.indexOf(x), 1); jobs[topJob(x.m.n)] = (jobs[topJob(x.m.n)] || 0) + 1;
  };
  draw(m => m.heat <= 0.75);
  draw(m => m.heat >= 1.3);
  while (got.length < n && left.some(x => (jobs[topJob(x.m.n)] || 0) < 2)) draw(() => true);
  got.sort((a, b) => a.m.heat - b.m.heat);
  // 自动的人生：想读的人多少 × 这个分数读它亏不亏（为了专业掉一层学校的，少一些人这么选）
  const order = majorOrder(), allRows = pool.map(u => ({ u, p: groupP(score, u, anyMajor(score, u, order)) })).sort(byGood);
  const topRk = rk(allRows.find(r => r.p >= 0.6)?.u || { tier: 'zhuan', fee: 1 });
  // 够得上本科、为了这个专业去读专科的，更少一些（学历差了一截）
  const fit = (rows: Row[]) => { const st = rows.find(r => r.p >= 0.6)?.u || { tier: 'zhuan', fee: 1 }; return 0.4 ** Math.max(0, topRk - rk(st)) * (topRk >= 2 && st.tier === 'zhuan' ? 0.35 : 1); };
  const choices: Choice[] = [], mw: number[] = [];
  for (const { m, rows } of got) {
    const k = 'mj:' + m.n, sc = schoolsFor(score, hp, pool, cands, m, order);
    if (!sc.length) continue;
    opts[k] = sc;
    head[k] = `想学${m.n}。`;
    choices.push({ k, label: m.n, tilt: TILT[m.n] });
    // 热门专业（计算机、电子信息、临床、金融）：掉一层学校也要读的人多一些
    mw.push(wishW(m.n) * fit(rows) * (m.heat < 0.8 ? 1.4 : 1));
  }
  const sc = schoolsFor(score, hp, pool, cands, null, order);
  // 考得越好，先看学校（名校优先、专业服从调剂）的越多
  const tot = mw.reduce((a, b) => a + b, 0) || 1, anyW = sc.length ? (rank < 0.05 ? 0.5 : 0.35) : 0;
  choices.forEach((c, i) => { c.w = plansW * (1 - anyW) * mw[i] / tot; });
  if (sc.length) {
    opts[GK_ANY] = sc; head[GK_ANY] = '先看学校，专业服从调剂。';
    choices.push({ k: GK_ANY, label: '先看学校', w: plansW * (choices.length ? anyW : 1), tilt: { a: 0.2 } });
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
  const head = b === GK_ANY ? '先看学校' : c ? (b.startsWith('mj:') ? '学' : '') + c.label : k;
  if (t == null) return head;
  if (t.startsWith('apply:')) return `${head}，自己填了${JSON.parse(t.slice(6)).apps.map((a: App) => d.ctx.cands[a.i].name).join('、')}`;
  const o = d.ctx.opts?.[b]?.[+t];
  return o ? `${head}，第一志愿${o.name}` : head;
}

/** 结局页岔路口那一行：学了什么、去了哪（「学了临床医学，去了武汉」）；调剂、退档、滑档的说清楚 */
export function gkPick(k: string, r: { ok: boolean; c?: any; major?: string; adjusted?: boolean; rejected?: any }) {
  const want = gkWant(k);
  if (!r.ok) return `${want ? `报了${want}，` : ''}${r.rejected ? '被退档了' : '滑档了'}`;
  const go = r.c.city === S.home.city ? `留在${r.c.city}读` : `去了${r.c.city}`;
  if (r.adjusted && want && want !== r.major) return `报了${want}，调剂到了${r.major}，${go}`;
  return `学了${r.major}，${go}`;
}
