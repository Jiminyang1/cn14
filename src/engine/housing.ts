// 住房公积金与房贷：账户缴存、商业贷款 / 公积金贷款 / 组合贷、按月等额本息还款、提前还款、断供。
// 规则参数集中在 LOAN_RULES；来源见 research/housing_loans.json。

import { houseDoc, markDoc } from './docs';
import { fexp, fpow } from './fmath';
import { PBY } from './data';
import { S } from './state';
import { log, noteMoney, nth } from './journal';
import { chance, gauss } from './rng';
import { awayFromHome, cityLoc, homeCounty, hpCounty, placeHp, placeInc } from './place';
import { isWorking, retireAge } from './career';
import { parentsHelp, parentsWord } from './parents';
import { wan } from './format';
import { MONTHS } from './monthly';
import { matePay, myPay, wageRate } from './finance';
import { changeMoney, liquidBalance } from './accounts';

declare module './types' {
  interface Flags { inlawHelped?: number } // 买房时亲家已经出过钱了（只出一次）
  interface House { m2?: number }  // 面积：没写的是 90 平米，换过大房子的是 UP_M2
  interface Loan { mo?: number }   // 还剩几个月（loanMonth）
  interface Life {
    hpK?: number;  // 这一年房价每月的涨跌倍数（houseMonth）
    hpfPt?: number; // 公积金余额 S.hpf 里配偶缴的那一份（hpfMonth）：你退休时只提你自己的，配偶的等配偶退休再提
  }
}

// 回老家买房：北京、上海、天津没有“县城”，按那座城市本身的房价算；其他地方按县城房价
export function hometownHouse() {
  const muni = ['BJ', 'SH', 'TJ'].includes(S.home.p);
  const per = muni ? placeHp(cityLoc(S.home.p, PBY[S.home.p].cities[0])) : hpCounty(PBY[S.home.p]);
  return { price: Math.round(per * 90 / 1e4) * 1e4, where: muni ? `回${S.home.city}买一套` : '在老家县城买一套', city: muni ? S.home.city : homeCounty() };
}
export const LOAN_RULES = {
  comRate: 0.031,              // 商业贷款：新发放个人住房贷款加权平均利率约 3.1%（5 年期 LPR 3.5%）
  hpfRate: 0.026,              // 公积金贷款：首套 5 年以上 2.6%（2025-05 起）
  hpfDeposit: 0.015,           // 公积金账户存款利率 1.5%
  downCom: 0.15,               // 商贷最低首付 15%（2024-09 起）
  downHpf: 0.2,                // 公积金贷款首付按 20%（各地不一）
  hpfMinYears: 1,              // 多数城市要求连续缴存 6–12 个月
  balanceMult: 15,             // 可贷额度 ≈ 账户余额 × 倍数（只有少数城市核实，粗略）
  comMaxAge: 70,               // 商贷：借款人年龄 + 年限 ≤ 70
  comMaxTerm: 40,              // 商贷最长 40 年（2026-08-28 人民银行、金融监管总局新规，原来 30 年；公积金贷款仍是 30 年）
  hpfAgeOverRetire: 5,         // 公积金贷款：还到退休后 5 年，一般不超过 68 岁
  hpfMaxAge: 68,
  maxTerm: 30,                 // 公积金贷款最长 30 年
  dti: 0.5,                    // 月供不超过月收入的 50%（全部负债不超过 60%）
  // 公积金贷款最高额度（元）：single 个人，couple 夫妻都缴存；kids 多孩家庭上浮比例
  caps: {
    北京: { single: 1200000, couple: 2400000, kids: 400000 },
    上海: { single: 1200000, couple: 2400000, kidsK: 1.2 },
    深圳: { single: 700000, couple: 1300000, kidsK: 1.7 },
    广州: { single: 1000000, couple: 2000000, kidsK: 1.5 },
    杭州: { single: 900000, couple: 1800000, kidsK: 1.5 },
    成都: { single: 800000, couple: 1200000 },
    武汉: { single: 1200000, couple: 1500000 },
    西安: { single: 900000, couple: 1200000, kidsK: 1.2 },
    南宁: { single: 900000, couple: 900000 },
    郑州: { single: 1200000, couple: 1200000, kidsK: 1.2 },
    济南: { single: 900000, couple: 1300000 },
  },
  capCapital: { single: 800000, couple: 1200000 },  // 其他省会（按已核实省会的中间水平估计）
  capTypical: { single: 500000, couple: 800000 },   // 普通地级市、县城（参考广东地级市）
  rentDraw: 0.6,               // 租房提取：每年可取房租的一部分
  forecloseK: 0.74,            // 法拍成交价约为评估价的 74%（2025 年约 11.3 万套住宅法拍成交）
};

// 哪些工作有公积金：[有公积金的概率, 单位和个人各自的缴存比例]
// 公积金覆盖：2024 年实缴职工 1.76 亿，约占城镇就业的 37%（各职业的比例为估计，按总覆盖率校准）
export const HPF_JOB = {
  civil: [1, 0.12], teacher: [0.98, 0.12], doctor: [0.98, 0.12], nurse: [0.9, 0.1],
  tech: [0.9, 0.12], engineer: [0.7, 0.08], clerk: [0.45, 0.07], sales: [0.25, 0.05],
  skilled: [0.35, 0.05], factory: [0.2, 0.05], migrant: [0.04, 0.05], build: [0.02, 0.05],
  boss: [0.15, 0.05], shop: [0, 0], rider: [0, 0], driver: [0, 0], farmer: [0, 0],
};
export function hpfStart(job) {
  const r = HPF_JOB[job];
  const on = !!r && chance(r[0]);
  if (!on) {
    S.hpfOn = false; S.hpfY = 0; return;
  }
  if (!S.hpfOn) S.hpfY = 0; // 断缴后重新计算连续缴存年数（封存、续上都不写进时间线，见 career.ts 的 quitJob）
  S.hpfOn = true; S.hpfRate = r[1];
}

// 等额本息：每年还款额（按月计算后 ×12）
export function annualPay(principal, rate, years) {
  if (principal <= 0 || years <= 0) return 0;
  if (rate === 0) return principal / years;
  const r = rate / 12, n = years * 12;
  return principal * r / (1 - fpow(1 + r, -n)) * 12;
}
export const totalInterest = (principal, rate, years) => annualPay(principal, rate, years) * years - principal;
/** 每年还 payY、等额本息，最多能贷多少（annualPay 反过来算） */
export function loanFor(payY, rate, years) {
  if (payY <= 0 || years <= 0) return 0;
  if (rate === 0) return payY * years;
  const r = rate / 12, n = years * 12;
  return payY / 12 * (1 - fpow(1 + r, -n)) / r;
}

export function hpfCap(L, couple) {
  const c = LOAN_RULES.caps[L.city] || (L.kind === 'capital' || L.kind === 'big' ? LOAN_RULES.capCapital : LOAN_RULES.capTypical);
  const base = couple ? c.couple : c.single;
  const multi = S.fam.kids.filter(k => k.alive).length >= 2;
  return multi ? (c.kids ? base + c.kids : base * (c.kidsK || 1)) : base;
}
export const partnerHpf = () => !!(S.fam.married && S.fam.partner && S.fam.partner.alive && S.fam.partner.hpf);
// 买房审核看的家庭年收入（到手：银行看的是实际到手的钱、工资流水）：你在上班时按工资（wageRate，不含个体户、销售这一年的收入运气，
// 免得在运气特别好的一年批下还不起的贷款）扣掉五险一金、个税，否则按现在的收入（养老金、失业保险金），加上配偶到手的钱
export const hhIncome = () => {
  const mine = isWorking() ? myPay(wageRate()) : null, mate = S.fam.married && S.fam.partner && S.fam.partner.alive ? S.fam.partner : null;
  return (mine ? mine.net : S.net || 0) + (mate ? matePay(mate, mine ? mine.gross : 0).net : 0);
};

// 亲家帮的钱：结了婚，买房是两个人的事，对方爸妈也会出一份（只出一次）。
// 按对方的家境和这里的收入水平估：家境 1–5 分别约当地人均年收入的 0、0.5、1.5、3、6 倍；男方家里多出一些、女方家里少一些（估计）。
// 对方 60 岁以后不再算（爸妈多半不在了，或者没有余力了）
const INLAW_K = [0, 0, 0.5, 1.5, 3, 6];
export const mate = () => S.fam.married && S.fam.partner && S.fam.partner.alive ? S.fam.partner : null;
export const inlawHelp = () => {
  const p = mate();
  if (!p || p.age >= 60 || S.flags.inlawHelped) return 0;
  const x = Math.round(placeInc() * INLAW_K[p.q] * (p.sex === 'M' ? 1.3 : 0.7) / 1e3) * 1e3;
  return x >= 1e4 ? x : 0;
};
// 买房时爸妈帮的钱：不到一万块的不算（拿一两千块出来帮着付首付，读着不像回事）。
// 最多拿出老家十五年的人均收入（估计）：自己还要养老，别的孩子也要帮。原来是存款的六成，济南农村打了一辈子工的爸妈给了八十多万首付
export const HELP_CAP_K = 15;
export const houseHelp = () => { const x = Math.min(parentsHelp(), Math.round(placeInc(S.home) * HELP_CAP_K / 1e3) * 1e3); return x >= 1e4 ? x : 0; };

// 给一套房算出几种贷款方案。extra：除了手上的钱，还能拿来付首付的（换房时卖旧房到手的钱）；help：算不算两边爸妈帮的钱（换房时不算）
export function loanPlans(price, L, extra = 0, help = true) {
  const R = LOAN_RULES, inc = hhIncome(), cash = liquidBalance() + extra + (help ? houseHelp() + inlawHelp() : 0) + (S.hpf || 0); // 有欠款时先抵扣
  const comYears = Math.max(5, Math.min(R.comMaxTerm, R.comMaxAge - S.age));
  const hpfYears = Math.max(5, Math.min(R.maxTerm, retireAge() + R.hpfAgeOverRetire - S.age, R.hpfMaxAge - S.age));
  const plans = [];
  const mk = (kind, label, down, parts) => {
    const pay = parts.reduce((t, p) => t + annualPay(p.bal, p.rate, p.years), 0);
    const interest = parts.reduce((t, p) => t + totalInterest(p.bal, p.rate, p.years), 0);
    const why = S.debt > 0 ? '先处理现有欠款，再申请房贷' : pay > inc * R.dti ? `月供${wan(pay / 12)}，超过家庭收入的一半，银行不批` : cash < down ? `首付${wan(down)}，${help ? '加上两边爸妈帮忙和公积金' : '加上卖房的钱和公积金'}也凑不齐` : '';
    plans.push({ kind, label, down, parts, pay, interest, off: !!why, why });
  };
  // 纯商贷
  // 首付：手上的钱留出半年收入应急，其余尽量多付（一般不超过五成），月供就少一些。
  // 五成首付的月供还是超过收入一半、手上的钱又够多付的（年纪大了贷款年限短、继承了一大笔钱），就多付，付到月供批得下来为止（最多九成）。
  // 原来一律封顶五成：存款一百九十多万、在杭州租房的人，银行一直不批，对方家里说了没房不能结婚，买房也从没弹出来过
  const spare = Math.max(0, cash - placeInc() * 0.5);
  const downOf = (min, rate, years) => {
    const d = Math.max(price * min, Math.min(price * 0.5, spare));
    const fit = Math.min(price * 0.9, price - loanFor(inc * R.dti, rate, years) * 0.99); // 留一点余量，免得刚好压线又被拒
    return fit > d && spare >= fit ? fit : d;
  };
  const comDown = downOf(R.downCom, R.comRate, comYears);
  mk('com', '商业贷款', comDown, [{ kind: 'com', bal: price - comDown, rate: R.comRate, years: comYears }]);
  // 公积金：需要连续缴存满一定年限
  if (S.hpfOn && (S.hpfY || 0) >= R.hpfMinYears) {
    const need = price - downOf(R.downHpf, R.hpfRate, hpfYears);
    const cap = Math.min(hpfCap(L, partnerHpf()), (S.hpf || 0) * R.balanceMult);
    if (cap >= need) mk('hpf', '公积金贷款', price - need, [{ kind: 'hpf', bal: need, rate: R.hpfRate, years: hpfYears }]);
    else if (cap > 0) mk('combo', '组合贷（公积金＋商贷）', price - need, [
      { kind: 'hpf', bal: cap, rate: R.hpfRate, years: hpfYears },
      { kind: 'com', bal: need - cap, rate: R.comRate, years: comYears },
    ]);
  }
  return plans;
}
export const planSub = p => p.off ? p.why : `首付${wan(p.down)}，月供约${wan(p.pay / 12)}，${p.parts[0].years}年共付利息约${wan(p.interest)}`;
export const bestPlan = plans => plans.filter(p => !p.off).sort((a, b) => a.pay - b.pay)[0] || null;

// ===== 买房的两个去处 =====
// 在这里（工作的城市）买，或者回老家县城买（北京、上海、天津的回那座城市）。抉择 house 和「行动」里的买房（plans/house.ts）共用。
// 确定的，不消耗随机数、不改状态：界面上也会算
export const badCredit = () => S.flags.badCredit != null && S.age - S.flags.badCredit < 5;
const MUNI = ['BJ', 'SH', 'TJ'];
export function houseHere() {
  const price = Math.round(placeHp() * 90 / 1e4) * 1e4, plans = loanPlans(price, S.loc);
  return { price, L: S.loc, plans, plan: badCredit() ? null : bestPlan(plans) };
}
/** 回老家买：人不在老家才有（老家在直辖市、人也在那座直辖市的没有） */
export function houseHome() {
  if (!awayFromHome() || (S.loc.p === S.home.p && MUNI.includes(S.home.p))) return null;
  const H = hometownHouse();
  const L = MUNI.includes(S.home.p) ? cityLoc(S.home.p, PBY[S.home.p].cities[0]) : { p: S.home.p, city: H.city, kind: 'city' as const };
  const plans = loanPlans(H.price, L);
  return { price: H.price, L, plans, plan: badCredit() ? null : bestPlan(plans), where: H.where };
}
/** 首付里要从自己存款出的那一部分（先用公积金、爸妈和亲家给的） */
export const ownDown = plan => Math.max(0, plan.down - (S.hpf || 0) - houseHelp() - inlawHelp());
/** 买下，返回时间线上的那一句。away：回老家买的，平时空着 */
export function buyNow(price, L, plan, away = false) {
  const pt = mate(), we = pt ? '你们' : '';
  const r = buyHouse(price, L, plan);
  const f = [r.fromHpf ? `${wan(r.fromHpf)}是公积金` : '', r.help ? `${wan(r.help)}是${parentsWord() || '爸妈'}给的` : '', r.inlaw && pt ? `${wan(r.inlaw)}是${pt.name}家里给的` : ''].filter(Boolean);
  const fs = f.length ? `首付里${f.join('，')}。` : '';
  // 老家的房子断供、卖掉以后又买了一回的，第二回写「又」（不然一生里一字不差读到两遍）
  if (away) return nth('houseAway') > 1 ? `${we}又在${L.city}买了一套房（${plan.label}），还是平时空着。${fs}` : `${we}在${L.city}买了一套房（${plan.label}）。平时空着，过年回去住几天。${fs}`;
  return `${we}在${L.city}买了房，${plan.parts.map(p => `${p.kind === 'hpf' ? '公积金贷款' : '商业贷款'}${wan(p.bal)}`).join('、')}，${plan.parts[0].years}年还清。${fs}${pt ? '房产证上写了两个人的名字。' : ''}`;
}

// ===== 提前还房贷 =====
/** 先还利率高的那一笔。dry：只算还完以后每年的月供合计，不动账（界面上也会算） */
export function prepayLoans(x: number, dry = false) {
  const ls = (S.loans || []).map(l => dry ? { ...l } : l).sort((a, b) => b.rate - a.rate);
  let left = x;
  for (const l of ls) { const y = Math.min(l.bal, left); l.bal -= y; left -= y; l.pay = annualPay(l.bal, l.rate, l.mo != null ? l.mo / 12 : l.years); }
  const keep = ls.filter(l => l.bal > 1);
  if (!dry) { changeMoney(-x); S.loans = keep; if (!keep.length) markDoc('house', '已解押', 'green'); }
  return keep.reduce((t, l) => t + l.pay, 0);
}

// 买下：首付先用公积金余额，再用爸妈的钱、亲家的钱，最后是自己（结了婚就是你们俩）的存款（不够时就是欠亲戚的钱）。
// withHelp：换房时爸妈、亲家不再出钱；m2：面积
export function buyHouse(price, L, plan, withHelp = true, m2 = 90) {
  let down = plan.down;
  const fromHpf = Math.min(S.hpf || 0, down); hpfSpend(fromHpf); down -= fromHpf;
  const help = withHelp ? Math.min(houseHelp(), down) : 0; down -= help; S.famMoney -= help;
  const inlaw = withHelp ? Math.min(inlawHelp(), down) : 0; down -= inlaw; if (inlaw > 0) S.flags.inlawHelped = 1;
  changeMoney(-down);
  S.house = { city: L.city, p: L.p, v: price, paid: price, at: S.age, ...(m2 !== 90 ? { m2 } : {}) };
  S.loans = plan.parts.map(p => ({ ...p, pay: annualPay(p.bal, p.rate, p.years) }));
  houseDoc(L, price, plan.parts, m2);
  return { fromHpf, help, inlaw };
}

// ===== 换房 =====
// 卖掉现在的房子，在工作的城市买一套：住了几年、孩子大了，90 平米换 UP_M2 平米的（改善型住房，估计：2024 年二手房成交里改善型约占四成）；
// 房子在老家县城、人在外面工作的，卖了老家的房子，在这里买一套 90 平米的（原来有了一套房就再也买不了，在大城市租一辈子房、存款越攒越多）。
// 卖旧房按估值的 95% 到手，先还清旧房贷；新房的首付先用卖房的钱，再用公积金和存款，爸妈、亲家不再出钱；月供从头算。
// 「行动」里的换房（plans/house.ts）用。确定的，不消耗随机数、不改状态：界面上也会算
export const UP_M2 = 120;
export function houseUp(m2 = UP_M2) {
  const price = Math.round(placeHp() * m2 / 1e4) * 1e4, sold = S.house ? S.house.v * 0.95 : 0, net = sold - loanBal();
  const plans = loanPlans(price, S.loc, net, false);
  return { price, sold, net, m2, L: S.loc, plans, plan: badCredit() ? null : bestPlan(plans) };
}
/** 房子在哪，写进句子里：老家县城的房子地名是「某省老家的县城」，说成「老家县城」（「卖了河南老家的县城的房子」读着别扭） */
export const houseAt = (city: string) => city === homeCounty() ? '老家县城' : city;
/** 换房要从存款里另外拿出的钱（卖房到手的钱和公积金不够首付的部分） */
export const upOwnDown = (O: ReturnType<typeof houseUp>, plan = O.plan) => plan ? Math.max(0, plan.down - (S.hpf || 0) - O.net) : 0;
/** 卖掉旧房、买下新房，返回时间线上的一句 */
export function upsize(O: ReturnType<typeof houseUp>) {
  const old = S.house, years = S.age - old.at, pt = mate(), we = pt ? '你们' : '', here = old.city === O.L.city;
  sellHouse(0.95);
  buyHouse(O.price, O.L, O.plan, false, O.m2);
  const loans = O.plan.parts.map(p => `${p.kind === 'hpf' ? '公积金贷款' : '商业贷款'}${wan(p.bal)}`).join('、');
  const sold = here ? `把住了${years}年的房子卖了` : `把${houseAt(old.city)}的房子卖了`;
  return `${we}${sold}，到手${wan(O.sold)}，在${O.L.city}${here ? '换' : '买'}了一套${O.m2}平米的，${loans}，${O.plan.parts[0].years}年还清。`;
}

// ===== 每月结算 =====
// 按月累计的年数（公积金连续缴存年数、养老保险缴费年数）：每次加一个月，落在 1/12 的整数倍上，
// 免得 12 个 1/12 加起来差一点不到 1（交满 15 年的判断就会差一个月）
export const plusMonth = (y = 0) => Math.round((y + 1 / MONTHS) * MONTHS) / MONTHS;
// 公积金账户的年利率换算成每月
const HPF_DEP_M = fpow(1 + LOAN_RULES.hpfDeposit, 1 / MONTHS);
// own：这个月你个人缴的部分（这个月月底在缴公积金的单位上班才有），mate：配偶个人缴的部分（配偶没退休、单位交公积金时才有，比例按配偶的职业，见 HPF_JOB）。
// 两份都已经从到手的工资里扣掉了（finance.ts 的 myPay / matePay），这里只记进家庭的公积金账户，单位再缴同样多
export function hpfMonth(own = 0, working = isWorking(), mate = 0) {
  if (S.hpf) S.hpf *= HPF_DEP_M;
  if (S.hpfPt) S.hpfPt *= HPF_DEP_M;
  if (own > 0 && S.hpfOn) S.hpfY = plusMonth(S.hpfY);
  if (!working && S.job !== 'student') S.hpfOn = false;
  S.hpf = (S.hpf || 0) + (own + mate) * 2;
  if (mate > 0) S.hpfPt = (S.hpfPt || 0) + mate * 2;
  hpfMateMonth();
  // 你已经退休（退休时已销户提取，见 career.ts 的 retire）：账户里不是配偶的那一点（退休那个月以后的利息之类）也提出来。配偶的那一份见 hpfMateMonth
  const mine = (S.hpf || 0) - (S.hpfPt || 0);
  if (S.job === 'retired' && !(mate > 0) && mine > 0) {
    S.money += mine; S.hpf -= mine;
    noteMoney('提取剩下的公积金', mine);
    if (mine >= 1000) log(`公积金账户里剩下的${wan(mine)}提取了出来，转进了存款。`, 'ev');
  }
}
export function loanMonth(available = S.money) {
  const result = { cash: 0, hpf: 0, interest: 0, arrears: 0 };
  if (!S.loans?.length) return result;
  for (const loan of S.loans) {
    if (loan.bal <= 0) continue;
    if (loan.mo == null) loan.mo = Math.round(loan.years * MONTHS);
    const interest = loan.bal * loan.rate / MONTHS;
    const owed = loan.bal + interest;
    const due = loan.mo > 1 ? Math.min(owed, loan.pay / MONTHS + (loan.arrears || 0)) : owed;
    const fromHpf = Math.min(S.hpf || 0, due);
    const fromCash = Math.min(Math.max(0, available - result.cash), due - fromHpf);
    const paid = fromHpf + fromCash;
    hpfSpend(fromHpf);
    loan.bal = Math.max(0, owed - paid);
    loan.arrears = Math.max(0, due - paid);
    loan.mo = Math.max(0, loan.mo - 1); loan.years = Math.ceil(loan.mo / MONTHS);
    result.cash += fromCash; result.hpf += fromHpf; result.interest += interest; result.arrears += loan.arrears;
  }
  S.loans = S.loans.filter(loan => loan.bal > 0.01);
  if (!S.loans.length) { log('房贷终于还完了。', 'good'); markDoc('house', '已解押', 'green'); }
  return result;
}
// 租房提取：没有在这座城市买房的人，可以取出一部分公积金付房租（rent 是这个月的房租）
export function rentDraw(rent) {
  if (!S.hpf || rent <= 0) return 0;
  const x = Math.min(S.hpf, rent * LOAN_RULES.rentDraw);
  hpfSpend(x);
  return x;
}
/** 从家里的公积金里用掉 x（首付、月供、房租）：两个人的按各自的余额一起出，配偶那一份跟着少 */
export function hpfSpend(x: number) {
  if (!(x > 0)) return;
  const h = S.hpf || 0;
  if (S.hpfPt && h > 0) S.hpfPt = Math.max(0, S.hpfPt * (1 - Math.min(1, x / h)));
  S.hpf = h - x;
}
// 配偶的那一份：配偶退休了，提出来转进存款（和你退休时一样是个手续，写一句平常的话）；离了婚，那一份是 Ta 的，跟着 Ta 走；
// 配偶走了，账户里的钱由家属提取，转进存款
const RESID_OUT = 60;
function hpfMateMonth() {
  const x = S.hpfPt || 0; if (!(x > 0)) return;
  const f = S.fam, p = f.partner, married = f.married && p && p.alive;
  if (married && !p.retired && !(p.age >= RESID_OUT && !p.jk)) return; // 没有工作的配偶到 60 岁也能提
  S.hpfPt = 0;
  if (!married && !(p && !p.alive)) { S.hpf = Math.max(0, (S.hpf || 0) - x); return; }
  S.hpf = Math.max(0, (S.hpf || 0) - x); S.money += x;
  noteMoney(married ? `${p.name}提取公积金` : '提取老伴的公积金', x);
  if (x >= 1000) log(married ? `${p.name}也退休了，公积金销了户，${wan(x)}转进了存款。` : `${p.name}公积金账户里的${wan(x)}，你去办了提取。`, 'ev');
}
// 房价每年随机波动（没有方向性假设）：每年在第 0 个月抽一次这一年的涨跌，摊到 12 个月
export function houseMonth(m: number) {
  if (m === 0) S.hpK = S.house ? fexp(gauss(0, 0.04) / MONTHS) : 1;
  if (S.house && S.hpK) S.house.v *= S.hpK;
}
// 房租（一年）：租金约为房价的 1.8%（估计）。一个人租单间、合租，按 45 平米打六折；成了家、带着孩子的租一套 60 平米的两居室。
// 原来一家人也按单间算，在上海一家三口一年房租两万出头，租房的人家照样攒下几百万（2026-11 改）
export const RENT_YIELD = 0.018;
export const rentY = (hp: number, family: boolean) => hp * RENT_YIELD * (family ? 60 : 45 * 0.6);
export const loanBal = () => (S.loans || []).reduce((t, l) => t + l.bal, 0);
/** 房贷还剩几年（几笔里最晚还完的那一笔） */
export const loanYrsLeft = () => Math.max(0, ...(S.loans || []).filter(l => l.bal > 0).map(l => l.years));
export const loanPayY = () => (S.loans || []).reduce((t, l) => t + (l.bal > 0 ? l.pay : 0), 0);
// 断供：房子被法拍，按市价打折卖掉，还不清的部分仍然是欠款
export function foreclose(k = LOAN_RULES.forecloseK) {
  const got = S.house.v * k;
  changeMoney(got - loanBal());
  S.loans = []; S.house = null; S.flags.badCredit = S.age; S.flags.heldOn = 0; markDoc('house', '法拍', 'red');
  return got;
}
export function sellHouse(k = 0.95) {
  const got = S.house.v * k;
  changeMoney(got - loanBal());
  S.loans = []; S.house = null; S.flags.heldOn = 0; markDoc('house', '已出售');
  return got;
}

export const loanArrears = () => (S.loans || []).reduce((total, loan) => total + (loan.arrears || 0), 0);
export const inheritedValue = () => (S.inheritedHomes || []).reduce((total, home) => total + home.v, 0);
// 理财和基金（plans/invest.ts 的 S.inv）不是现金，但算净资产
export const netWorth = () => liquidBalance() + (S.hpf || 0) + (S.inv ? S.inv.w + S.inv.f : 0) + (S.house?.v || 0) + inheritedValue() - loanBal();
export function sellInherited(index: number) {
  const home = S.inheritedHomes?.[index];
  if (!home) return 0;
  const proceeds = home.v * 0.95;
  changeMoney(proceeds);
  S.inheritedHomes.splice(index, 1);
  return proceeds;
}
