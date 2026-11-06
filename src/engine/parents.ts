// 父母：和你本人同一套「学历 → 职业 → 工资」逻辑生成（直接生成为成年人，不从出生模拟）。
// 家境（收入五等份第几档）由父母的实际收入反推，而不是先随机定档。
// 也包括父母的收入、退休、住房和出生时家里的积蓄与欠款。

import { fexp } from './fmath';
import { EDU_NAT, QUINT } from './real.generated';
import { JOBS, RESID_PENSION_JOBS, eduRel, expCurve, luckK, retireAgeOf } from './career';
import { FAM_REPAY } from './household';
import { PBY } from './data';
import { S } from './state';
import { chance, gauss, pick, ri, rnd, wpick } from './rng';
import { cityLoc, hpCounty, migrantCity, placeHp, placeName, wageBase } from './place';
import { rural } from './content/events';
import { netOf, parentDed, type DedRow, type NetPay } from './tax';
import { supportOf } from './family';

declare module './types' {
  interface Life { famPCParts?: [number, number, number] } // 出生时算家境用的：父亲到手、母亲到手、同住老人的收入（界面显示用）
}

// 带你的人：父母都在外打工时是老人（出生时定好）；一方外出时是在家的那一方；不留守时是妈妈。
// 该带你的那一方已经去世（或者父母都不在了），退回另一方，再退回爷爷奶奶、外公外婆
export function carer() {
  const F = S.flags, f = S.fam;
  if (F.lb === 'both') return F.carer;
  // 父母离婚以后：跟着判给的那一位（events.ts 的 parentsDiv 记的），不在了换另一位
  if (F.parDiv && F.parDivWith) { const w = F.parDivWith, o = w === 'mom' ? 'dad' : 'mom'; if (f[w].alive) return w === 'mom' ? '妈妈' : '爸爸'; if (f[o].alive) return o === 'mom' ? '妈妈' : '爸爸'; return F.carer || '奶奶'; }
  const home = F.lb && F.lbWho === 'mom' ? 'dad' : 'mom', other = home === 'mom' ? 'dad' : 'mom';
  if (f[home].alive) return home === 'mom' ? '妈妈' : '爸爸';
  if (!F.lb && f[other].alive) return other === 'mom' ? '妈妈' : '爸爸';
  return F.carer || '奶奶';
}
// 父母谁还在世。文字里提到父母时一律先看这几个：「爸妈」只在两人都在世时用，只剩一位时说「爸爸」或「妈妈」
export const momAlive = () => S.fam.mom.alive, dadAlive = () => S.fam.dad.alive;
export const bothParents = () => S.fam.mom.alive && S.fam.dad.alive;
export const anyParent = () => S.fam.mom.alive || S.fam.dad.alive;
/** 还在世的父母怎么称呼：「爸妈」「爸爸」「妈妈」，都不在了是 null。
 *  父母离了婚、两人都在世的，是你跟着的那一位（原来离婚二十年了还写「回去看爸妈」「爸妈打来电话」「找爸妈要钱」） */
/** 送回老家的孩子是谁带大的：你的爸妈里，孩子出生以后还在的那几位（born：孩子出生那年你几岁）。
 *  你是儿子说爷爷奶奶，是女儿说外公外婆；一位也不在的（不该发生）说「老人」。原来一律「爷爷奶奶带大的」，奶奶在孙子出生前七年就走了 */
export function gpRaised(born: number) {
  const f = S.fam, up = (p: { alive: boolean; diedAt?: number }) => p.alive || (p.diedAt ?? -1) > born;
  const d = up(f.dad), m = up(f.mom), M = S.sex === 'M';
  return d && m ? (M ? '爷爷奶奶' : '外公外婆') : d ? (M ? '爷爷' : '外公') : m ? (M ? '奶奶' : '外婆') : '老人';
}
export const parentsWord = () => bothParents() ? (S.flags.parDiv ? (S.flags.parDivWith === 'dad' ? '爸爸' : '妈妈') : '爸妈') : momAlive() ? '妈妈' : dadAlive() ? '爸爸' : null;
// 父母能拿出的钱：按家境对应的城乡收入五等份组人均可支配收入（统计年鉴 6-7 / 6-12，2024）× 积蓄年数（估计）
// ===== 父母的家：收入、养老金、住房 =====
// 退休年龄和你本人、配偶用同一条规则（career.ts 的 retireAgeOf）
export const parentRetired = (p, male) => p.age >= retireAgeOf(male ? 'M' : 'F', p.jk);
// 父母的年收入（到手）：在职按工资公式算出税前工资，再扣五险、个税（tax.ts）；退休后领所在省的养老金人均水平（养老金免个税）
export function parentIncome(who) {
  const p = S.fam[who], male = who === 'dad';
  if (!p.alive) return 0;
  const hp = PBY[S.home.p];
  if (parentRetired(p, male)) return RESID_PENSION_JOBS.has(p.jk) ? (hp.penR || 2950) : (hp.penE || 45903);
  return parentPay(who).net;
}
/** 父亲或母亲在职时的工资明细（一年）：税前 → 五险 → 个税 → 到手。
 *  父母没有单独的公积金账户：个人缴的公积金仍是家里的钱（可以提取付房贷、房租），这里不从到手里扣。
 *  专项附加扣除见 tax.ts 的 parentDed：父母都有工资时孩子的扣除各扣一半，住房的扣除由爸爸扣（爸爸没有工资时由妈妈扣） */
export function parentPay(who: 'mom' | 'dad', rows?: DedRow[]): NetPay {
  const f = S.fam, p = f[who], male = who === 'dad', o = male ? f.mom : f.dad;
  const g = parentWage(p);
  const oj = JOBS[o.jk], ow = !!(o.alive && oj && oj.m && !parentRetired(o, !male)); // 另一方在不在拿工资（wageOf 大于 0 的条件）
  return netOf(g, { jk: p.jk, p: parentWorkLoc(p).p, ded: g > 0 ? parentDed(p, ow, male || !ow, rows) : 0 });
}
// 家里的房子（出生时决定）：城镇按家境决定是否有自有住房，农村是自建房；随迁家庭在城里租房，老家有自建房
export function famHouseInit() {
  const own = [0.6, 0.75, 0.88, 0.95, 0.99][S.q - 1];
  if (S.rural) S.famHouse = { type: 'self', v: Math.round(hpCounty(PBY[S.home.p]) * 0.5 * 120 / 1e3) * 1e3, where: placeName(S.home) };
  else if (chance(own)) S.famHouse = { type: 'own', v: Math.round(placeHp(S.home) * 90 * (0.7 + S.q * 0.12) / 1e3) * 1e3, where: S.home.city };
  else S.famHouse = { type: 'rent', v: 0, where: S.home.city };
}
// 出生时家里的钱：积蓄和欠款分开记。参数按以下锚点校准（research/household_wealth.json）：
// · 金融资产中位数：CHFS 2011 城镇 16,500 元、农村 3,000 元，按收入增长折算到现在约城镇 4.6 万、农村 8,500 元
// · 有负债的家庭：CHFS 2011 城镇 35%、农村 40%；农村民间借贷 43.8%（2013）；城镇有房贷 43.4%（人民银行 2019）
// · 负债 ÷ 收入：农村 1.47、城镇 1.25（CHFS 2019）
// save：积蓄约为全家年收入的几倍（中位数，按家境 1–5 档）；debtP：有欠款的概率；debt：欠款约为全家年收入的几倍（中位数）
export const WEALTH0 = {
  rural: { save: [0.015, 0.045, 0.08, 0.13, 0.27], debtP: [0.48, 0.44, 0.4, 0.36, 0.3], debt: [1.35, 1.5, 1.6, 1.75, 1.9], why: ['盖房子', '看病', '办婚事、彩礼', '做生意'] },
  urban: { save: [0.04, 0.1, 0.21, 0.38, 0.77], debtP: [0.3, 0.4, 0.45, 0.5, 0.45], debt: [1.0, 1.4, 1.7, 2.0, 2.2], why: ['房贷', '房贷', '车贷和消费贷', '做生意'] },
};
export const DEBT_CAP = { 车贷和消费贷: 15e4, 看病: 40e4, '办婚事、彩礼': 35e4, 盖房子: 60e4 };
export function famWealthInit() {
  const W = WEALTH0[S.rural ? 'rural' : 'urban'], q = S.q - 1;
  const hhInc = famIncome() * (S.famSize || 3 + S.fam.sibs.length);
  const save = hhInc * W.save[q] * fexp(gauss(0, 1.0)); // 积蓄分布很偏：少数家庭存得很多
  let debt = 0;
  if (chance(W.debtP[q])) {
    debt = hhInc * W.debt[q] * fexp(gauss(0, 0.6));
    S.famDebtWhy = pick(W.why);
    // 租房的家庭没有房贷
    if (S.famDebtWhy === '房贷' && (!S.famHouse || S.famHouse.type !== 'own')) S.famDebtWhy = '车贷和消费贷';
    // 各类借款的上限（估计）：车贷和消费贷十几万，看病几十万，彩礼和办婚事几十万，农村盖房几十万；房贷、做生意不设上限
    const cap = DEBT_CAP[S.famDebtWhy];
    if (cap) debt = Math.min(debt, cap * (0.6 + 0.4 * rnd()));
  }
  S.famMoney = Math.round(save / 100) * 100;
  S.famDebt = S.famDebt0 = Math.round(debt / 100) * 100;
  // 房贷还剩 10–25 年；其他借款（盖房、看病、亲戚借款）用家里每年省下的钱还，年限按欠款和收入估算（只用于显示，每年重算）
  S.famDebtYears = !debt ? 0 : S.famDebtWhy === '房贷' ? ri(10, 25) : Math.min(99, Math.ceil(debt / Math.max(1, (parentIncome('mom') + parentIncome('dad')) * FAM_REPAY[S.rural ? 'rural' : 'urban'][q])));
}
export const FAM_HOUSE_N = { self: '农村自建房', own: '自有住房', rent: '租房住', gone: '已由子女继承' };
// ===== 父母离婚以后的「家里」 =====
// 你跟着的那一位（events.ts 的 parentsDivorce 记下；Ta 去世后 family.ts 的 parentGone 换成另一位）；没离婚是 null
export const custodian = (): 'mom' | 'dad' | null => S.flags.parDiv && S.flags.parDivWith ? S.flags.parDivWith : null;
/** 「家里」算哪几位父母：没离婚是两位；离婚以后只算你跟着的那一位，另一位另过、只给抚养费 */
export const homeParents = (): ('mom' | 'dad')[] => { const w = custodian(); return w ? [w] : ['mom', 'dad']; };
/** 跟你一起过日子的父母怎么称呼：离了婚、两人都在世的，是你跟着的那一位（原来离了婚还写「爸妈在旁边翻译」「爸妈一笔一笔记在礼簿上」）；否则同 parentsWord */
export const homeWord = () => { const w = custodian(); return w && bothParents() ? (w === 'dad' ? '爸爸' : '妈妈') : parentsWord(); };
/** 不跟你过的那一位每年给的抚养费：未满 18 岁的孩子（你和弟弟妹妹都跟着同一位）每人按 Ta 到手收入的两成（family.ts 的 supportOf） */
export function childSupport() {
  const w = custodian(); if (!w) return 0;
  const o = w === 'mom' ? 'dad' : 'mom';
  if (!S.fam[o].alive) return 0;
  const n = (S.age < 18 ? 1 : 0) + S.fam.sibs.filter(s => s.alive && s.age < 18).length;
  return supportOf(parentIncome(o) / 12, n) * 12;
}
/** 家里一年的收入（到手）：父母的工资或养老金；离婚以后是你跟着的那一位的，加上另一位给的抚养费 */
export const homeIncome = () => homeParents().reduce((t, w) => t + parentIncome(w), 0) + childSupport();
/** 父母离婚分家：存款和欠款一人一半，房贷跟着房子；房子留给带孩子的一方（估计，法院多这样判）；原来全职在家的出去找工作。返回出去工作的那一位 */
export function divorceSplit(): 'mom' | 'dad' | null {
  if (S.famMoney > 0) S.famMoney /= 2;
  if (S.famDebt > 0 && S.famDebtWhy !== '房贷') S.famDebt /= 2;
  let went: 'mom' | 'dad' | null = null;
  for (const w of ['mom', 'dad'] as const) {
    const p = S.fam[w];
    if (!p.alive || p.jk !== 'home' || parentRetired(p, w === 'dad')) continue;
    let jk; do jk = pickParentJob(p.edu, S.rural, w === 'mom'); while (jk === 'home');
    setParentJob(p, jk); went = w;
  }
  return went;
}
// 父母家庭当下的人均可支配收入：家里的收入 ÷ 家里还靠这份收入生活的人数
export const parentsPerCap = () => { const f = S.fam, n = homeParents().filter(w => f[w].alive).length + (S.indep === false ? 1 + f.sibs.filter(x => x.alive && x.age < 18).length : 0); return n ? homeIncome() / n : 0; };
// 出生时的家庭人均可支配收入：由父母收入算出（familyIncomeInit）
export const famIncome = () => S.famPC != null ? S.famPC : QUINT[S.rural ? "rural" : "urban"][S.q - 1];
// 父母能帮多少：家里实际攒下的钱，最多拿出六成
export const parentsHelp = () => (S.fam.mom.alive || S.fam.dad.alive) ? Math.max(0, (S.famMoney || 0) * 0.6) : 0;
export const PEDU = {
  rural: { 1: 0.07, 2: 0.5, 3: 0.12, 4: 0.12, 5: 0.12, 6: 0.06, 7: 0.01 },
  urban: { 1: 0.02, 2: 0.22, 3: 0.14, 4: 0.12, 5: 0.22, 6: 0.24, 7: 0.04 },
};
// 校准系数：使出生时城镇、农村家庭人均可支配收入的中位数对上统计局 2025 年数据（城镇 51,115 元、农村 20,711 元）。
// 农村母亲外出务工的少了（MOM_OUT），农村 0.715 → 0.76；改用真实的五险和个税（原来一律 × 0.9）以后，城镇 1.08 → 1.10、农村 0.76 → 0.73。
// 工资对齐统计局以后（个人系数、工龄系数的平均从约 1.4 降到约 1，DATA.md「工资」），城镇 1.10 → 1.47、农村 0.73 → 1.0（npm run calib -- par：中位数 51,025 / 20,790）。
// 大于 1 的部分代表父母工资以外的收入：城镇居民可支配收入里工资性收入约占六成，其余是经营、财产（房租、利息）和转移收入（同住老人的养老金另算），
// 父母一代兼职、奖金、工时长的也在里面
export const PARENT_K = { urban: 1.47, rural: 1.0 };

export function pickParentEdu(rural, pid) {
  const base = PEDU[rural ? 'rural' : 'urban'], hi = (PBY[pid].eduHi || EDU_NAT) / EDU_NAT;
  return +wpick(Object.entries(base).map(([e, w]) => [e, +e >= 5 ? w * hi : w]));
}
// 农村母亲自己外出务工的权重（初中及以下、高中 / 中专）：原来和父亲一样（5、3），加上「丈夫外出、妻子跟着去」，
// 母亲外出的比父亲还多（42% 对 29%），一方外出的留守儿童里 73% 是只有妈妈在外。2010 年普查：农村留守儿童里父母都外出 46.7%、
// 只有父亲外出 36.4%、只有母亲外出 16.9%（段成荣等，《人口学刊》2013），即一方外出的里只有母亲的约 32%。
// 调成 0.7、0.5 以后：一方外出里只有妈妈的 33%，父母都外出占留守的 46%；母亲外出 24%、父亲 29%（npm run calib -- par）
export const MOM_OUT = [0.7, 0.5];
export function pickParentJob(edu, rural, female) {
  if (female && chance(rural ? 0.18 : 0.12)) return 'home';
  if (rural) {
    if (edu <= 2) return wpick({ migrant: female ? MOM_OUT[0] : 5, farmer: 3, build: female ? 0.3 : 2, factory: 1.5, shop: 1, driver: female ? 0 : 0.8 });
    if (edu <= 4) return wpick({ migrant: female ? MOM_OUT[1] : 3, factory: 2, skilled: 1.5, shop: 1.5, sales: 1, farmer: 1, driver: female ? 0 : 1 });
    return wpick({ clerk: 3, teacher: 1.5, nurse: female ? 1.5 : 0.2, sales: 1.5, civil: 1, skilled: 1, migrant: 1 });
  }
  if (edu <= 2) return wpick({ factory: 3, rider: female ? 0.3 : 2, driver: female ? 0.2 : 1.5, shop: 2, sales: 1.5, build: female ? 0 : 1 });
  if (edu <= 4) return wpick({ sales: 2.5, clerk: 2, skilled: 2, factory: 1.5, shop: 1.5, nurse: female ? 1.2 : 0.1, driver: female ? 0 : 1, rider: female ? 0.2 : 1 });
  return wpick({ clerk: 4, engineer: female ? 1 : 2, teacher: 1.5, sales: 1.5, civil: 1, doctor: 0.5, nurse: female ? 1 : 0.1, tech: 0.8, boss: 0.6 });
}
export const parentJobName = (jk, rural) => jk === 'migrant' ? '外出务工' : jk === 'farmer' ? '务农' : jk === 'home' ? (rural ? '在家务农带孩子' : '全职在家') : JOBS[jk].n;
export function setParentJob(p, jk) { p.jk = jk; p.job = parentJobName(jk, S.rural); }

export function makeParent(sex, age, rural, pid) {
  const edu = pickParentEdu(rural, pid);
  const p: any = { sex, age, edu, alive: true, startAge: edu >= 7 ? 25 : edu >= 6 ? 22 : edu >= 5 ? 21 : edu >= 3 ? 18 : 16 };
  setParentJob(p, pickParentJob(edu, rural, sex === 'F'));
  // 个人差异（均值为 1）：父母一代的差异放大一些，包含工时、奖金、兼职等（估计）。学历溢价按做的那一行算（wageOf 里的 eduRel）
  p.k = luckK(PARENT_SD);
  return p;
}
// 父母在哪里挣钱：外出务工在打工城市（省会、沿海大城市为主）；农村家庭里有单位工作的，在本地级市的城区；其余在家里所在地
export function parentWorkLoc(p) {
  if (p.jk === 'migrant') {
    // 随迁：父母在你出生时所在的城市打工（第一次调用在出生时，记下那座城市；之后你搬走、回老家中考，他们不跟着变）
    if (S.flags.mig) return p.wloc || (p.wloc = { ...S.loc });
    // 夫妻都在外打工时，一般在同一座城市
    const o = p === S.fam.dad ? S.fam.mom : S.fam.dad;
    return p.wloc || (p.wloc = o.jk === 'migrant' && o.wloc ? o.wloc : migrantCity());
  }
  if (S.rural && p.jk !== 'farmer' && p.jk !== 'home') return p.wloc || (p.wloc = cityLoc(S.home.p, S.home.city));
  return S.home;
}
export const PARENT_SD = 0.65;
// 工龄系数：和你本人同一条曲线（career.ts 的 expCurve），按参加工作以来的年数算
export const workExpK = p => expCurve(Math.max(0, p.age - p.startAge), p.age, p.jk);
/** 父母、对象的个人系数：学历溢价（比这一行一般人的学历高还是低，和你本人同一张表）× 个人差异 */
export const personK = p => (p.jk && JOBS[p.jk] && JOBS[p.jk].m ? eduRel(p.edu, p.jk) : 1) * p.k;
// 一个人在职时的年收入：工资基数 × 职业系数 × 个人系数 × 工龄系数 × 校准系数（父母、对象和你本人用同一套公式）
export function wageOf(p, L, K = 1) {
  const J = JOBS[p.jk];
  if (!J || !J.m || !p.alive) return 0;
  return wageBase(L) * J.m * personK(p) * workExpK(p) * K;
}
export const parentWage = p => wageOf(p, parentWorkLoc(p), PARENT_K[S.rural ? 'rural' : 'urban']);
// 家境：父母到手的收入 ÷ 家庭人口，落在城镇或农村收入五等份的哪一档（档与档之间取相邻两组平均数的几何中点）
export function quintOf(pc, rural) {
  const Q = QUINT[rural ? 'rural' : 'urban'];
  let q = 1;
  for (let i = 0; i < 4; i++) if (pc > Math.sqrt(Q[i] * Q[i + 1])) q = i + 2;
  return q;
}
// 同住的老人：农村大多和爷爷奶奶住在一起（估计约七成），城镇少一些（约两成）；老人有一点养老金或务农收入
export function familyIncomeInit() {
  const f = S.fam;
  f.gp = chance(S.rural ? 0.7 : 0.2) ? 2 : 0;
  S.famSize = 3 + f.sibs.length + f.gp;
  const gpInc = f.gp ? f.gp * (S.rural ? (PBY[S.home.p].penR || 2950) * 1.5 : (PBY[S.home.p].penE || 45903) * 0.6) : 0;
  const dad = parentPay('dad').net, mom = parentPay('mom').net;
  S.famPCParts = [dad, mom, gpInc];
  S.famPC = (dad + mom + gpInc) / S.famSize;
  S.q = quintOf(S.famPC, S.rural);
}
