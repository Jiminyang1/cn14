// offer：毕业那年的秋招、春招，工作以后外面来的机会。
// 一份 offer = 单位类型（org.ts）× 行当（career.ts 的 JOBS）× 城市，年薪按入职以后第一年的工资算（和 finance.ts 的 wageRate 同一个公式），
// 选了哪一份就按它入职（career.ts 的 hire 带上单位、岗位和个人工资系数），读到的年薪就是到时候拿到的。
// 选项上只写事实：「一家互联网大厂 · 后端开发 · 北京」「年薪 42万」，成不成没有几率（offer 已经拿在手上）。
// 生成 offer 时用随机数（在抉择的 build 里，一生只有这几回）；自动的人生挑哪一份按性格和家境打分（byDef），不抽签。
import { S } from '../state';
import { flog } from '../fmath';
import { JOBS, MAJOR_JOBS, eduWageK, expCurve, hire, jobM, jobWeights, knWageK, luckK, raisedK } from '../career';
import { ORGS, bzOrg, orgName, rolesOf } from '../org';
import { wageRate } from '../finance';
import { BIG, PBY } from '../data';
import { cityLoc, homeCity, migrantCity, wageBase } from '../place';
import { chance, clamp, gauss, wpick } from '../rng';
import { pz } from '../personality';
import { seedRoll } from '../journal';
import { merit } from './ladder';
import type { Choice, Loc } from '../types';

declare module '../types' {
  interface Flags {
    fyU?: number;     // 上大学（读研）那年，一辈子放在学习上的格·年（education.ts 的 schoolStart 记）：大学里刷题、实习的多少 = 毕业时的 − 这个
    spring?: number;  // 秋招都没去、等春招：春招在出生后第几个月（content/decisions.ts 的 spring）
    hopK?: string[];  // 上一回外面来的 offer 是哪几种（hopOffers 的 kinds）：下一回少来同样的
  }
}

export interface Offer { org: string; job: string; role?: string; L: Loc; k: number; pkg: number }

/** 年薪：这份工作第一年的税前收入（不含销售提成、生意的年度波动）。y：这一行已经干了几年 */
export const pkgOf = (job: string, org: string, role: string | undefined, L: Loc, k: number, y: number, age = S.age) =>
  wageBase(L) * jobM(job, org, role) * k * expCurve(y, age, job, ORGS[org]?.gr ?? 1);
/** 「42万」「7.8万」 */
export const pkgW = (x: number) => x >= 1e5 ? `${Math.round(x / 1e4)}万` : `${(x / 1e4).toFixed(1)}万`;
// 体力活、幼儿园、护士按月说（「月薪约5200元」），坐办公室的按年薪说
const MONTHLY = new Set(['factory', 'skilled', 'migrant', 'nurse']);
export const payW = (o: { job: string; pkg: number }) => MONTHLY.has(o.job) || o.pkg < 6e4 ? `月薪约${Math.round(o.pkg / 12 / 100) * 100}元` : `年薪 ${pkgW(o.pkg)}`;
export const offerLabel = (o: Offer) => `${orgName(o.org, o.job)} · ${o.role || JOBS[o.job].n} · ${o.L.city}`;
export const offerChoice = (o: Offer, k: string): Choice => ({ k, label: offerLabel(o), sub: payW(o) + (bzOrg(o.org) ? ' · 有编制' : '') });
/** 拿着 offer 入职：换城市的先搬过去 */
export function takeOffer(o: Offer) { hire(o.job, o.L.city !== S.loc.city ? o.L : null, { org: o.org, role: o.role, k: o.k }); }
/** 时间线上「进了一家互联网大厂，做后端开发」：做什么 */
const DO: Record<string, string> = { teacher: '当老师', doctor: '当医生', nurse: '当护士', skilled: '当技术工人', factory: '在车间干活', engineer: '当工程师', clerk: '坐办公室', sales: '跑销售', tech: '写代码' };
export const roleDo = (job = S.job, role = S.role) => role ? `做${role}` : DO[job] || `做${JOBS[job]?.n || ''}`;

// ===== 秋招 =====
// 毕业时的「行情」：学校层次、学识、大学里把格子放在学习上的多少（刷题、实习）、读没读研、专业热不热。大约是均值 0 的一个数，
// 985 的好学生 2 以上、地方本科 0 上下、大专 −1 左右。春招差一档
const TIER_S: Record<string, number> = { top: 2, '211': 1.3, ben1: 0.6, ben: 0, zhuan: -0.6 };
const HOT: Record<string, number> = { 计算机: 0.4, 电子信息: 0.3, 金融: 0.1, 数学: 0.1, 哲学: -0.4, 历史: -0.3, 农学: -0.3, 地质: -0.2, 生物: -0.2, 化学: -0.1 };
/** 大学这几年平均每年有几格放在学习上（0–1.6） */
export const grind = () => {
  const y = S.edu >= 7 || S.school === '硕士' ? 3 : S.school === '大专' ? 3 : 4;
  return clamp(((S.fy?.study || 0) - (S.flags.fyU || 0)) / y, 0, 1.6);
};
export function gradLevel(spring = false) {
  const lv = S.school === '硕士' ? 7 : S.school === '本科' ? 6 : S.school ? 5 : S.edu;
  return (TIER_S[S.flags.tier] ?? (lv >= 6 ? 0 : -0.6)) + (S.st.kn - 58) / 15 + 0.6 * (grind() - 0.5) + (lv === 7 ? 0.5 : 0) + (HOT[S.flags.major] || 0) - (spring ? 0.8 : 0);
}
// 对口的岗位缺人的专业：offer 多一些（医院、学校、幼儿园年年招护士、老师），只加个数，不加大厂
const DEMAND: Record<string, number> = { 计算机: 0.3, 电子信息: 0.2, 护理: 1.2, 临床医学: 1, 学前教育: 0.8, 师范教育: 0.6, 汽车维修: 0.5, 机械工程: 0.3, 土木工程: 0.2 };
// offer 上不会有的：自己干的、跑外卖的、种地的、公务员（要考）、流水线上的普工；本科以上的也不会拿着技术工人的 offer
const NO_OFFER = ['rider', 'driver', 'shop', 'boss', 'farmer', 'migrant', 'build', 'civil', 'factory'];
const NO_OFFER_BEN = [...NO_OFFER, 'skilled'];
// 大专里学这几样的，才会拿到工厂技术岗的 offer（学护理、学前的不会）
const SKILL_MJ = new Set(['机械工程', '汽车维修', '电子信息', '物流管理', '化学', '土木工程']);
const uniLoc = (): Loc | null => {
  const U = S.flags.uni; if (!U) return null;
  return BIG[U.city] ? cityLoc(BIG[U.city].p, U.city) : PBY[U.prov]?.cities.includes(U.city) ? cityLoc(U.prov, U.city) : { p: U.prov, city: U.city, kind: 'city' };
};
const bigLoc = (c: string) => cityLoc(BIG[c].p, c);
const bigish = (L: Loc) => L.kind === 'big' || L.kind === 'capital';
// 在 L 的这一行，能给 offer 的单位（权重）：大厂要学校和成绩，只在大城市、省会（二线是分部）；县城、小城市没有外企、创业公司
function orgW(job: string, L: Loc, s: number): Record<string, number> {
  const B = bigish(L), big = L.kind === 'big', fin = ['金融', '会计'].includes(S.flags.major);
  const bt = (min: number, k: number) => B && s >= min ? k * Math.min(2, s - min + 0.4) * (big ? 1 : 0.2) : 0;
  switch (job) {
    case 'tech': return { bigtech: bt(0.9, 3), foreign: B && s >= 0.3 ? 0.8 : 0, startup: B ? 1.2 : 0, private: 3, csoe: s >= 0.4 ? 0.5 : 0, bank: s >= 0.8 ? 0.4 : 0, cbank: 0.3, soe: 0.5 };
    case 'clerk': return { bigtech: bt(1.4, 0.8), foreign: B && s >= 0.3 ? 0.8 : 0, bank: s >= 0.6 ? (fin ? 3 : 1) : 0, cbank: fin ? 1.5 : 0.4, csoe: s >= 0.4 ? 1 : 0, soe: 1.5, private: 3, startup: B ? 0.6 : 0 };
    case 'sales': return { bigtech: bt(1.2, 0.3), bank: s >= 0.4 && fin ? 1.5 : 0, cbank: fin ? 1.5 : 0.5, private: 4, startup: B ? 1 : 0, foreign: B ? 0.4 : 0 };
    case 'engineer': return { csoe: s >= 0.3 ? 2 : 0.5, soe: 2, private: 3, foreign: B && s >= 0.5 ? 0.8 : 0, startup: B ? 0.4 : 0, bigtech: ['电子信息', '计算机'].includes(S.flags.major) ? bt(1.3, 0.6) : 0 };
    case 'skilled': return { factory: 3, soe: 1 };
    case 'factory': return { factory: 1 };
    case 'teacher': case 'doctor': case 'nurse': return { inst: 1 };
    default: return {};
  }
}
// SP、SSP：大厂给好学生开得高一些
const spK = (org: string, s: number) => org === 'bigtech' ? 1 + 0.1 * clamp(s - 1.5, 0, 2) : 1;
function makeOffer(job: string, org: string, L: Loc, s: number): Offer {
  const rs = rolesOf(job, org), role = rs.length ? wpick(rs.map(r => [r.n, r.w ?? 1])) as string : undefined;
  // 0.95：几个 offer 里挑年薪高的那一份，挑出来的比同行平均高一截；拉回一点，让各行的平均不因为能挑而变高
  const k = 0.95 * knWageK() * eduWageK(job) * luckK(0.12) * spK(org, s);
  return { org, job, role, L, k, pkg: Math.round(pkgOf(job, org, role, L, k, 0) / 1e3) * 1e3 };
}
/** 秋招（spring：春招）拿到的 offer：0–4 个，年薪从高到低 */
export function gradOffers(spring = false): Offer[] {
  // 毕业那一刻学历还没记上（gradApply 里才记）：按要拿到的学历找（专业对口、学历溢价都看它）
  const lv = S.school === '硕士' ? 7 : S.school === '本科' ? 6 : S.school === '大专' ? 5 : S.edu, e0 = S.edu;
  S.edu = Math.max(S.edu, lv);
  try { return gradOffers0(spring, lv); } finally { S.edu = e0; }
}
function gradOffers0(spring: boolean, lv: number): Offer[] {
  const s = gradLevel(spring);
  const n = clamp(Math.floor(1.6 + 0.8 * s + (DEMAND[S.flags.major] || 0) + gauss(0, 0.7)), 0, lv >= 6 ? 4 : 3);
  // 去哪些城市投：读得好的多投大城市；读书的那座城市、老家的省会、老家
  const U = uniLoc(), H = homeCity(), cap = cityLoc(S.home.p, PBY[S.home.p].cities[0]);
  const cities: [Loc, number][] = [...['北京', '上海', '深圳', '广州', '杭州', '成都'].map(c => [bigLoc(c), clamp(0.4 + 0.35 * s, 0.2, 1.2) * (c === '成都' ? 0.6 : 1)] as [Loc, number]),
    ...(U && !BIG[U.city] ? [[U, 1.5] as [Loc, number]] : []), [cap, 1], ...(H.city !== cap.city ? [[H, s < 0.5 ? 0.8 : 0.4] as [Loc, number]] : [])];
  const out: Offer[] = [];
  for (let tries = 0; out.length < n && tries < n * 4; tries++) {
    const L = wpick(cities) as Loc;
    // 秋招投的多是对口的单位：专业对口的那几行权重再乘五（学护理的投医院，不去厂里）
    const JW = jobWeights({ grad: true, L, no: lv >= 6 || !SKILL_MJ.has(S.flags.major) ? NO_OFFER_BEN : NO_OFFER });
    for (const [j, w] of Object.entries(MAJOR_JOBS[S.flags.major] || {})) if (JW[j] && w >= 3) JW[j] *= 5;
    const job = wpick(JW) as string; if (!job || !(JW[job] > 0)) continue;
    const W = orgW(job, L, s); if (!Object.values(W).some(w => w > 0)) continue;
    const org = wpick(W) as string;
    if (out.some(o => o.org === org && o.job === job && o.L.city === L.city)) continue;
    out.push(makeOffer(job, org, L, s));
  }
  return trimOffers(out.sort((a, b) => b.pkg - a.pkg));
}
// 单子上最多三份，每一份都是一种取舍：同一种单位只留年薪最高的那份；老家那个省的另算一份（回家，钱少一点也有人去）。
// 被压过的不列（民企后端北京 15 万、民企后端广州 14 万，留一份就够了）
const MAX_OFFERS = 3;
function trimOffers(os: Offer[]): Offer[] {
  const home = (o: Offer) => o.L.p === S.home.p, out: Offer[] = [];
  for (const o of os) if (!out.some(x => x.org === o.org && (home(x) === home(o) || !home(o)))) out.push(o);
  return out.slice(0, MAX_OFFERS);
}
/** 职高毕业：学什么的就在附近找对口的活（数控进厂、护理进医院、学前进幼儿园） */
export function vocOffers(job: string): Offer[] {
  if (!Object.keys(orgW(job, S.loc, 0)).length) return [];
  const H = homeCity(), M = migrantCity();
  const ls: Loc[] = [H, ...(M.city !== H.city ? [M] : [])], e0 = S.edu;
  S.edu = Math.max(S.edu, 4); // 职高毕业的学历（vocgrad 的 apply 里才记）
  try { return ls.map(L => makeOffer(job, wpick(orgW(job, L, -0.5)) as string, L, -0.5)).sort((a, b) => b.pkg - a.pkg); } finally { S.edu = e0; }
}

// ===== 自动的人生挑哪一份 =====
// 打分（不抽签）：钱（年薪相对当地的工资水平，家里穷的更看重钱）、性格（敢闯的去大厂、创业公司，求稳的、敏感的去国企、体制内，
// 外向的去外企）、家境（家里过得好的更愿意求稳、回家）、离家远近；再加一点按种子定的偏好（seedRoll），同样处境的人不总是选同一项
export function offerScore(o: Offer, tag: string) {
  const money = (S.q <= 2 ? 2.2 : 1.8) * flog(o.pkg / wageBase(o.L)) + 0.5 * flog(o.pkg / 1e5);
  const r = pz('r'), n = pz('n'), e = pz('e'), a = pz('a');
  const aff = o.org === 'bigtech' ? 0.5 * r - 0.3 * n : o.org === 'startup' ? 0.6 * r - 0.4 - 0.2 * n : o.org === 'foreign' ? 0.3 * e + 0.15
    : ['csoe', 'soe', 'bank', 'cbank', 'inst', 'gov'].includes(o.org) ? -0.5 * r + 0.3 * n + 0.2 + (S.q >= 4 ? 0.3 : 0) : 0;
  const home = o.L.p === S.home.p ? 0.25 + 0.3 * a + (S.q >= 4 ? 0.2 : 0) : 0;
  // 学了这一行的，更愿意干这一行（学计算机的写代码、学护理的当护士）
  const fit = (MAJOR_JOBS[S.flags.major]?.[o.job] ?? 0) >= 3 ? 0.5 : 0;
  return money + aff + home + fit + noise(tag);
}
export const noise = (tag: string) => (seedRoll(`pick|${tag}|${S.age}`) - 0.5) * 0.8;
function pickBy(sc: Record<string, number>) { let best = '', v = -Infinity; for (const k in sc) if (sc[k] > v) { v = sc[k]; best = k; } return best; }
/** 按处境定下的那一项权重为 1，别的为 0：自动的人生选它，不抽签（和 content/mid.ts 的 byDef 一样） */
export const byScore = (ch: Choice[], sc: Record<string, number>) => {
  const def = pickBy(Object.fromEntries(ch.filter(c => !c.off).map(c => [c.k, sc[c.k] ?? -9])));
  for (const c of ch) c.w = c.k === def ? 1 : 0;
  return ch;
};

// ===== 工作以后：外面来的机会 =====
// 按履历（在大厂干过、升到第几级、在哪座城市）来 1–2 个 offer。取舍：钱多 vs 累（大厂、创业公司）vs 稳（国企、银行）vs 离家近（回省会、回老家）。
// 三十五岁以后大厂、创业公司的 offer 少得多
const DESK = new Set(['tech', 'clerk', 'engineer', 'sales']);
const lvlNow = () => S.nth?.['promo_' + S.job] || 0;
export function hopOffers(): Offer[] {
  const job = S.job, a = S.age, cur = S.org || 'private', desk = DESK.has(job), B = bigish(S.loc), old = a >= 35;
  const m = merit(), inBt = cur === 'bigtech' || (S.jobs || []).some(j => j.org === 'bigtech');
  const btOK = desk && job !== 'sales' && (m >= 0.3 || inBt) && (B || inBt);
  const H = homeCity(), away = S.loc.p !== S.home.p;
  const bigs = ['北京', '上海', '深圳', '杭州', '广州'].filter(c => c !== S.loc.city);
  // [种类, 权重, 单位, 城市, 个人工资系数涨多少]
  const kinds: [string, number, string, Loc, number][] = [];
  if (btOK && a < 45) kinds.push(['bigtech', (old ? 0.12 : 1) * (inBt ? 2 : 1.4) * (1 + 0.15 * lvlNow()), 'bigtech', B ? S.loc : bigLoc(wpick(bigs.map(c => [c, 1])) as string), cur === 'bigtech' ? 1.15 : 0.9]);
  if (desk && B && cur !== 'foreign') kinds.push(['foreign', 0.7, 'foreign', S.loc, 0.95]);
  if (desk && B && job !== 'engineer' && a < 42) kinds.push(['startup', old ? 0.25 : 0.9, 'startup', S.loc, 1.2]);
  kinds.push(['same', 1.1, cur === 'self' ? 'private' : cur, S.loc, 1.08]);
  if (S.loc.kind !== 'big' && a < 40) kinds.push(['city', 0.5, desk ? (cur === 'bigtech' ? 'bigtech' : 'private') : cur, bigLoc(wpick(bigs.map(c => [c, 1])) as string), 1]);
  if (desk && !['csoe', 'soe', 'bank'].includes(cur)) kinds.push(['stable', old ? 1.4 : 0.8, job === 'sales' ? (cur === 'cbank' ? 'bank' : 'cbank') : job === 'tech' ? wpick({ bank: 1, csoe: 1, soe: 1 }) as string : wpick({ csoe: 1, soe: 1.5 }) as string, S.loc, 0.95]);
  if (job === 'skilled' && cur !== 'soe') kinds.push(['stable', 0.8, 'soe', S.loc, 0.95]);
  if (away) kinds.push(['home', old ? 1.4 : 0.7, desk ? 'private' : cur, H.kind === 'rural' ? cityLoc(S.home.p, PBY[S.home.p].cities[0]) : H, 1.05]);
  // 上一回来过的那一种（又是一家民企、又是同一座城），这回少一些：几回 offer 读起来不一样
  const last = S.flags.hopK || [];
  for (const x of kinds) if (last.includes(x[0])) x[1] *= 0.3;
  const n = chance(0.45) ? 2 : 1, out: Offer[] = [], ks: string[] = [];
  for (let i = 0; i < n && kinds.length; i++) {
    const j = wpick(kinds.map((x, ix) => [ix, x[1]])) as number, [kd, , org, L, bump] = kinds.splice(j, 1)[0];
    ks.push(kd);
    if (!ORGS[org] || (org === 'bigtech' && !btOK)) continue;
    const k = raisedK(bump * (1 + gauss(0, 0.04)));
    const role = org === cur ? S.role : rolesOf(job, org).find(r => r.n === S.role)?.n || (rolesOf(job, org).filter(r => (r.k ?? 1) <= 1)[0]?.n ?? undefined);
    const pkg = Math.round(pkgOf(job, org, role, L, k, S.jobY) / 1e3) * 1e3;
    if (out.some(o => o.org === org && o.L.city === L.city)) continue;
    out.push({ org, job, role, L, k, pkg });
  }
  S.flags.hopK = ks;
  return out.sort((x, y) => y.pkg - x.pkg);
}
/** 现在这份工作的年薪（不含提成、生意的波动） */
export const curPkg = () => Math.round(wageRate() / 1e3) * 1e3;
