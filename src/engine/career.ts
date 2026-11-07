// 职业：收入公式、找工作、毕业去向、退休。

import { endJobDoc, jobDoc, retireDoc, retirePension } from './docs';
import { fexp, fpow } from './fmath';
import { PBY } from './data';
import { S } from './state';
import { log, logLater, major, noteMoney, nth, nthOf, seedRoll, seedSay } from './journal';
import { wan } from './format';
import { chance, clamp, gauss, wpick } from './rng';
import { eff } from './stats';
import { goIndep } from './finance';
import { awayFromHome, cityLoc, homeCity, homeCounty, migrantCity, moveTo, placeInc, placeName } from './place';
import { hpfStart } from './housing';
import { tierK } from './education';
import { MONTHS, approachPerMonth, calYear } from './monthly';
import { INS_FLEX, socAvg } from './tax';
import { nowM } from './calendar';
import type { Loc } from './types';
import { defOrg, defRole, orgM, orgName, orgOf, roleK } from './org';

declare module './types' {
  interface Flags {
    civilAt?: number; // 最近一次考公务员是出生后第几个月（考试一年一次，见 content/decisions.ts 的 civilretry）
    vocMj?: string;   // 职高学的专业（找工作时对口，见 pickJob）
  }
  interface Life {
    wageK0?: number; // 刚入这一行时的个人工资系数（学识、学历、运气），升职加薪攒下的部分 = wageK ÷ wageK0
    penP?: string;   // 退休时所在的省（养老金按这个省的水平算，界面「怎么算的」用）
    retA?: number;   // 几岁退休（种地的是交了地那年）
  }
}

// ===== 职业 =====
// m（职业系数）：这一行全国的平均税前年收入 ÷ 工资基数（place.ts 的 wageBase，全国城镇居民人均可支配收入 5.65 万附近，按城市收入的 0.7 次方变化；到手的钱见 tax.ts）。
// 个人系数（学历比这一行一般人 ed 高低、学识、个人差异、比同行多涨的部分）和工龄系数平均下来约为 1，所以这一行的平均就是 m × 工资基数。
// 校准（npm run calib -- money 的「按现实的大城市比例重新加权」：模拟里在六个大城市工作的人约占四成五，现实约 15%，估计）使各职业的平均对上下面的目标，
// 出处见 DATA.md「工资」（国家统计局《2025年城镇单位就业人员年平均工资情况》、《2025年农民工监测调查报告》，research/income.json）：
// · 公司职员：规模以上企业办事人员 94,936 元；销售：社会生产服务和生活服务人员 79,857；工厂工人：私营制造业 76,055（生产制造人员 80,739）；
//   技术工人：约 9.5 万（生产制造人员的 1.2 倍，估计）；工程师：专业技术人员 155,491（制造业 151,997），取 15.2 万；
// · 教师：教育业非私营 133,539；公务员：公共管理 119,465；护士：约 11.5 万、医生：约 18 万（卫生业非私营 146,266 含医生、护士、行政，两者为估计）；
// · 程序员：约 25 万（规模以上 IT 企业专业技术人员 275,504，IT 业私营 128,166；按一半在大城市算，估计）；
// · 进城务工：外出农民工 5,774 元/月 × 12；外卖骑手：约 6,500 元/月（美团公布的高频骑手 6,650–9,344 元，全体骑手低一些，估计）；
//   网约车司机：约 6,000 元/月（中国新就业形态研究中心 2025 年调查 7,623 元，扣掉部分油电和车辆成本，估计）；个体户约 6.5 万、小老板约 15 万（估计）；
// · 务农：当地农村人均可支配收入的 1 倍（估计）。建筑工人：农民工建筑业 5,880 元/月，主要是父母一代。
// ed：这一行一般人的学历（EDU_LV 的下标，估计），学历溢价按比 ed 高还是低算（eduRel）
export const JOBS: Record<string, { n: string; m: number; ed?: number; risk?: number; hl?: number; h?: number; v?: number; blue?: number; priv?: number; stable?: number }> = {
  farmer: { n: '务农', m: 1.0, ed: 2, risk: 0, hl: -1, h: 0, blue: 1 },
  migrant: { n: '进城务工', m: 1.06, ed: 2, risk: 0.04, hl: -2, h: -1, blue: 1 },
  factory: { n: '工厂工人', m: 1.11, ed: 2, risk: 0.04, hl: -2, h: -1, blue: 1 },
  build: { n: '建筑工人', m: 1.1, ed: 2, risk: 0.05, hl: -3, h: -1, blue: 1 },
  rider: { n: '外卖骑手', m: 1.46, ed: 3, risk: 0.02, hl: -3, h: -1, blue: 1 },
  driver: { n: '网约车司机', m: 1.21, ed: 2, risk: 0.02, hl: -2, h: -1, blue: 1 },
  shop: { n: '个体户', m: 1.21, ed: 2, risk: 0.06, hl: -1, h: 0, v: 0.6, blue: 1 },
  skilled: { n: '技术工人', m: 1.59, ed: 4, risk: 0.03, hl: -1, h: 0, blue: 1 },
  sales: { n: '销售', m: 1.19, ed: 4, risk: 0.07, hl: -1, h: -1, v: 0.35, priv: 1 },
  clerk: { n: '公司职员', m: 1.47, ed: 5, risk: 0.05, hl: -1, h: -1, priv: 1 },
  tech: { n: '互联网公司程序员', m: 3.78, ed: 6, risk: 0.08, hl: -3, h: -2, priv: 1 },
  engineer: { n: '工程师', m: 2.62, ed: 6, risk: 0.04, hl: -1, h: 0, priv: 1 },
  teacher: { n: '教师', m: 2.16, ed: 6, risk: 0, hl: 0, h: 1, stable: 1 },
  doctor: { n: '医生', m: 2.6, ed: 6, risk: 0, hl: -2, h: 0, stable: 1 },
  nurse: { n: '护士', m: 1.73, ed: 5, risk: 0, hl: -2, h: 0, stable: 1 },
  civil: { n: '公务员', m: 1.89, ed: 6, risk: 0, hl: 0, h: 1, stable: 1 },
  boss: { n: '小老板', m: 2.5, ed: 4, risk: 0.09, hl: -2, h: 0, v: 0.7 },
  seeking: { n: '待业', m: 0 },
  student: { n: '学生', m: 0 },
  retired: { n: '退休', m: 0 },
  home: { n: '在家', m: 0 },
};
export const isWorking = () => !!(S.job && JOBS[S.job] && JOBS[S.job].m > 0);
// 住宿舍的营生：工厂工人、进城打工的、建筑工人，没有自己的房子、也没成家的住厂里、工地上的宿舍（不写「第一次自己租房」「续租」）
export const DORM_JOBS = new Set(['factory', 'migrant', 'build']);
export const inDorm = () => DORM_JOBS.has(S.job) && !S.house && !S.fam.married;
/** 「去了某地，___」：做的是哪一行。进城务工是一类人，不是一个岗位（原来写成「做了进城务工」）；后面的文字写它是流水线、厂里的活 */
// 进了有名目的单位（大厂、外企、国企、银行）的，写上单位类型：「进了一家外企，做销售」
const NAMED = new Set(['bigtech', 'foreign', 'csoe', 'soe', 'bank', 'cbank', 'startup']);
export const didJob = () => S.job === 'migrant' ? '进了一家厂打工' : NAMED.has(S.org) ? `进了${orgName()}，${S.role ? `做${S.role}` : `当${JOBS[S.job].n}`}` : `做了${JOBS[S.job].n}`;
// 学历溢价（同一行里）：CGSS 2010–2017 估计 高中/初中 1.20、大专/高中 1.25、本科/大专 1.17；一部分已体现在职业差异里，
// 原来只取约一半（1.06 / 1.12 / 1.2 / 1.28）。工资对齐统计局时调大一些（估计）：麦可思 2025 届毕业半年后本科 6,435 元、高职 4,882 元，
// 前程无忧 2025 年校招起薪 硕士 ÷ 本科约 1.58（大企业校招，偏高），原来的溢价做出来本科 ÷ 大专只有约 1.1
export const EDU_WAGE = [1, 1, 1, 1.08, 1.08, 1.18, 1.32, 1.5];
/** 学历溢价按「比这一行一般人的学历（JOBS 的 ed）高还是低」算：职业系数 m 是这一行的平均，学历和这一行一般人一样的人是 1。
 *  你本人、父母、配偶共用 */
export const eduRel = (edu: number, jk: string) => EDU_WAGE[edu] / EDU_WAGE[(JOBS[jk] && JOBS[jk].ed) ?? 2];
export const TIER_WAGE = { top: 1.1, '211': 1.05 }; // 名校溢价（估计）
export const eduWageK = (jk: string) => eduRel(S.edu, jk) * (TIER_WAGE[S.flags.tier] || 1);
// 学识：入行时 kn 每高 10，工资高约 3%（估计）；KN_MID 是入行时学识的大致平均，这个水平的人是 1
export const KN_MID = 50;
export const knWageK = () => 1 + (S.st.kn - KN_MID) / 330;
/** 均值为 1 的对数正态个人差异：exp(σz − σ²/2) */
export const luckK = (sd: number) => fexp(gauss(0, sd) - sd * sd / 2);
// 工龄曲线（同一行里干了第 y 年的人，相对这一行平均的倍数）。你本人、父母、配偶共用同一条曲线：
// · 起薪 EXP0；前 5 年涨到 EXP5（涨得最快）；之后慢慢涨到第 EXP_PEAK_Y 年的 EXP_PEAK，然后持平，峰值是起薪的 2 倍；
// · 体力活（JOBS 的 blue）起薪高、涨得少：离 1 的距离只有一半（EXP_BLUE），峰值约是起薪的 1.4 倍；
// · 50 岁以后每年 −1%，最多 −15%（体力下降、不再升职、年纪大的转去轻松的岗位）。
// 依据（DATA.md「工资」）：麦可思 2025 届本科毕业半年后月收入 6,435 元，东部本科毕业三年后比半年后高 69%（含这几年的普调，
// 游戏里工资水平不随年份涨，扣掉每年约 4% 的普调后约 +50%）；Fang & Qiu（NBER 29523）：中国横截面收入在 35 岁前后最高，
// 40 年工作经验约使收入涨 150%。体力活的曲线、50 岁以后的下降是估计
export const EXP0 = 0.58, EXP5 = 0.95, EXP_PEAK = 1.16, EXP_PEAK_Y = 15, EXP_BLUE = 0.5;
// gr：单位的「成长」（org.ts 的 gr）：涨了多少（相对起薪）再取 gr 次幂。大厂 1.12，往后涨得快；国企 0.9，起薪以后涨得慢
// 坐办公室的起薪从 EXP0_DESK 起（2026-11：秋招 offer 上普通公司本科应届要有七八万到十来万，原来 0.58，新一线城市只有五六万），五年后一样涨到 EXP5
export const EXP0_DESK = 0.62;
export const expCurve = (y: number, age: number, jk?: string, gr = 1) => {
  const blue = !!(jk && JOBS[jk] && JOBS[jk].blue), e0 = blue ? EXP0 : EXP0_DESK;
  let k = y <= 5 ? e0 + (EXP5 - e0) * y / 5 : Math.min(EXP_PEAK, EXP5 + (EXP_PEAK - EXP5) * (y - 5) / (EXP_PEAK_Y - 5));
  if (gr !== 1) k = e0 * fpow(k / e0, gr);
  if (blue) k = 1 + (k - 1) * EXP_BLUE;
  return k * (age > 50 ? Math.max(0.85, 1 - 0.01 * (age - 50)) : 1);
};
export const expK = () => expCurve(S.jobY, S.age, S.job, orgOf().gr ?? 1);
/** 这份工作的工资倍数：行当（JOBS 的 m）× 单位（org.ts）× 岗位（算法、管培生高一些） */
export const jobM = (job = S.job, org = S.org, role = S.role) => (JOBS[job]?.m || 0) * orgM(org, job) * roleK(job, role);
/** 这份工作每年对健康、幸福的影响：行当的加上单位的（大厂累，外企、国企松一些） */
export const jobHl = () => (JOBS[S.job]?.hl || 0) + (orgOf().hl || 0);
export const jobH = () => (JOBS[S.job]?.h || 0) + (orgOf().h || 0);
// 还是同一行（跳槽、换城市、失业后重新找到老本行）：工龄和个人工资系数（升职加薪攒下的）都保留；换了行才从头算。
// 每次 hire 都是进了一家新单位：在本单位的年数 empY 从头算（经济补偿按它算，见 turns.ts 的 severance）
// o：拿着 offer 入职的（content/offers.ts）：单位、岗位、个人工资系数 k（offer 上的年包就是按它算的）。
// 没有 offer 的（失业后再找、回老家……）单位按这里的行情定（org.ts 的 defOrg，按种子挑，不耗随机数）
export interface HireAs { org?: string; role?: string; k?: number }
export function hire(job, L?, o: HireAs = {}) {
  if (isWorking()) endJobDoc('离职'); // 跳槽：上一份工作的证件写上怎么结束的
  if (L) moveTo(L);
  const same = job === (S.job === 'seeking' ? S.flags.lastJob : S.job) && JOBS[job] && JOBS[job].m > 0;
  S.job = job; S.empY = 0;
  S.org = o.org || defOrg(job); S.role = o.role || defRole(job, S.org);
  goIndep();
  if (!same) { S.jobY = 0; S.wageK = S.wageK0 = o.k ?? luckK(WAGE_SD) * knWageK() * eduWageK(job); }
  else if (o.k != null) S.wageK = o.k;
  if (JOBS[job] && (JOBS[job].stable || JOBS[job].priv)) S.flags.empIns = 1;
  siStart(job);
  hpfStart(job);
  S.jobs.push({ job, age: S.age, city: S.loc.city, org: S.org });
  if (!S.headless) jobDoc(job);
}
// 这份工作交不交职工养老保险：小厂、小公司、按件计酬的活，不少是不给交的（工资里不扣，到手多一点），小老板自己交灵活就业的也有不交的。
// 每一段工作掷一次（按种子哈希，不耗随机数），概率是估计：私营制造业中小厂、销售提成的活最常见。这样的年头不算职工养老保险的缴费年数，
// 一辈子换过几回厂、有几段没交的，退休时就可能不满 15 年（原来九成六的人退休时交满了 15 年，城乡居民养老金只落在种地、打零工的人身上）
export const NO_SI: Record<string, number> = { factory: 0.3, skilled: 0.15, sales: 0.3, clerk: 0.08, engineer: 0.03, tech: 0.03, boss: 0.4 };
function siStart(job: string) {
  const p = NO_SI[job] || 0, no = p > 0 && seedRoll(`si|${S.jobs.length}`) < p;
  S.flags.noSI = no ? 1 : 0;
  if (!no) return;
  const t = nthOf('noSI', [JOBS[job].blue ? '这家厂不给交社保，工资里不扣，到手多几百块。工友们都说，交了也不知道哪年能用上。' : '这家公司不给交社保，工资里不扣，到手多一点。你想了想，没去问。',
    '新单位又是不交社保的。你算了算，到手的钱多一些，就先这么干着。']);
  if (t) logLater(t);
}
// 入行时的个人差异（对数正态的 σ，均值为 1）：同一行、同样学历的人起薪的差距（估计）
export const WAGE_SD = 0.2;
// 升职加薪攒下的部分 g = wageK ÷ wageK0。工龄曲线 expCurve 是同龄同行平均的收入曲线，里面已经含了一般人的升职加薪，
// 所以 g 表示「比同龄同行涨得多还是少」，同行平均约为 1：
// · 每年向 WAGE_G0 回落 WAGE_REV：一直没升职、没跳槽的人，慢慢落到同龄同行平均以下（平均里含了别人的升职）；
//   比别人多涨的部分约 5–6 年减半（别人也会升职，跳槽的人换了单位从头熬）。WAGE_G0 按「22–59 岁在职者 g 的平均约为 1」校准；
// · 涨工资时越接近上限 WAGE_G_MAX 涨得越少，到了上限就不再涨（估计：同一行里收入前 5% 的人约为中位数的 2 倍，
//   入行时的个人差异 σ = 0.2 已经占了约 1.4 倍；原来 1.8，改成 1.6）。
// 原来只往上乘（升职 ×1.15、拼工作 ×1.12、跳槽 ×1.2），50 岁时 wageK 中位数约 1.9、前 10% 超过 3.3；
// 后来改成向 1 回落、上限 1.8，g 的平均仍约 1.16（工资整体偏高的原因之一）
export const WAGE_REV = 0.12, WAGE_G0 = 0.9, WAGE_G_MAX = 1.6;
// 各种涨工资的幅度（raise 的倍数，越接近上限实际涨得越少）。出处见 DATA.md「工资」：
// · hop 被挖去别的公司（content/decisions.ts 的 jobhop）：1.2 → 1.12。同级跳槽涨 6%–15%（Morgan McKinley 2026 年薪酬指南，转引）；
// · promo 升职（content/events.ts）：1.15 → 1.1；work 一年里拼工作（focus.ts）：1.12 → 1.05。没有找到可靠的调查，估计；
// · 每年的普调（2025 年平均约 4%：前程无忧 4.1%、美世 3.8%）不单独算：游戏里的工资水平不随年份涨，工龄曲线已经是扣掉普调以后的
export const RAISE = { promo: 1.1, work: 1.05, hop: 1.12 };
const WAGE_REV_M = approachPerMonth(WAGE_REV);
/** 涨 k 倍（越接近上限涨得越少）以后的个人工资系数，不改状态：offer 上的年包按它算 */
export function raisedK(k: number) {
  const k0 = S.wageK0 || S.wageK, g = S.wageK / k0;
  const g2 = k >= 1 ? Math.min(WAGE_G_MAX, g * (1 + (k - 1) * clamp((WAGE_G_MAX - g) / (WAGE_G_MAX - 1), 0, 1))) : g * k;
  return k0 * g2;
}
/** 涨工资（k > 1）或降薪（k < 1）。涨幅随 g 接近上限递减，降薪照实算。返回实际的倍数 */
export function raise(k: number) {
  const w = raisedK(k), x = w / S.wageK; S.wageK = w; return x;
}
/** 每个在岗的月份：多涨（或少涨）的部分向 WAGE_G0 回落一点；超过上限的部分在这里截掉 */
export function wageMonth() {
  const k0 = S.wageK0; if (!k0) return;
  const g = Math.min(WAGE_G_MAX, S.wageK / k0);
  S.wageK = k0 * (g + (WAGE_G0 - g) * WAGE_REV_M);
}
// 18 岁以后还待在农村、却要去城里打工时，换到城市
export function hireInCity(job) { hire(job, S.loc.kind === 'rural' ? migrantCity() : null); }
// 法定退休年龄（2025 年起逐步延迟后的目标值）：男 63；女工人（这里按蓝领职业）55，其他女性 58。你本人、配偶、父母共用。
// 务农没有退休一说，一直种到种不动（约 72 岁，估计）为止。
// 简化：只交城乡居民养老保险的人实际是 60 岁起领取，这里也按上面的年龄算
export const FARM_STOP = 72;
export const retireAgeOf = (sex: string, jk: string) => jk === 'farmer' ? FARM_STOP : sex === 'M' ? 63 : JOBS[jk] && JOBS[jk].blue ? 55 : 58;
export const retireAge = () => retireAgeOf(S.sex, S.job === 'seeking' ? S.flags.lastJob || 'clerk' : S.job);
// 只交城乡居民养老保险的职业（其余领城镇职工养老金）
export const RESID_PENSION_JOBS = new Set(['farmer', 'migrant', 'build', 'rider', 'driver', 'shop', 'home']);
// 城乡居民养老金：2025 年实际人均约 276 元/月（人社部统计公报推算）；城镇职工约 3900 元/月
export const RESID_PENSION = 2950; // 全国城乡居民养老金人均（2024 年统计年鉴 24-27）
// 每月的养老金不到这么多，读起来就是「城乡居民养老金那一点」（多数省份一两百到三百多，京沪一千多；职工养老金补缴凑满 15 年的最低也有一千上下）
export const RESID_LOW = 900;
export function retire() {
  if (S.job === 'seeking') S.job = S.flags.lastJob || 'clerk'; // 待业到退休：按原来那一行
  const farm = S.job === 'farmer';
  if (!farm) { endJobDoc('退休', 'blue'); retireDoc(); }
  const last = S.income || placeInc();
  // 养老金看的是一辈子的缴费记录，不是退休前最后那份工作（finance.ts 的 penMonth 每月记一笔）：
  // 职工养老保险交满 15 年才能按月领职工养老金，否则只能领城乡居民养老金。
  // 职工养老金：按退休所在省份的实际人均水平（统计年鉴 24-26 / 24-27，2024 年），再按在职时的平均工资（相对当地水平）
  // 和缴费年数上下浮动（基础养老金大致和缴费年数成正比）；机关事业单位为主的略高。
  // PEN_YEARS 取 37（模拟里缴费年数中位数 34）：使职工养老金平均约为所在省人均的 1.04 倍，和改动前一样
  const pv = PBY[S.penP = S.loc.p];
  const penE = pv.penE || 45903, penR = pv.penR || RESID_PENSION;
  const P = S.pen || { y: 0, r: 0, s: 0 }; // 一个月都没交过职工养老保险
  // 交了十来年、差几年满 15 年的（进城打工断过、中间几年做个体没交）：手上的钱够的，一次补缴差的那几年（按灵活就业最低的 60% 档，估计），
  // 凑满 15 年领一份最低的职工养老金；补不起、或者交得太少的，只能领城乡居民养老金。补缴写进退休那一条
  const fill = topUp(P);
  const emp = P.y >= PEN_MIN_YEARS;
  S.pension = !emp ? penR + (S.job === 'shop' ? last * 0.1 : 0)
    : penE * clamp(P.r / P.y / 2.5, 0.6, 1.8) * clamp(P.y / PEN_YEARS, 0.45, 1.25) * (P.s * 2 >= P.y ? 1.2 : 1);
  S.job = 'retired'; S.hpfOn = false; S.retA = S.age;
  // 退休时公积金销户提取，余额转进存款（《住房公积金管理条例》第24条：离休、退休的可以提取）。时间线上写在退休那一条后面。
  // 配偶的那一份留在账户里，等配偶退休再提（housing.ts 的 hpfMonth）：原来两个人的一起提出来，县城公务员退休一次「转进存款」两百多万
  const hpfOut = S.hpf > 0 ? Math.max(0, S.hpf - (S.hpfPt || 0)) : 0;
  if (hpfOut) { S.money += hpfOut; S.hpf -= hpfOut; noteMoney('退休提取公积金', hpfOut); }
  // 几十年攒下的公积金一次提出来，是退休的一个手续，不是人生大事（大事是退休本身）：一句平常的话，不突出
  const hpfLog = () => { if (hpfOut >= 100) log(seedSay('hpfOut', [`办了公积金销户提取，账户里的${wan(hpfOut)}转进了存款。`,
    `去公积金中心办了销户，填了两张表，${wan(hpfOut)}转进了存款。`, `公积金账户销了户，${wan(hpfOut)}转进了存款。柜员说：「退休快乐。」`]), 'ev'); };
  // 房子在外地：退休了不用再待在上班的城市，搬回自己的房子。人本来就在老家的不搬（老家县城的房子除外）：
  // 原来照样搬去外地那套房子，同一年「退休以后」又给「回老家养老」，回到刚离开的那座城。外地的房子还在名下，手头紧了可以搬过去
  if (S.house && S.house.city !== S.loc.city && (awayFromHome() || S.house.city === homeCounty())) {
    // 房子在老家县城、人在老家的：本来就在老家，是从村里搬进县城（原来写成「不用再待在玉林，搬回了广西老家的县城」）
    const county = S.house.city === homeCounty() && !awayFromHome(), was = S.jobs[S.jobs.length - 1].city;
    moveTo(cityLoc(S.house.p, S.house.city));
    log(county ? '退休了，搬进了当年在老家县城买的房子。' : `退休了，不用再待在${was}。搬回了自己在${S.house.city}的房子。`, 'ev');
  }
  const short = P.y > 0 && !emp ? `职工养老保险只交了${P.y >= 1 ? Math.floor(P.y) + '年' : '不到一年'}，不满15年，${P.y >= TOPUP_MIN ? '差的几年补缴不起，' : ''}领不了职工养老金。` : '';
  const penM = wan(S.pension / MONTHS), kids = S.fam.kids.some(k => k.alive);
  if (farm) { major(`年纪大了，地种不动了，交给了亲戚。${short}往后靠每月${penM}的城乡居民养老金和积蓄过日子${kids ? '，再就是孩子给的' : ''}。`, 'ev'); hpfLog(); return; }
  const avgW = emp ? P.r / P.y * (pv.incU || pv.inc) : 0;
  const filled = fill ? `职工养老保险交了${Math.floor(P.y - fill.y)}年，差的${Math.ceil(fill.y)}年一次补缴了${wan(fill.cost)}，凑满了15年。` : '';
  major(!emp ? `到了退休的年纪。${short || '只交了城乡居民养老保险，'}每月的养老金只有${penM}，日常还得靠积蓄${kids ? '和孩子' : ''}。`
    : fill ? `退休了。${retireScene()}${filled}每月能领${penM}的养老金，不多，比城乡居民养老金强一截。`
    : `退休了。${retireScene()}职工养老保险交了${Math.round(P.y)}年，每月有一份养老金，大约是在职时平均工资的${Math.round(S.pension / avgW * 100)}%。`, 'ev', null,
    '2025年起，法定退休年龄逐步延迟：男性从60岁延到63岁，女性从50/55岁延到55/58岁；职工养老保险最低缴费年限从2030年起由15年逐步提高到20年');
  if (!farm) retirePension((S.pension || 0) / 12);
  hpfLog();
}
// 退休那一天的样子：按最后干的是哪一行、身边有谁挑一句（seedSay，按种子挑，不耗随机数）。原来「退休了。职工养老保险交了几年……」近九成的局里一字不差
function retireScene() {
  const j = S.jobs[S.jobs.length - 1]?.job || '', pt = S.fam.married && S.fam.partner?.alive ? S.fam.partner.name : '';
  return seedSay('retire', ['', '交了工牌，走出大门的时候，门卫跟你说了一声「慢走」。', [!!pt, `那天晚上，${pt}做了一桌菜，开了一瓶存了好几年的酒。`],
    [j === 'teacher', '最后一节课上完，学生们在黑板上写满了字，你站在讲台上看了很久才擦。'], [j === 'doctor' || j === 'nurse', '最后一个班交完，你在更衣室里把白大褂叠好，放进了柜子。'],
    [j === 'factory' || j === 'skilled', '最后一天下了班，你在车间门口站了一会儿，机器的声音还在耳朵里响。'], [j === 'civil', '交接的时候，你把抽屉里攒了几十年的笔记本码得整整齐齐，留给了接班的人。'],
    [['clerk', 'sales', 'tech', 'engineer'].includes(j), `${['tech', 'engineer'].includes(j) ? '组里' : '办公室'}给你订了个蛋糕。吃完以后，你把工位上那盆绿萝抱回了家。`],
    [['clerk', 'sales', 'tech', 'engineer', 'civil', 'teacher'].includes(j), `单位开了个欢送会，送了你一束花和一个印着单位名字的保温杯。`]]);
}
export const PEN_MIN_YEARS = 15;
/** 领的是城乡居民养老金：职工养老保险没交满 15 年（retire 里定的；务农、打零工、个体户大多是这样） */
export const residPen = () => (S.pen?.y ?? 0) < PEN_MIN_YEARS;
export const PEN_YEARS = 37;
// 补缴：交满 TOPUP_MIN 年、不满 15 年的，退休时一次补缴差的年数（按灵活就业：社平工资的 60% × 20%，tax.ts 的 INS_FLEX）。
// 补完手上至少还要剩下这么多年的当地人均收入（估计：不会为了一份养老金把养老的钱全掏出来）
export const TOPUP_MIN = 10, TOPUP_KEEP = 1;
function topUp(P: { y: number; r: number; s: number }) {
  if (P.y < TOPUP_MIN || P.y >= PEN_MIN_YEARS) return null;
  const A = socAvg(S.loc.p), y = PEN_MIN_YEARS - P.y, cost = Math.round(y * A * INS_FLEX.base * INS_FLEX.pen / 100) * 100;
  if (S.money - cost < placeInc() * TOPUP_KEEP) return null;
  const pv = PBY[S.loc.p];
  S.money -= cost; noteMoney('补缴养老保险', -cost);
  P.y = PEN_MIN_YEARS; P.r += y * A * INS_FLEX.base / (pv.incU || pv.inc);
  return { y, cost };
}
// 种地的没有退休一说，但城乡居民养老金满 60 岁就能领（不用交地）：每月一两百块，打在社保卡上，地接着种（finance.ts 把它算进收入）
export const RESID_AGE = 60;
export function farmPension() {
  if (S.job !== 'farmer' || S.age < RESID_AGE || S.pension) return;
  const pv = PBY[S.loc.p]; S.pension = pv.penR || RESID_PENSION;
  const m = wan(S.pension / MONTHS);
  log(seedSay('farmPen', [`满了六十岁，村里通知去领城乡居民养老金。每月${m}，打在社保卡上。地还接着种。`,
    `六十岁了，开始领养老金，每月${m}。你算了算，够买米买油，菜还是自己种。`, `村干部上门来，帮你在手机上办了养老金的认证。从这个月起，每月${m}。`]), 'ev');
}
// 干得最久的那一行：同一行的几段加在一起（跳槽、换城市、中间去发小的公司待了一年，回来还是那一行），退休以后的年头不算。
// 原来按单独的一段比、最后一段一直算到离世：二十多年的销售被四十九岁进的厂、一直「做」到九十四岁比了下去。
// 种地没有退休证，六十五岁以后不算
const WORK_END = 65;
/** 做得最久的那一行、这一行里待得最久的那座城市和那类单位（org.ts）；y 是在这一行一共干了几年，oy 是其中在那类单位的年数 */
export function mainWork(L): { job: string; city: string; org: string; y: number; oy: number } {
  const ret = (L.docs || []).find(d => d.k === 'retire')?.a ?? WORK_END, stop = Math.min(ret, L.death ? L.death.age : L.age);
  const yrs: Record<string, number> = {}, at: Record<string, Record<string, number>> = {}, og: Record<string, Record<string, number>> = {};
  L.jobs.forEach((j, i) => {
    if (!(JOBS[j.job]?.m > 0)) return;
    const y = Math.max(0, Math.min(L.jobs[i + 1] ? L.jobs[i + 1].age : Infinity, stop) - j.age);
    yrs[j.job] = (yrs[j.job] || 0) + y;
    (at[j.job] ||= {})[j.city] = (at[j.job][j.city] || 0) + y;
    const o = j.org || 'self'; (og[j.job] ||= {})[o] = (og[j.job][o] || 0) + y;
  });
  // 一样长的按先做的那一行（Object.keys 按第一次出现的顺序）
  let job = '';
  for (const k of Object.keys(yrs)) if (!job || yrs[k] > yrs[job]) job = k;
  if (!job) return { job: '', city: '', org: '', y: 0, oy: 0 };
  let city = '', org = '';
  for (const c of Object.keys(at[job])) if (!city || at[job][c] > at[job][city]) city = c;
  for (const c of Object.keys(og[job])) if (!org || og[job][c] > og[job][org]) org = c;
  return { job, city, org, y: yrs[job], oy: og[job][org] };
}
export function mainJob(L) { const { job } = mainWork(L); return job ? JOBS[job].n : ''; }

// ===== 找工作：这一代人去了哪些行当 =====
// 原来毕业、失业后再找、回老家、不读书出去打工各写一套权重，大专以上的大多落在公司职员（权重 4、3、2）和销售上：2000 局里做得最久的
// 公司职员 28%、销售 23%，二十五岁以后的人读起来像同一个人，各行的日常句子大多数人遇不到。现在都走 pickJob 这一处：
// 按学历、专业（职高的专业也算）、在哪儿找（大城市、省城、一般城市、老家的县城、农村）、家境、男女、年纪、以前干的那一行给每一行一个权重。
// 大方向（估计，不追某个统计数）：毕业生专业对口的六七成（学护理的多半当护士、师范的当老师、临床的当医生、计算机的写代码）；
// 骑手、网约车司机多是初高中学历的男人；县城、农村没有互联网公司；三十五岁以后写字楼里的岗位难找，四十岁上下丢了工作的常去跑网约车、开个小店
type JobW = Record<string, number>;
// 各学历能找到的工作（在一般的城市里找）。进城务工、建筑工地是农村户口的人干的（农民工），城里长大的进厂算工厂工人
const EDU_JOBS: JobW[] = [
  { factory: 3, migrant: 2, build: 1.2, rider: 1.6, driver: 0.8, shop: 0.8, sales: 0.7 },                                         // 初中及以下
  { factory: 2.2, sales: 1.1, rider: 1.5, driver: 0.8, shop: 0.8, skilled: 0.9, clerk: 0.6, migrant: 0.8, build: 0.4 },          // 高中
  { skilled: 2.2, factory: 1.5, sales: 1, clerk: 0.6, rider: 0.9, driver: 0.6, shop: 0.6 },                                    // 中专、职高
  { clerk: 1.2, sales: 1.2, skilled: 1.5, factory: 0.6, engineer: 0.4, tech: 0.25, shop: 0.5, rider: 0.4, driver: 0.4, teacher: 0.2 }, // 大专
  { clerk: 1.4, sales: 1, engineer: 0.8, teacher: 0.3, tech: 0.5, skilled: 0.2, shop: 0.25, driver: 0.2 },                         // 本科
  { clerk: 1.5, engineer: 1.5, tech: 1, teacher: 0.8, sales: 0.3 },                                                               // 硕士
];
// 专业对口的去处（加在上面的权重上）。会计、法学、文秘这类坐办公室的算公司职员；金融一半在银行柜台、一半卖理财和保险
export const MAJOR_JOBS: Record<string, JobW> = {
  计算机: { tech: 8, engineer: 1, clerk: 0.5, skilled: 0.5 }, 电子信息: { engineer: 4, tech: 3, skilled: 1 },
  临床医学: { doctor: 14 }, 护理: { nurse: 12 }, 师范教育: { teacher: 11 },
  汉语言文学: { teacher: 2.5, clerk: 2.5 }, 英语: { teacher: 3, clerk: 2, sales: 1 },
  会计: { clerk: 4.5, sales: 0.5 }, 金融: { clerk: 3, sales: 3 }, 法学: { clerk: 3.5 },
  机械工程: { engineer: 5, skilled: 2.5, sales: 1 }, 土木工程: { engineer: 6, sales: 0.8 }, 地质: { engineer: 4, clerk: 1 },
  电子商务: { sales: 3, clerk: 1.5, shop: 1.5 }, 农学: { sales: 1.5, clerk: 1.5, teacher: 0.5 }, 哲学: { clerk: 2, teacher: 1 },
  化学: { engineer: 3, teacher: 1, sales: 1, skilled: 0.5 }, 生物: { teacher: 1.5, sales: 1.5, clerk: 1, engineer: 0.5 }, 历史: { teacher: 1.5, clerk: 2 },
  数学: { teacher: 3, tech: 1.5, clerk: 1.5 }, 物理: { teacher: 2.5, engineer: 2, tech: 0.8 },
  市场营销: { sales: 4, clerk: 1.5, shop: 0.5 }, 学前教育: { teacher: 9, clerk: 0.5 }, 物流管理: { clerk: 2.5, sales: 1, skilled: 0.6, driver: 0.3 },
  汽车维修: { skilled: 5, sales: 0.8, shop: 0.6 },
};
/** 心里想学的那个专业：想转没转成的、先看学校想转去的（mjSw.to），否则是高考第一张选的（先看学校的没有） */
export const mjDream = (): string | null => S.flags.mjSw?.to || (S.flags.wantMj && S.flags.wantMj !== '没定' ? S.flags.wantMj : null);
/** 想学的那一行里，不读那个专业也进得去的（医生、护士要执照） */
export const dreamJobs = (m: string): JobW => Object.fromEntries(Object.entries(MAJOR_JOBS[m] || {}).filter(([j]) => j !== 'doctor' && j !== 'nurse'));
// 学文科、医科、财经的，毕业不太会去当工程师、写代码（原来高职临床医学毕业「做了工程师」，后来哲学毕业也有一成当了工程师）
const NOT_ENG = new Set(['临床医学', '护理', '师范教育', '汉语言文学', '英语', '法学', '会计', '金融', '哲学', '农学', '历史', '电子商务', '市场营销', '学前教育', '物流管理']);
// 职高的专业（content/decisions.ts 的中考，记在 flags.vocMj）
export const VOC_JOBS: Record<string, JobW> = {
  数控技术: { skilled: 4 }, 汽车维修: { skilled: 3, shop: 0.6, driver: 0.4 }, 计算机应用: { clerk: 1.2, skilled: 1, sales: 0.8, tech: 0.2 },
  电子商务: { sales: 2, shop: 1, clerk: 0.8 }, 学前教育: { teacher: 2, clerk: 0.6 }, 护理: { nurse: 5 }, 烹饪: { shop: 1.5, sales: 0.8, factory: 0.5 },
  会计: { clerk: 2, sales: 0.8, shop: 0.4 }, 美容美发: { shop: 2.5, sales: 0.6 },
};
// 职高报什么专业（[女, 男]，估计）：女生多学护理、学前、会计、电商，男生多学数控、汽修、计算机、烹饪。
// 原来七个专业平均抽，男生学护理的和女生一样多
const VOC_W: Record<string, [number, number]> = {
  数控技术: [0.6, 3], 汽车维修: [0.15, 3], 计算机应用: [1.5, 2.5], 电子商务: [2.2, 1.5], 学前教育: [3, 0.1], 护理: [2, 0.15],
  烹饪: [0.8, 1.6], 会计: [2.5, 0.6], 美容美发: [1.3, 0.7],
};
export const pickVocMj = () => wpick(Object.entries(VOC_W).map(([k, w]) => [k, w[S.sex === 'F' ? 0 : 1]])) as string;
// 在哪儿找：大城市互联网公司多、跑外卖跑网约车的多，工厂少；县城里多是开店的、当老师的，没有互联网公司；回到农村的种地、在镇上开个小店
const PLACE_JOBS: Record<string, JobW> = {
  big: { tech: 2, rider: 1.4, driver: 1.3, factory: 0.6, migrant: 0.8, shop: 0.7, teacher: 0.8 },
  capital: {},
  city: { tech: 0.4, teacher: 1.1, shop: 1.2 },
  county: { tech: 0.1, teacher: 1.2, shop: 1.6, clerk: 0.8, engineer: 0.6, driver: 1.2, rider: 0.6, factory: 0.8 },
  rural: { tech: 0, rider: 0.1, clerk: 0.35, sales: 0.4, factory: 0.4, engineer: 0.2, skilled: 0.5, migrant: 0, shop: 1.6, build: 1.5, driver: 0.8, teacher: 0.8, doctor: 0.8, nurse: 0.6 },
};
// 男女（估计）：网约车司机、骑手、工地、技术工人多是男人；护士多是女人，老师、坐办公室的女人多一些
const SEX_JOBS: Record<string, JobW> = {
  F: { build: 0, driver: 0.12, rider: 0.25, skilled: 0.4, engineer: 0.6, tech: 0.65, teacher: 1.2, clerk: 1.1 },
  M: { nurse: 0.15, teacher: 0.7 },
};
// 年纪：三十五岁以后互联网公司、写字楼里的岗位难找（「35 岁门槛」）；四十岁以后多去开网约车、做点小生意；骑手要跑得动；网约车要驾龄
function ageK(k: string, a: number) {
  switch (k) {
    case 'tech': return a >= 40 ? 0.15 : a >= 35 ? 0.3 : 1;
    case 'clerk': return a >= 50 ? 0.4 : a >= 40 ? 0.6 : 1;
    case 'sales': return a >= 50 ? 0.7 : 1;
    case 'rider': return a >= 50 ? 0.25 : a >= 40 ? 0.6 : 1;
    case 'driver': return a < 21 ? 0 : a >= 55 ? 0.6 : a >= 35 ? 2 : 1;
    case 'shop': return a < 22 ? 0.4 : a >= 35 ? 1.5 : 1;
    case 'factory': return a >= 45 ? 0.7 : 1;
    case 'build': return a >= 40 ? 1.3 : 1;
    default: return 1;
  }
}
// 以前干的那一行（失业后再找、回老家）：做回老本行最容易。自己的店、公司关了门的，再开一家的少；跑外卖、网约车的随时能回去
const EXP_W: JobW = { boss: 0.6, shop: 2, rider: 2.5, driver: 2.5 };
export interface JobAsk { L?: Loc; grad?: boolean; last?: string | null; no?: string[] }
/** 在 L（默认是现在所在的地方）找工作时，每一行的权重。grad：刚毕业（不先去跑外卖、开店）；last：以前干的那一行；no：这回不考虑的 */
export function jobWeights(o: JobAsk = {}): JobW {
  const L = o.L || S.loc, e = S.edu, a = S.age, M = S.sex === 'M';
  const W: JobW = {};
  const add = (src?: JobW, k = 1) => { if (src) for (const j in src) W[j] = (W[j] || 0) + src[j] * k; };
  add(EDU_JOBS[e <= 2 ? 0 : Math.min(5, e - 2)]);
  if (e >= 5) {
    // 读着不喜欢、将就读完的专业（content/major.ts 的 mjMeh）：对口的少一半多，想学的那一行补上一些（当医生、当护士要执照，转不过去）
    const meh = !!S.flags.mjMeh && S.flags.mjMeh === S.flags.major, d = meh ? mjDream() : null;
    add(MAJOR_JOBS[S.flags.major], (e >= 6 && S.flags.major === '临床医学' ? 1.5 : 1) * (meh ? 0.4 : 1)); // 本科的临床几乎都当医生，高职临床一部分去乡镇卫生院
    if (d) add(dreamJobs(d), 0.35);
    if (NOT_ENG.has(S.flags.major)) { if (W.engineer) W.engineer *= 0.15; if (W.tech) W.tech *= 0.4; }
  }
  else if (e === 4) add(VOC_JOBS[S.flags.vocMj]);
  if (S.home.kind !== 'rural') { delete W.migrant; delete W.build; } // 城里长大的不算农民工
  // 家里有本钱的：自己做生意的多一些（二十五岁以后，手里有了点经验和人脉）
  if (a >= 25) W.boss = (W.boss || 0) + (e >= 3 ? 0.1 : 0) + 0.35 * Math.max(0, S.q - 3);
  if (L.kind === 'rural') W.farmer = e >= 5 ? 1.2 : 3; // 回到村里的：读了大学回去种地的少
  const last = o.last && JOBS[o.last]?.m > 0 && o.last !== 'civil' ? o.last : null; // 公务员要考，不是找得到的
  if (last) W[last] = (W[last] || 0) + (EXP_W[last] ?? 8);
  if (last && a >= 30) W.driver = (W.driver || 0) + 0.8; // 人到中年丢了工作，有驾照就能先开网约车
  // 读得好、学校好的：写代码、当工程师的多（大城市的公司按学校、成绩招人）；读得差的跑业务、进厂的多
  const smart = e >= 5 ? clamp(1 + (S.st.kn - 60) / 60 + tierK() * 2, 0.5, 2) : 1;
  const county = L.kind !== 'rural' && L.kind !== 'big' && L.city === homeCounty(L.p);
  const P = PLACE_JOBS[county ? 'county' : L.kind] || {}, X = SEX_JOBS[M ? 'M' : 'F'];
  for (const k in W) {
    let w = W[k] * (P[k] ?? 1) * (X[k] ?? 1) * ageK(k, a);
    if (k === 'tech' || k === 'engineer') w *= smart; else if (k === 'sales' || k === 'factory' || k === 'rider') w /= smart;
    if (o.grad && ['rider', 'driver', 'shop', 'boss'].includes(k)) w *= 0.3; // 刚毕业的先找「正经工作」
    if (S.q <= 1 && ['rider', 'driver', 'factory', 'migrant'].includes(k)) w *= 1.2;
    if (o.no?.includes(k) || !(JOBS[k]?.m > 0)) w = 0;
    W[k] = w;
  }
  return W;
}
export const pickJob = (o: JobAsk = {}): string => wpick(jobWeights(o));
/** 出去找份工作：人在农村的先去城里（进城打工的城市见 place.ts 的 migrantCity），再按那里的行情找 */
export function workInCity(o: JobAsk = {}) {
  const L = S.loc.kind === 'rural' ? migrantCity() : null;
  hire(pickJob({ ...o, L: L || S.loc }), L);
}
/** 毕业去向：在毕业时所在的城市（去了大城市的，先搬过去）按学历和专业找 */
export const gradJob = () => pickJob({ grad: true });
// 回老家（人到中年回去照顾爸妈、陪孩子读书、辞职回去）：老师、医生、护士、司机这些到哪儿都能干的接着干；
// 别的回去按那里的行情从头找（老家的城市没有互联网公司）。回到农村的种地、在镇上开个小店的多
const PORTABLE = new Set(['teacher', 'doctor', 'nurse', 'engineer', 'clerk', 'sales', 'driver', 'rider', 'factory', 'skilled', 'shop']);
export const homeJob = (L: Loc) => L.kind !== 'rural' && PORTABLE.has(S.job) ? S.job : pickJob({ L, last: isWorking() ? S.job : S.flags.lastJob });
// 离开工作（被裁员、公司倒闭、没考上……）：工资按月发，从下个月起没有；公积金账户封存（余额还在，照样计息）
export function quitJob(why = '离职', c: 'gray' | 'red' = 'gray') {
  if (isWorking()) { S.flags.lastJob = S.job; endJobDoc(why, c); }
  S.job = 'seeking';
  // 公积金封存（余额还在、照样计息）：时间线上不写，读着像人社局的通知；账上看得到
  if (S.hpfOn) S.hpfOn = false;
}
// 考了三回以后还在考的：一回一个样子
const CIVIL_LATE = [(n: number) => `第${n}次没考上。你没跟家里说，第二天照常早起去图书馆。`, () => '又落榜了。考场上认识的那几个人，有的考上了，有的不考了。',
  () => '成绩出来，还是差一点。复习资料从头又翻了一遍，书边都卷了。', () => '没考上。家里人在电话里说：「要不就算了吧。」你没接话。'];
/** 考公考上的几率：看学识、学历、学校（抉择单上画成几率，和 civilTry 判定用的是同一个数） */
export const civilP = () => clamp(0.07 + (S.st.kn - 60) / 120 + (S.edu >= 6 ? 0.05 : 0) + (S.edu >= 7 ? 0.05 : 0) + tierK() * 0.3, 0.03, 0.4);
export function civilTry() {
  S.flags.civilAt = nowM();
  if (chance(civilP())) { hire('civil', homeCity()); S.flags.civilRetry = 0; eff({ h: 6 }); return { t: `考上了公务员！分在了${S.loc.city}，家里人逢人就说。`, k: 'good', f: '2026年度国考过审371.8万人，约98人竞争一个岗位' }; }
  // 没考上：再考的，第二回起接着前一回写
  const n = nth('civilFail');
  quitJob(); S.flags.civilRetry = 1; eff({ h: -4 });
  return { t: n === 1 ? '没考上。进面试的名单上没有你的名字。' : n === 2 ? '又没考上。这回差得不多，进面试的最后一名只比你高了几分。' : n === 3 ? '还是没考上。这几年的准考证收在一个信封里，已经有厚厚一沓了。' : CIVIL_LATE[(n - 4) % CIVIL_LATE.length](n), k: 'bad' };
}
// 一生里可能不止一回（找不到工作、裁员以后又去跑）：第二回接着第一回写
export const gig = () => {
  const n = S.jobs.filter(j => j.job === 'rider' || j.job === 'driver').length;
  // 送外卖还是开网约车：女人跑外卖的多一些（开网约车的女司机很少），年纪大了跑不动外卖
  hireInCity(wpick({ rider: (S.sex === 'F' ? 0.6 : 1) * (S.age >= 45 ? 0.4 : 1), driver: (S.sex === 'F' ? 0.3 : 1) * (S.age < 21 ? 0 : 1) }));
  const w = S.job === 'rider' ? '送外卖' : '跑网约车';
  return !n ? `开始${w}，每天在路上跑十个小时。` : n === 1 ? `又去${w}了。手机支架、充电宝都是现成的，第二天一早就上了路。` : `兜兜转转，又回到了路上，${w}。这些年换来换去，最后接得住你的，总是这一行。`;
};
