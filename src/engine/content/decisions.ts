// 抉择：哪些抉择会出现、在哪个月（monthDecisions、yearDecisions、schoolDecision），以及每个抉择的选项和结果（DEC）。
// 抉择：{ build: () => { title, body, fact?, card?, choices, ctx? } | null, apply: (选中的 k, ctx) => 文字或{t,k,f} | null }

import { gradDoc, lastDoc, markDoc, marryDoc, schoolRows, vocSchool } from '../docs';
import type { Choice } from '../types';
import { fpow } from '../fmath';
import { BIG, BIRTH_TOTAL, NATION, PBY } from '../data';
import { CAUSE } from '../mortality';
import { EDU_LV, HS_NAME, admit, enroll, gkAutoApps, gkCandidates, gkLines, gkRank, gkResolve, gkScore, gkShock, hsTier, schoolStart, tutorFee } from '../education';
import { ILL, oop, reimburse } from '../health';
import { JOBS, RAISE, RESID_PENSION_JOBS, civilTry, gig, gradJob, hire, hireInCity, isWorking, quitJob, raise, retire } from '../career';
import { supportOf } from '../family';
import { LOVE_COLD, MEET_HOW, READY0, READY_K, breakUp, bianzhi, soon, wedAgeOK, wedMark, wedTerms, famSay, famView, feelWord, loveOf, loveWord, noteLove, partnerBrief, selfP, theirWhys, matchmaker, mShift, mutualP, myEdu, partnerInc, partnerJob, partnerLoc, partnerRows, pickW, ptJobName, theirPar, theirView, togetherLine, wedLine, worstOf } from '../romance';
import { S } from '../state';
import { log, logLater, vary } from '../journal';
import { badCredit, buyNow, houseHelp, houseHere, houseHome, inlawHelp, mate, foreclose, hhIncome, loanBal, loanArrears, loanPayY, planSub, prepayLoans, sellHouse, sellInherited } from '../housing';
import { awayFromHome, cityLoc, farFromParents, homeCity, migrantCity, moveTo, placeCons, placeHp, placeInc, placeName } from '../place';
import { babyP, canBaby, conceive, kidsAlive, sibsAlive } from '../family';
import { calMonth, calYear, perMonth } from '../monthly';
import { entryYear, nowM } from '../calendar';

declare module '../types' {
  interface Flags {
    hunt?: { at: number; job: string; same?: number; home?: number } | null; // 正在找工作：出生后第几个月上岗、找到的是什么工作
    toWork?: number;   // 中考后不读了、还不满 16 岁：在家待到 16 岁再出去打工（见 huntMonth）
    custody?: { name: string; sex: 'M' | 'F'; net: number }; // 刚离婚、有没成年的孩子：对方是谁、每月到手多少（抉择 custody 用）
    support?: { m: number; until: number }; // 抚养费：每月进出多少（正的是收、负的是给），到出生后第几个月为止
    singleAt?: number;  // 上一次问「一个人过？」是几岁（三十岁起每五年问一次，到五十岁）
    nyHome?: string;   // 回谁家过年：mine 你家、theirs 对方家、turn 轮着、apart 各回各家（抉择 newyear）
    babyAsk?: { n: number; a: number }; // 上一次问你要不要孩子：当时有几个孩子、几岁（抉择 baby 的 quiet）
    houseAsk?: number; // 第一次够得着首付、问你买不买房是几岁（一生只问这一次，以后买不买在「行动」里）
    houseWhy?: string; // 这次问买房是因为什么：wed 对方家里说了没房不能结婚（抉择 marry 被拒之后马上问）
    romAsk?: number;   // 停下来问过几次「心动」（第一次总要问，以后只问要紧的人，见抉择 romance 的 quiet）
    driftAt?: number;  // 上一次在时间线上写「认识了一个人，没了下文」是几岁
    asks?: Record<string, { n: number; a: number }>; // 反复出现的抉择问过几次、上一次是几岁（askAgain）
    preAll?: number;   // 问「提前还房贷？」时已经够一次还清了（以后不再为这个问）
    feast?: { k: 'big' | 'small' | 'none'; at: number; who: string; x: number; host: 'dad' | 'mom' };
    inhM?: number;     // 继承父母遗产是出生后第几个月（household.ts 的 inheritSplit）
    oldHome?: { k: 'sell' | 'move' | 'keep' | 'fell'; at: number; rur: boolean }; // 爸妈的老房子归了你以后怎么办的（抉择 oldhome）
    heir?: { k: string; at: number; sib: number }; // 兄弟姐妹怎么分的老房子（抉择 heritage）、几岁、拿到房子或者打官司的是哪一位（S.fam.sibs 的下标） // 升学宴：怎么办的、几岁、随礼的一位亲戚和他随了多少、谁张罗的
  }
}
import { chance, clamp, gauss, pick, ri, wpick } from '../rng';
import { eff } from '../stats';
import { bothParents, carer, parentsWord } from '../parents';
import { divorce, rural } from './events';
import { ECHO_DEC, meetCrush } from './echoes';
import { autoFocus, domK, setSlot } from '../focus';
import { grownClose } from '../actions';
import { wan } from '../format';
import { careFeeY, oldIncomeY, uiMonths } from '../finance';
// 晚年住养老院的抉择：积蓄要撑多少年才和收入够付的一样愿意去（80 岁左右的余寿约 9 年，估计）
const CARE_YEARS = 9;
import { borrowMoney, changeMoney, liquidBalance } from '../accounts';
import { inKg } from '../schedule';
import { DEMOL_K, KID_HELP, demolDue, demolish, famPayBride, kidHomeCost, lendSib, marryKid, weddingKid } from '../kin';
import { heirShares, inheritSplit } from '../household';
import { KEEP, goHomeOld, jumpShip, lastJob, layOff, listDue, rehireText, severance, startRehire, startSnowbird } from '../turns';
import { shape } from '../personality';
import { DIBAO_M, DOWNSIZE_K, KID_ADV_Y, PAR_SHARE, SELL_K, askKids, askParents, parentsCan, dibaoOK, downsize, grownKids, kidSupportY, tightDue, tightText } from '../tight';

// ===== 哪些抉择会出现 =====
// 四类：
// · 学校的日历（schoolDecision）：毕业那一年的 6 月（中考、高考）或 6–7 月（毕业），由 schedule.ts 的 schoolMonth 排；
// · 由状态触发的（monthDecisions 的前半）：每个月开始时都查，状态一出现，最晚下个月就弹出；
// · 本来就是「每年有一定概率」的（monthDecisions 的后半）：每月按 perMonth 换算的概率判定，同一个年龄年里最多一次，
//   所以处境不变时一年里出现的概率和原来一样；间隔（gapOK）仍按年龄算——出现的月份前后都是随机的，平均间隔不变；
// · 每年判定一次、落在随机月份的（yearDecisions）：结婚（每年谈一次）、裁员名单和拆迁（判定在 turns.ts 的 listDue、kin.ts 的 demolDue，按年）。
// S.done['dec_'+id] 是弹出时的年龄（lifecycle.ts 的 openDec 记的）；需要按月算间隔的，用 S.decAt（排进日程时是出生后第几个月，schedule.ts 记）。
const DKEY: Record<string, string> = {};
const doneAge = (id: string) => S.done[DKEY[id] ||= 'dec_' + id];
const once = (id: string) => doneAge(id) == null;
const gapOK = (id: string, g: number) => doneAge(id) == null || S.age - doneAge(id) >= g;
/** 离上次排进日程过了几个月；没排过的是无穷大 */
const monthsSince = (id: string) => { const at = S.decAt && S.decAt[id]; return at == null ? Infinity : nowM() - at; };
/** 每年概率 p 的抉择：这个年龄年里还没出现过，这个月按 perMonth(p) 判定（换算结果缓存起来：每月都要查，fpow 不便宜）。
 *  只在一年里的 n 个月份出现的（比如暑假），在这 n 个月里每月按 1 − (1 − p)^(1/n) 判定，一年累计仍是 p */
const PM = new Map<string, number>();
const yearly = (id: string, p: number, n = 12) => {
  if (doneAge(id) === S.age) return false;
  const key = p + '/' + n;
  let q = PM.get(key);
  if (q == null) PM.set(key, q = n === 12 ? perMonth(p) : n <= 1 ? p : 1 - fpow(1 - p, 1 / n));
  return chance(q);
};

/** 反复出现的抉择：一生最多停下来问 n 次、两次之间至少隔 g 年（见 AGENTS.md「抉择」）。该问的这一次记下来、返回 true；
 *  不该问的由 quiet 顺其自然地定下。只在有界面的人生里调用（无界面的人生不看 quiet） */
const askAgain = (id: string, n: number, g: number) => {
  const A = (S.flags.asks ||= {}), r = A[id];
  if (r && (r.n >= n || S.age - r.a < g)) return false;
  A[id] = { n: (r?.n || 0) + 1, a: S.age };
  return true;
};
/** 这个抉择以前停下来问过几次（build 里用：第二次起换个说法） */
const asked = (id: string) => S.flags.asks?.[id]?.n || 0;

const cashLeft = (have = '存款还有') => `${have}${wan(S.money)}${S.debt > 0 ? `，另有欠款${wan(S.debt)}` : ''}`;

// 找工作要花的月数（估计）：降低要求找份普通工作 2–12 个月（平均 7），回老家托亲戚朋友 1–8 个月。
// 按年推进时，从失业到「还没有工作」弹出平均约一年，这一年都没有工资；按月以后抉择一两个月内就弹出，
// 找工作的时间放在这里。18–60 岁每 100 人年待业的月数：按年时 51.6，按月 31.5（其中备考公务员都是 8.2），
// 即待业约占这个年龄段时间的 2.6%（按年时 4.3%；2025 年城镇调查失业率平均 5.2%，分母是劳动力）
export const HUNT: Record<'any' | 'home', [number, number]> = { any: [2, 12], home: [1, 8] };
// 中风致残、干不了活的人什么时候退休：交职工养老保险的单位职工办病退（因病完全丧失劳动能力，男 50 岁、女 45 岁起）；
// 务农、打零工、个体户这些只交城乡居民养老保险的，60 岁起领城乡居民养老金
const sickRetireAge = (job: string) => RESID_PENSION_JOBS.has(job) ? 60 : S.sex === 'M' ? 50 : 45;
/** 每个月开始时（schedule.ts 的 planMonth 调用）：考上的学校到了 9 月开学（education.ts 的 schoolStart）；
 *  中考后在家等着的，满 16 岁出去打工；中风致残在家养病的，到了年纪退休；找了一阵子的工作，到时候上岗 */
export function huntMonth() {
  schoolStart();
  if (S.flags.disabled && S.job === 'seeking' && S.age >= sickRetireAge(S.flags.lastJob || 'clerk')) retire();
  if (S.flags.toWork && S.age >= 16) {
    S.flags.toWork = 0;
    if (!S.school && !S.job) { hire(chance(0.6) ? 'factory' : 'migrant', migrantCity()); eff({ h: -3 }); log(`满了16岁，收拾行李去了${S.loc.city}，进了一家工厂。你是车间里年纪最小的。`, 'ev'); }
  }
  const H = S.flags.hunt; if (!H) return;
  if (S.job !== 'seeking' || S.school || S.flags.disabled) { S.flags.hunt = null; return; } // 已经有了别的去处，或者中风以后干不了活了
  if (nowM() < H.at) return;
  S.flags.hunt = null;
  if (H.home) { hire(H.job); log(`在${placeName()}找到了工作，做了${JOBS[S.job].n}。`, 'ev'); return; }
  hireInCity(H.job);
  log(H.same ? `又找到了一份${JOBS[S.job].n}的工作。` : `找到了一份${JOBS[S.job].n}的工作。`, 'ev');
}

/** 毕业那一年 6 月该出现的升学、毕业抉择 */
export function schoolDecision() {
  return { 初中: 'zhongkao', 高中: 'gaokao', 复读: 'gaokao', 职高: 'vocgrad', 大专: 'graduate', 本科: 'graduate', 硕士: 'graduate' }[S.school];
}

/** 每个月开始时：这个月该出现的抉择（按优先级排，schedule.ts 每月最多排两个） */
// ===== 童年的小抉择 =====
// 让玩家从小就参与：每个抉择有一个年龄窗口，在窗口里大约九成的人会遇到一次（每年概率按窗口长短定）。
// 效果都很小；选了什么记在 S.flags.kid 里，以后可以接着写。
// 性格：选项的 tilt 让「什么样的孩子选什么」不同；apply 里的 shape 是这次经历反过来推一下性格（每次每条轴 0.05–0.15，按默认权重算人群平均大致为 0）
// m：只在公历这几个月出现（暑假、过年、上学的日子），一年累计的概率仍是 p（见 yearly）
const TERM = [9, 10, 11, 12, 1, 3, 4, 5, 6]; // 上学的月份：去掉暑假（7–8 月）和寒假（多在 2 月）
const CHILD: { id: string; a: [number, number]; p: number; c?: () => boolean; m?: number[] }[] = [
  { id: 'kidOut', a: [2, 3], p: 0.7 },
  // 幼儿园第一天：只在入园那个月（满 3 岁那年 9 月，schedule.ts 的 schoolMonth 先写「上幼儿园了」），没上幼儿园的没有
  // 幼儿园第一天（kidKg）不在这里：入园那个月由 schedule.ts 直接排进来
  { id: 'kidClass', a: [5, 7], p: 0.55, c: () => !rural() && S.q >= 2 && !!parentsWord() },
  { id: 'kidSummer', a: [6, 10], p: 0.4, m: [7, 8], c: () => S.flags.lb === 'both' && !!parentsWord() },
  { id: 'kidWallet', a: [7, 10], p: 0.45, m: TERM, c: () => !!S.school },
  { id: 'kidBully', a: [8, 12], p: 0.38, m: TERM, c: () => !!S.school },
  { id: 'kidMoney', a: [8, 13], p: 0.33, m: [1, 2] }, // 压岁钱：春节在 1 月下旬到 2 月中旬
  { id: 'kidCopy', a: [9, 13], p: 0.38, m: TERM, c: () => !!S.school },
  { id: 'kidCrush', a: [12, 14], p: 0.5, c: () => !!S.school },
  // 补习班：「双减」后学科类校外培训的参与率约 13.5%（2023），之前约 24%–36%；城镇是农村的两倍多，收入最高的家庭五成以上（北大教育财政所）
  { id: 'tutor', a: [12, 17], p: 0.6, c: () => (S.school === '初中' || S.school === '高中') && !S.flags.tutor && !!parentsWord() },
];
const kidPick = (id: string, k: string) => { (S.flags.kid ||= {})[id] = k; };

// 没有雇主的工作：不会有别的公司来挖
const SELF_EMP = new Set(['rider', 'driver', 'shop', 'boss', 'farmer']);
// 去大城市闯一闯：老同学在哪座城市（权重）；只去收入比这里高一成以上的（否则「收入↑」不成立）
const BIGCITY_W = { 深圳: 3, 上海: 2.5, 北京: 2, 杭州: 2, 广州: 2.5, 成都: 1.5 };
const bigCities = () => { const inc = placeInc(); return Object.keys(BIGCITY_W).filter(c => BIG[c].inc >= inc * 1.1); };

// 「35岁」每年的概率，按职业分。平均约 1%：在私企干到 48 岁的约一成会遇到（智联招聘：46–50 岁求职者 11.5% 曾因年龄被裁）。
// 互联网最高：2020 年普查城市里信息技术业 40–44 岁的人只有 30–34 岁的 38%，全行业是 70%。各行业的倍数是估计，见 DATA.md「35 岁被裁」
const CUT35: Record<string, number> = { tech: 0.025, clerk: 0.012, sales: 0.01, engineer: 0.008 };

export function monthDecisions() {
  const a = S.age, f = S.fam, d = [], J = JOBS[S.job], working = !!J && J.m > 0;
  // ---- 由状态触发：一出现就排 ----
  if (S.flags.ill && !S.flags.ill.treat) d.push('illness');
  if (S.job === 'seeking' && !S.school && !S.flags.hunt && !S.flags.disabled) { // 中风致残的不再找工作
    // 公务员考试一年一次：上次考完满 12 个月才再问要不要再考，中间这一年在家备考
    if (S.flags.civilRetry && a < 35) { if (nowM() - (S.flags.civilAt ?? -Infinity) >= 12) d.push('civilretry'); }
    else d.push('seek');
  }
  if ((f.mom.alive && f.mom.ill === 1) || (f.dad.alive && f.dad.ill === 1)) { if (a >= 22) d.push('parentcare'); }
  if (weddingKid()) d.push('kidhome');
  // 考上大学（本科、大专）的那个暑假，等开学：升学宴
  const T = S.flags.toSchool;
  if (T && (T.s === '本科' || T.s === '大专') && [7, 8].includes(calMonth()) && once('feast') && !!parentsWord()) d.push('feast');
  // 对方是外省的：结婚后头一个春节，回谁家过年
  const pt = f.married && f.partner && f.partner.alive ? f.partner : null;
  if (pt && pt.home !== S.home.p && S.age - pt.marriedAt <= 2 && [1, 2].includes(calMonth()) && once('newyear')) d.push('newyear');
  // 婚姻出了问题（events.ts 的 marCrisis）：苗头出来三个月，问你怎么办
  if (pt && pt.crisis != null && pt.stay == null && nowM() - pt.crisis >= 3) d.push('split');
  // 选了先这么过着：五年以后、孩子都成年了，再问一次
  if (pt && pt.stay != null && nowM() - pt.stay >= 60 && !kidsAlive().some(k => k.age < 18)) d.push('nest');
  if (S.flags.heirDue && !S.flags.inherited) d.push('heritage');
  // 房子归了你：七七过后（继承后四个月）回去收拾，定下老房子怎么办（oldhome，只问一次）；以后手头紧了再问的只谈钱（inheritedhome）
  const fresh = !!S.inheritedHomes?.some(home => !home.reviewed), firstHome = fresh && once('oldhome');
  if (S.indep && firstHome && nowM() - (S.flags.inhM ?? -Infinity) >= 4) d.push('oldhome');
  else if (S.indep && !firstHome && S.inheritedHomes?.length && monthsSince('inheritedhome') >= 12 &&
    (fresh || liquidBalance() < 0 || loanArrears() > 0)) d.push('inheritedhome');
  if (S.job === 'retired' && once('retireplan') && a <= 75) d.push('retireplan');
  const lb = loanBal(), inc = lb || S.indep ? placeInc() : 0;
  const arrears = lb && loanArrears() >= Math.max(1, loanPayY() / 12 * 2);
  if (arrears && monthsSince('arrears') >= 3) d.push('arrears');
  // 手头紧了（tight.ts）：连续几个月付不起基本开销或者欠款还在涨。房贷断供有自己的抉择（arrears），那时不再问这个
  if (S.indep && !S.school && a >= 18 && !arrears && monthsSince('tight') >= 12 && tightDue(placeInc())) d.push('tight');
  // ---- 童年的小抉择 ----
  if (a <= 14) for (const c of CHILD) if (a >= c.a[0] && a <= c.a[1] && once(c.id) && (!c.m || c.m.includes(calMonth())) && (!c.c || c.c()) && yearly(c.id, c.p, c.m ? c.m.length : 12)) d.push(c.id);
  // ---- 每年一定概率：按月换算 ----
  if (f.married && f.partner && f.partner.alive && canBaby() && yearly('baby', babyP())) d.push('baby');
  if (working && S.loc.kind !== 'big' && a >= 19 && a <= 32 && once('bigcity') && !J.stable && bigCities().length && yearly('bigcity', 0.18)) d.push('bigcity');
  // 每年 1%：在私企干到 48 岁的约一成会遇到（智联招聘：46–50 岁求职者 11.5% 曾因年龄被裁，见 DATA.md）；这一年出过的，裁员名单不再出现（见 layofflist）
  if (J && J.priv && a >= 35 && a <= 48 && once('crisis') && yearly('crisis', CUT35[S.job] ?? 0.01)) d.push('crisis');
  // 跳槽：被别的公司挖，只说得通有雇主的工作（骑手、司机、个体户、小老板、务农不算）
  if (working && J.risk > 0 && !SELF_EMP.has(S.job) && a >= 24 && a <= 50 && gapOK('jobhop', 6) && yearly('jobhop', 0.07 * domK('work'))) d.push('jobhop');
  if (a >= 78 && once('oldcare') && yearly('oldcare', 0.3)) d.push('oldcare');
  if (S.indep && a >= 24 && a <= 65 && !S.flags.sibLoan && sibsAlive().some(s => s.age >= 22) && S.money > inc * 0.6 && gapOK('sibloan', 10) && yearly('sibloan', 0.015)) d.push('sibloan'); // 有兄弟姐妹的人一辈子约被借 0.6 次（估计）
  if (lb && !arrears && !(S.debt > 0) && S.money - inc * 1.5 > Math.max(inc * 0.5, lb * 0.2) && gapOK('prepay', 4) && yearly('prepay', 0.3)) d.push('prepay');
  return d;
}

// 能不能谈结婚：双方都到了法定婚龄（romance.ts 的 wedAgeOK）；谈了一两年（年纪大些的一年就谈）
const marryOK = () => {
  const p = S.fam.dating; if (!p || S.fam.married) return false;
  return wedAgeOK(p) && S.age - p.metAt >= (S.age < 28 && !(mShift() < -2) ? 2 : 1) && waitDone(p);
};
// 说了「再等等」的，等的那件事到了再问你：毕业了、工作满一年、买了房；「还没想好」的一年半以后。
// 等了三年还没等到，也再问一次（「房子还是没买上」）
const waitDone = p => {
  if (!p.wf) return true;
  const m = nowM() - p.wAt;
  if (m >= 36) return true;
  return p.wf === 'grad' ? !S.school && !!p.jk : p.wf === 'job' ? isWorking() && m >= 12 : p.wf === 'house' ? !!S.house : m >= 18;
};
const WAIT_SAID = { grad: '等毕业了再说', job: '等工作稳定了再说', house: '等买了房再说', think: '还没想好' };
const WAIT_DONE = { grad: '上次说等毕业了再说，现在书读完了。', job: '上次说等工作稳定了再说，现在工作也稳当了。', house: '上次说等买了房再说，现在房子有了。', think: '' };

/** 生日那个月：每年判定一次的抉择，schedule.ts 把它们放在这一年随机的一个月 */
export function yearDecisions() {
  const a = S.age, d = [];
  // 谈了一两年，每年谈一次结婚的事（弹出时再查一遍：这期间可能分手、换了人）
  if (marryOK()) d.push('marry');
  // 三十岁起还没结过婚、身边也没人：每五年问一次以后怎么打算，到五十岁（不打算结婚的不再问）
  const last = S.flags.singleAt, never = !S.fam.partner && S.flags.divorced == null && S.flags.widowed == null;
  if (never && !S.fam.dating && !S.cand && S.flags.noWed == null && a >= 30 && a <= 50 && (last == null || a - last >= 5)) d.push('single');
  if (isWorking() && gapOK('layofflist', 4) && listDue()) d.push('layofflist');
  if (a >= 18 && demolDue()) d.push('demolish');
  // 买房：第一次够得着首付的那一年问一次（在这里或者回老家，钱凑得齐、银行也批）。以后买不买是你自己的事，在「行动」里（plans/house.ts）；
  // 对方家里说了没房不能结婚的，求婚被拒以后马上问一次（抉择 marry）
  // 结了婚的、二十八岁以后的，或者说了「等买了房再结婚」、对方家里等着婚房的，才算到了要不要买房的时候
  const dt = S.fam.dating, wedWait = !!dt && (dt.wh === 2 || dt.wf === 'house');
  if (S.flags.houseAsk == null && !S.house && isWorking() && a >= 24 && a <= 50 && (S.fam.married || a >= 28 || wedWait) && canBuy()) d.push('house');
  return d;
}
const canBuy = () => !!houseHere().plan || !!houseHome()?.plan;

// 见家长时，对方家里最在意的那一条当面是什么样子
// 婚礼：在男方老家办。男方是农村的，多半在村里摆流水席（家境好的有一半去县城酒店）；城里的在酒店。
// 桌数看两家的家境；两个人都读过本科的、有一边家里不太同意的，有的干脆旅行结婚（估计）
function wedding(p, cool: boolean) {
  const farm = S.sex === 'M' ? S.home.kind === 'rural' : p.rural, qq = Math.round((S.q + p.q) / 2), pw = parentsWord();
  const trip = chance(cool ? 0.3 : !farm && myEdu() >= 6 && p.edu >= 6 ? 0.15 : 0.04);
  if (trip) {
    p.wedHow = 'trip';
    return `没办酒席，你们去${pick(['云南', '三亚', '西藏', '厦门', '青岛'])}旅行结婚，回来给同事和亲戚发了喜糖。`
      + (cool ? '两边家里都没多说什么。' : pw ? `${pw}嘴上说现在的年轻人就是这样，回头又在老家请亲戚吃了顿饭。` : '');
  }
  if (farm && !(qq >= 4 && chance(0.5))) {
    p.wedHow = 'farm';
    const n = ri(20, 30) + 4 * qq, where = S.sex === 'M' ? '你老家' : `${p.name}老家`;
    return pick([`${where}村口搭起了大棚，流水席从中午吃到天黑，前后坐了${n}桌。`, `${where}请了村里的厨子，连着摆了两天流水席，${n}桌，半个村子的人都来了。`,
      `鞭炮从村头放到村尾。${where}的大棚里摆了${n}桌，你们挨桌敬酒，敬到后来脚都是软的。`]);
  }
  p.wedHow = 'hotel';
  const n = ri(6, 12) + 4 * qq, hp = farm ? '县城最好的那家酒店' : `${S.loc.city}的一家酒店`;
  return pick([`在${hp}摆了${n}桌。司仪讲到一半，${p.name}的眼眶红了。`, `${hp}里摆了${n}桌，大半是两家的亲戚，你认得的不到一半。`,
    `婚礼办在${hp}，${n}桌。敬完一圈酒，你一口菜都没吃上。`]);
}

const MEET_WHY: Record<string, (n: string) => string> = {
  seek: n => `${n}爸妈问你在哪儿上班，你说还在找。一顿饭吃得很安静。`,
  nohouse: n => `${n}爸爸开门见山：“结婚得有房。”`,
  poor: n => `${n}妈妈细细问了你家里的情况，听完没再说话。`,
  rural: n => `${n}妈妈问你老家在哪个村，听完半天没说话。`,
  ill: n => `${n}爸妈问起你家里老人的身体，听完都没接话。`,
  pension: n => `${n}爸妈问你爸妈有没有退休金。你说没有，饭桌上安静了一会儿。`,
  far: n => `${n}妈妈问你老家离这儿多远，听完叹了口气。`,
  age: n => `${n}爸妈看了看你，又看了看${n}，没怎么说话。`,
};

// ===== 抉择 =====
export const DEC = {
  // ---------- 童年的小抉择（时间表见 CHILD） ----------
  kidOut: {
    build: () => ({
      title: '外面的世界', body: `${carer()}第一次带你去广场。那里有很多小孩、很多狗，音乐响得震耳朵。`,
      choices: [{ k: 'run', label: '挣脱大人的手，跑过去', sub: '人际↑', w: 2, tilt: { e: 0.5, r: 0.3 } }, { k: 'hide', label: '躲在大人身后偷偷看', sub: '', w: 2, tilt: { e: -0.4, r: -0.2 } }, { k: 'cry', label: '哭着要回家', sub: '幸福↓', w: 1, tilt: { n: 0.5 } }],
    }),
    apply: k => {
      kidPick('kidOut', k);
      shape(k === 'run' ? { e: 0.12, r: 0.1, n: -0.06 } : k === 'hide' ? { e: -0.12, r: -0.1 } : { n: 0.12 });
      if (k === 'run') { eff({ so: 1, h: 1 }); return chance(0.3) ? '你冲进一群小孩里，摔了一跤，爬起来接着跑。' : '你冲进一群小孩里，不一会儿就跟着他们一起追泡泡。'; }
      if (k === 'hide') { eff({ so: 1 }); return '你攥着大人的衣角看了好久。快回家的时候，终于有个小孩过来拉你一起玩。'; }
      eff({ h: -1 }); return '一只大狗朝你跑过来，你吓得大哭。那天之后，你见到狗就绕着走。';
    },
  },
  kidKg: {
    build: () => ({
      title: '幼儿园第一天', body: `${carer()}把你交给老师，转身要走。`,
      choices: [{ k: 'cry', label: '抱着门框大哭', sub: '', w: 2, tilt: { n: 0.5 } }, { k: 'teacher', label: '拉着老师的手走进去', sub: '人际↑', w: 1.5, tilt: { a: 0.4, c: 0.3 } }, { k: 'toy', label: '看见一屋子玩具，头也不回', sub: '幸福↑', w: 1.5, tilt: { r: 0.4, n: -0.3 } }],
    }),
    apply: k => {
      kidPick('kidKg', k);
      shape(k === 'cry' ? { n: 0.12, e: -0.08 } : k === 'teacher' ? { a: 0.03, c: 0.03, r: -0.1, n: -0.06 } : { e: 0.1, r: 0.1, n: -0.1 });
      if (k === 'cry') { eff({ h: -1 }); return '你哭了一整个上午。第二天还是哭，第三天就和同桌抢起了积木。'; }
      if (k === 'teacher') { eff({ so: 1 }); return '你一直跟在老师身边，放学时老师夸你最乖。'; }
      eff({ h: 1 }); return '你扑向那一屋子玩具。放学来接你的时候，你还不想走。';
    },
  },
  kidClass: {
    build: () => ({
      title: '兴趣班', body: `${parentsWord()}说${S.school ? '' : '上小学前'}要给你报一个兴趣班，问你想学什么。`, fact: '城镇家庭的课外班开销，常常是孩子教育支出里最大的一块',
      choices: [{ k: 'draw', label: '画画', sub: '幸福↑', w: 2, tilt: { e: -0.3 } }, { k: 'piano', label: '钢琴', sub: '学识↑ 家里开销↑', w: S.q >= 4 ? 2 : 0.5, tilt: { c: 0.4 } }, { k: 'swim', label: '游泳', sub: '健康↑', w: 1.5, tilt: { r: 0.3, e: 0.2 } }, { k: 'none', label: '什么都不想学', sub: '', w: 1, tilt: { c: -0.4 } }],
    }),
    apply: k => {
      kidPick('kidClass', k);
      shape(k === 'draw' ? { e: -0.06, r: -0.06 } : k === 'piano' ? { c: 0.1 } : k === 'swim' ? { e: 0.08, r: 0.08 } : { c: -0.1 });
      const fee = placeInc() * (k === 'piano' ? 0.15 : 0.06);
      if (k === 'draw') { eff({ h: 1, money: -fee }); return '每个周末去画画班。你画的太阳总是带着一张笑脸。'; }
      if (k === 'piano') { eff({ kn: 1, h: -1, money: -fee }); return `开始学钢琴。每天练半个小时，${carer()}坐在旁边盯着。`; }
      if (k === 'swim') { eff({ hl: 2, money: -fee }); return '学会了游泳，呛了好几口水，最后能一口气游二十五米。'; }
      eff({ h: 1 }); return `${parentsWord() || '家里'}拗不过你，什么班都没报。周末你在楼下玩到天黑。`;
    },
  },
  tutor: {
    build: () => {
      const fee = tutorFee();
      return {
        title: '补习班', body: `${parentsWord()}打听到一个${S.school === '高中' ? '高考' : '中考'}补习班，问你要不要去。周末和晚上都要上课。`,
        fact: '排除家境和原来成绩的影响后，多数研究发现补习对成绩的作用很小或不显著',
        choices: [
          { k: 'yes', label: '去上', sub: `学识↑一点 每年约${wan(fee)}`, w: (rural() ? 0.4 : 1) * (S.q >= 5 ? 2.5 : S.q === 4 ? 1.2 : S.q === 3 ? 0.6 : 0.2), tilt: { c: 0.4 } },
          { k: 'no', label: '不去了', sub: '', w: 2, tilt: { c: -0.2 } },
        ],
      };
    },
    apply: k => {
      kidPick('tutor', k);
      if (k === 'no') return '你说不用了，周末还是自己在家写作业。';
      S.flags.tutor = calYear(); eff({ money: -tutorFee(), h: -1 });
      return '报了补习班。每周六上午、周三晚上去，坐在一屋子同样背着书包的人中间。';
    },
  },
  kidSummer: {
    build: () => ({
      title: '暑假', body: `${parentsWord()}打电话来，问你暑假要不要去${bothParents() ? '他们' : S.fam.mom.alive ? '她' : '他'}打工的城市。`,
      choices: [{ k: 'go', label: '去', sub: `能见到${parentsWord()}`, w: 3, tilt: { r: 0.3, e: 0.2 } }, { k: 'stay', label: `留在家里陪${carer()}`, sub: '', w: 1, tilt: { a: 0.4 } }],
    }),
    apply: k => {
      kidPick('kidSummer', k);
      shape(k === 'go' ? { r: 0.06, a: -0.04 } : { a: 0.12, r: -0.15 });
      if (k === 'go') { eff({ h: 1, money: -placeInc() * 0.03 }); return `坐了一夜的火车到了城里。${parentsWord()}白天上班，你一个人在出租屋里看电视，晚上${bothParents() ? '一家人' : '两个人'}挤在一张床上。`; }
      eff({ so: 1, h: -1 }); return `留在了家里。暑假里，你和${carer()}一起去地里，晚上坐在院子里乘凉。`;
    },
  },
  kidWallet: {
    build: () => ({
      title: '捡到钱包', body: '放学路上，你在路边捡到一个钱包，里面有两百块钱。',
      choices: [{ k: 'teacher', label: '交给老师', sub: '', w: 3, tilt: { c: 0.4, a: 0.3 } }, { k: 'keep', label: '偷偷留下来', sub: '', w: 1, tilt: { c: -0.5, a: -0.3 }, noWhy: true }, { k: 'back', label: '放回原地', sub: '', w: 1, tilt: { e: -0.3, r: -0.2 } }],
    }),
    apply: k => {
      kidPick('kidWallet', k);
      shape(k === 'teacher' ? { c: 0.04, e: 0.05, n: -0.04 } : k === 'keep' ? { c: -0.15, a: -0.08, n: 0.1 } : { e: -0.12 });
      if (k === 'teacher') { eff({ h: 1, so: 1 }); return '你把钱包交给了老师。失主送来一面锦旗，校长在升旗仪式上念了你的名字。'; }
      if (k === 'keep') { eff({ h: -1 }); return '你把钱藏在了书包夹层里。买了几次零食，每次都心里发慌。'; }
      return '你把钱包放回原地，站在旁边等了好久，没有人来。';
    },
  },
  kidBully: {
    build: () => ({
      title: '看见同学被欺负', body: '课间，几个高年级的学生把你们班一个瘦小的同学堵在了厕所门口。',
      choices: [{ k: 'stand', label: '站出来', sub: '可能挨打', w: 1, tilt: { r: 0.5, a: -0.3 } }, { k: 'tell', label: '跑去告诉老师', sub: '', w: 2, tilt: { c: 0.4 } }, { k: 'ignore', label: '假装没看见', sub: '', w: 2, tilt: { r: -0.4, n: 0.3 } }],
    }),
    apply: k => {
      kidPick('kidBully', k);
      shape(k === 'stand' ? { r: 0.15, a: -0.12, n: -0.06 } : k === 'tell' ? { c: 0.03, a: 0.06, n: -0.04 } : { n: 0.08, r: -0.08 });
      if (k === 'stand') { if (chance(0.4)) { eff({ hl: -1, so: 1 }); return '你冲上去，被推倒在地上，膝盖破了。那个同学后来成了你的好朋友。'; } eff({ so: 1, h: 1 }); return '你冲上去大喊了一声，那几个人骂骂咧咧地走了。'; }
      if (k === 'tell') { eff({ so: 1 }); return '老师来了，把那几个学生带去了办公室。'; }
      eff({ h: -2 }); return '你低着头走开了。那天晚上，你一直想着那个同学的眼神。';
    },
  },
  kidMoney: {
    build: () => ({
      title: '压岁钱', body: `过年收了${S.q >= 4 ? '一千多' : S.q >= 2 ? '几百' : '一百多'}块压岁钱。这一次，${carer()}说让你自己做主。`,
      choices: [{ k: 'save', label: '存起来', sub: '', w: 2, tilt: { c: 0.5, r: -0.2 } }, { k: 'buy', label: '买那个想要很久的东西', sub: '幸福↑', w: 2, tilt: { c: -0.4, r: 0.2 } }, { k: 'give', label: `交给${carer()}`, sub: '', w: 1, tilt: { a: 0.4 } }],
    }),
    apply: k => {
      kidPick('kidMoney', k);
      shape(k === 'save' ? { c: 0.1, r: -0.06 } : k === 'buy' ? { c: -0.1, r: 0.06 } : { a: 0.08, c: -0.08 });
      if (k === 'save') { eff({ h: 1 }); return '你把钱存进了一个小猪存钱罐，每隔几天就摇一摇听听响。'; }
      if (k === 'buy') { eff({ h: 1 }); return `用压岁钱买了${pick(['一套乐高', '一个游戏机', '一双新球鞋', '一大堆漫画书'])}，高兴了一整个寒假。`; }
      eff({ so: 1 }); const w = carer(); return `你把钱交给了${w}。${/[爸爷公]/.test(w) ? '他' : '她'}说帮你存着，以后给你交学费。`;
    },
  },
  kidCopy: {
    build: () => ({
      title: '抄作业', body: '同桌把作业本推过来：「快抄，课代表马上要收了。」',
      choices: [{ k: 'copy', label: '抄', sub: '', w: 2, tilt: { c: -0.5 } }, { k: 'self', label: '不抄，自己写', sub: '学识↑', w: 1.5, tilt: { c: 0.5, a: -0.2 } }, { k: 'look', label: '只看看思路', sub: '', w: 1.5 }],
    }),
    apply: k => {
      kidPick('kidCopy', k);
      shape(k === 'copy' ? { c: -0.12, a: 0.05 } : k === 'self' ? { c: 0.12, a: -0.08 } : {});
      if (k === 'copy') { eff({ kn: -1, h: 1 }); return chance(0.3) ? '你们俩错得一模一样，被老师一眼看了出来，罚抄了十遍。' : '你飞快地抄完，交了上去。'; }
      if (k === 'self') { eff({ kn: 1, h: -1 }); return '你埋头自己写完，交得最晚，对的却最多。'; }
      eff({ kn: 0.5 }); return '你看了看同桌的思路，自己算了一遍，才明白那道题是怎么回事。';
    },
  },
  kidCrush: {
    build: () => ({
      title: '喜欢的人', body: `你发现自己总是忍不住看班里的${meetCrush().name}。`,
      choices: [{ k: 'note', label: '递一张纸条', sub: '', w: 1, tilt: { r: 0.5, e: 0.3 } }, { k: 'secret', label: '藏在心里', sub: '', w: 3, tilt: { e: -0.3, n: 0.3 } }, { k: 'friend', label: '告诉最好的朋友', sub: '', w: 1, tilt: { e: 0.4 } }],
    }),
    apply: k => {
      kidPick('kidCrush', k);
      if (k === 'note') { if (chance(0.4)) { S.flags.crushOk = 1; shape({ r: 0.1, e: 0.1 }); eff({ h: 1 }); return '对方回了一张纸条，只有三个字：「我也是。」你把它夹在了日记本里。'; } shape({ r: 0.1, n: 0.08 }); eff({ h: -2 }); return '纸条被传到了一半，落在了班主任手里。'; }
      if (k === 'secret') { shape({ e: -0.04, r: -0.05 }); return '你什么都没说。毕业那天，你看着那个人的背影，想了很久。'; }
      if (chance(0.5)) { shape({ n: 0.1, e: -0.05 }); eff({ h: -2 }); return '第二天，全班都知道了。'; }
      shape({ e: 0.1, a: 0.06 }); eff({ so: 1 }); return '最好的朋友帮你保守了秘密，还帮你打听到了对方喜欢什么。';
    },
  },

  zhongkao: {
    fork: true,
    build: () => {
      const back = !!S.flags.mig && !S.flags.migBack && chance(0.6);
      // 51 ≈ 参加中考的学生学识中位数（模拟测得）；家境、城乡都已经在学识里了。普高招生约占初中毕业生的 62%（2025）
      const p = clamp(0.68 + (S.st.kn - 51) / 30, 0.08, 0.97);
      const pass = chance(p);
      const body = (back ? `因为户口不在${S.loc.city}，你回到老家${placeName(S.home)}参加中考。` : '') + (pass ? '中考成绩出来了，分数够上普通高中。' : '中考成绩出来了，差了一些，没够上普通高中的分数线。');
      let choices = pass ? [
        { k: 'gao', label: '读普通高中，三年后考大学', sub: '学识↑ 压力↑', w: 9 },
        { k: 'voc', label: '去读职高，早点学门手艺', sub: '三年后就能工作', w: 1, tilt: { c: -0.3 } },
      ] : [
        { k: 'voc', label: '读职高或中专', sub: '学一门技术', w: 6 },
        { k: 'redo', label: '复读一年，再考一次', sub: '学识↑ 幸福↓', w: 2, tilt: { c: 0.5 } },
        // 不满 16 岁不能招用（《劳动法》第15条）：先在家待着，满 16 岁再出去
        { k: 'work', label: S.age < 16 ? '不读了，在家待到16岁再出去打工' : '不读了，出去打工', sub: S.age < 16 ? '满16岁才能进厂' : '早点赚钱', w: S.q <= 2 ? 2 : 0.5, tilt: { c: -0.3, r: 0.3 } },
      ];
      if (S.flags.zkRedo) choices = choices.filter(c => c.k !== 'redo');
      return { title: '中考', body, fact: '2025年普通高中与中职招生之比约为74:26（教育部；若计入技工学校约为67:33）', choices, ctx: { back } };
    },
    apply: (k, ctx) => {
      if (ctx.back) { S.flags.migBack = 1; moveTo(S.home); }
      S.edu = Math.max(S.edu, 2);
      // 9 月开学（education.ts 的 admit）
      if (k === 'gao') {
        const t = S.flags.hs = hsTier(), name = HS_NAME[t](S.loc.city, S.loc.kind === 'rural');
        admit('高中', 3, undefined, schoolRows(name, '高中'));
        return { t: t === 'normal' ? `考上了${name}，九月开学。` : `分数够上了${name}，九月开学。`, pic: 'high' };
      }
      if (k === 'voc') { const mj = pick(['数控技术', '汽车维修', '电子商务', '学前教育', '护理', '烹饪', '计算机应用']); admit('职高', 3, undefined, schoolRows(vocSchool(), '职高', mj)); return { t: `报了职业高中，学${mj}，九月开学。`, pic: 'voc' }; }
      if (k === 'redo') { S.flags.zkRedo = 1; S.school = '初中'; S.schoolEnd = calYear() + 1; eff({ kn: 5, h: -5 }); return '又回到初三的教室，坐在一群比你小一岁的同学中间。'; }
      S.school = null;
      if (S.age < 16) { S.flags.toWork = 1; return '不读了。还不满16岁，工厂不收，先在家帮着干点活，等满了16岁再出去。'; } // 满 16 岁那个月出去（huntMonth）
      hire(chance(0.6) ? 'factory' : 'migrant', migrantCity()); eff({ h: -3 });
      return `收拾行李去了${S.loc.city}，进了一家工厂。你是车间里年纪最小的。`;
    },
  },

  gaokao: {
    fork: true,
    build: () => {
      const hp = S.home.p, P = PBY[hp], L = gkLines(hp);
      const rank = gkRank(), score = gkScore(rank, hp);
      const cands = gkCandidates(rank, hp, score);
      const n = Math.round(NATION.gaokao * P.b / BIRTH_TOTAL), pos = Math.max(1, Math.round(n * rank));
      const line = score >= L.special ? '过了特控线' : score >= L.benke ? '过了本科线' : score >= L.zhuanke ? '只过了专科线' : '没过专科线';
      const redoW = score < L.benke ? 1.5 : 0.4;
      const choices: Choice[] = [{ k: "apply", label: '填报志愿', w: score >= L.zhuanke ? 6 : 0.5, off: !cands.length }];
      if (S.school !== '复读') choices.push({ k: 'redo', label: '复读一年', sub: '学识↑ 幸福↓', w: redoW, tilt: { c: 0.5 } });
      choices.push({ k: 'work', label: '不读了，去工作', sub: '早点赚钱', w: score < L.zhuanke ? 3 : 0.5, tilt: { c: -0.3, r: 0.2 } });
      return {
        title: '高考', form: 'zhiyuan',
        body: (gkShock() || '') + `你在${P.n}参加高考，考了${score}分（满分${L.total}），全省排名约第${pos.toLocaleString('zh-CN')}名（前${(rank * 100).toFixed(rank < 0.01 ? 2 : 1)}%）。今年${P.n}的特控线${L.special}分、本科线${L.benke}分、专科线${L.zhuanke}分。你${line}。`,
        fact: NATION.gaokaoFact || '2026年全国高考报名人数为1290万（教育部）',
        choices, ctx: { rank, score, cands },
      };
    },
    apply: (k, ctx) => {
      S.edu = Math.max(S.edu, 3);
      if (!(lastDoc('school')?.marks || []).length) markDoc('school', '已毕业', 'blue'); // 高中的学籍卡：高考那年毕业（复读的不再盖）
      if (k === 'redo') { S.school = '复读'; S.schoolEnd = calYear() + 1; eff({ kn: 4, h: -6 }); return '回到高三，又过了一年每天只睡六个小时的日子。'; }
      if (k === 'work') { S.school = null; hireInCity(wpick({ factory: 2, migrant: 2, rider: 1, sales: 1.5, shop: 0.5 })); return `没有再读书，去了${S.loc.city}，做了${JOBS[S.job].n}。`; }
      const sel = k === 'apply' ? gkAutoApps(ctx) : JSON.parse(k.slice(6));
      const apps = sel.apps.map(a => ({ c: ctx.cands[a.i], major: a.major }));
      const r = gkResolve(apps, ctx.score, sel.adjust, S.home.p);
      if (r.ok) return enroll(r.c, r.major, r.adjusted);
      S.flags.slip = { score: ctx.score };
      S.queue.unshift({ at: S.t, type: 'dec', id: 'slip' });
      return { t: r.rejected ? `${r.rejected.name}投了你的档，但想读的专业没录上，你又没有服从调剂，被退档了。` : '所有志愿都没有录取，滑档了。', k: 'bad' };
    },
  },

  slip: {
    fork: true,
    build: () => {
      const L = gkLines(S.home.p), sc = (S.flags.slip || {}).score || 0;
      const ch: Choice[] = [{ k: 'redo', label: '复读一年', sub: '明年再考', w: 3, tilt: { c: 0.5 } }];
      if (sc >= L.zhuanke) ch.push({ k: 'zhuan', label: '参加征集志愿，读一所还有空位的高职', sub: '专科', w: 2 });
      ch.push({ k: 'work', label: '不读了，去工作', sub: '', w: 1, tilt: { c: -0.3, r: 0.2 } });
      return { title: '滑档之后', body: '本科批没有被录取。征集志愿里还剩一些学校有空位，也可以复读一年。', choices: ch };
    },
    apply: k => {
      if (k === 'redo') { S.school = '复读'; S.schoolEnd = calYear() + 1; eff({ kn: 4, h: -6 }); return '决定复读。'; }
      if (k === 'work') { S.school = null; hireInCity(wpick({ factory: 2, migrant: 2, sales: 1.5 })); return `去了${S.loc.city}，做了${JOBS[S.job].n}。`; }
      const P = PBY[S.home.p], city = pick(P.cities);
      return enroll({ name: `${city}的一所高职`, city, prov: S.home.p, tier: 'zhuan', attr: '' }, pick(['护理', '电子商务', '会计', '机械工程', '计算机']), false);
    },
  },

  // 考上大学的那个暑假（7–8 月，等开学）：办不办升学宴。花的钱和收的礼都走家里的账（开学时从里面交学费）；
  // 收下的礼，以后亲戚家的孩子考上了要还回去（回响 feastBack），自己的孩子考上时会想起这一回（kidFeast）
  feast: {
    build: () => {
      const T = S.flags.toSchool, u = S.flags.uni, rur = S.home.kind === 'rural', inc = placeInc(S.home), pw = parentsWord();
      if (!T || !pw) return null;
      const good = !!u && ['985', '211', 'ben1'].includes(u.tier), zhuan = T.s === '大专', debt = (S.famDebt || 0) > inc * 0.5;
      const n = rur ? ri(15, 30) : ri(6, 12);
      const k1000 = (x: number) => Math.round(x / 1e3) * 1e3;
      const big = { cost: k1000(inc * (rur ? 0.5 : 0.3)), gift: k1000(inc * (rur ? 1.1 : 0.55) * (good ? 1.2 : zhuan ? 0.7 : 1)) };
      const small = { cost: k1000(inc * 0.12), gift: k1000(inc * 0.3) };
      return {
        title: '升学宴',
        body: `${u ? `${u.name}的` : ''}录取通知书到了。${pw}说要请亲戚朋友吃顿饭${rur ? '，村里已经有人在问哪天摆酒' : ''}。${debt ? '家里还欠着钱。' : ''}`,
        fact: '不少地方三令五申，禁止公职人员操办或参加“升学宴”“谢师宴”',
        choices: [
          { k: 'big', label: rur ? `在村里摆${n}桌流水席` : `在饭店订${n}桌，亲戚朋友都请`, sub: `花约${wan(big.cost)}，收礼约${wan(big.gift)}；收下的人情，以后都要还`, w: (rur ? 3 : 0.8) * (good ? 1.5 : zhuan ? 0.5 : 1), tilt: { e: 0.4 } },
          { k: 'small', label: '只请几桌至亲，再请老师吃顿谢师宴', sub: `花约${wan(small.cost)}，收礼约${wan(small.gift)}`, w: rur ? 1.2 : 2 },
          { k: 'none', label: '不办了', sub: `不花钱，也不欠人情${rur ? '；村里会有人说闲话' : ''}`, w: (rur ? 0.4 : 1) * (debt ? 3 : 1), tilt: { e: -0.3, c: 0.2 } },
        ],
        ctx: { n, rur, big, small, pw },
      };
    },
    apply: (k, c) => {
      const who = pick(['表舅', '二姨', '大伯', '三叔', '姑父', '小姨']), pw = c.pw;
      const host = S.fam.dad.alive && !(S.flags.parDiv && S.flags.parDivWith === 'mom') ? 'dad' : 'mom';
      const per = c.rur ? (k === 'big' ? 500 : 1000) : (k === 'big' ? 1000 : 2000);
      S.flags.feast = { k, at: S.age, who, x: per, host };
      if (k === 'none') {
        eff({ h: -1 });
        return c.rur ? `没办酒。${pw}说，办了也是收了礼再还回去，不如省下来给你当生活费。村里有人说闲话，说考上了大学都不请客。`
          : pick([`没办酒，一家人在家里吃了顿饭。${pw}给你包了个红包，比哪一年的压岁钱都厚。`, `没办酒。${pw}把录取通知书拍了照，发在了家族群里，底下一排「恭喜」。`]);
      }
      const m = k === 'big' ? c.big : c.small;
      eff({ money: m.gift - m.cost, h: k === 'big' ? 4 : 2, so: k === 'big' ? 3 : 1 });
      // 小时候留守的：在外打工的那一位（还在世的）特意回来
      const out = S.flags.lb ? (S.flags.lbWho === 'dad' ? (S.fam.dad.alive ? '爸爸' : null) : S.flags.lbWho === 'mom' ? (S.fam.mom.alive ? '妈妈' : null) : parentsWord()) : null;
      const lb = out ? `在外打工的${out}特意请了假回来。` : '';
      const drunk = host === 'dad'
        ? (S.home.kind === 'rural' || S.q <= 2 ? '爸爸挨桌敬酒，喝到最后，拉着你的手说：「我这辈子没读成书……」话没说完，就趴在了桌上。' : `爸爸挨桌敬酒，逢人就说「我${S.sex === 'M' ? '儿子' : '闺女'}」，说了一晚上，后面的话一直没说出来。`)
        : '妈妈忙了一整天，散席以后一个人坐在门口数礼金，数着数着就哭了。';
      if (k === 'big') return { t: (c.rur ? `${calMonth() === 7 ? '七月底' : '八月初'}，在村里摆了${c.n}桌流水席。厨子是从镇上请的，院子里的大锅从早上烧到天黑。来的人里有一半你叫不上名字，每个人都拍着你的肩膀说「有出息」。`
        : `在饭店订了${c.n}桌，门口立着一块牌子，印着你的照片和录取的学校。亲戚、${pw}的同事、你的班主任都来了。`) + lb + drunk + `礼金一共${wan(m.gift)}，${pw}一笔一笔记在礼簿上，说这些都是以后要还的。`, k: 'good' };
      return { t: `只请了几桌至亲，又请班主任和几个任课老师吃了顿谢师宴。${lb}班主任喝了两杯，拍着你的肩膀说：「到了大学，别忘了回来看看。」${host === 'dad' ? pick(['回家的路上，爸爸一直哼着歌。', '爸爸给每个老师都敬了酒，一句话说了好几遍：「孩子交给你们，我们放心。」', '那天爸爸穿了一件新衬衫，领子上的标签都没剪。']) : pick(['回家的路上，妈妈一直挽着你的胳膊。', '妈妈给每个老师都塞了一包喜糖，自己一口没吃。'])}`, k: 'good' };
    },
  },

  vocgrad: {
    fork: true,
    build: () => ({
      title: '职高毕业', body: '三年职高读完了。', fact: '技术工人是中国制造业长期紧缺的岗位',
      choices: [{ k: 'skilled', label: '进厂当技术工人', sub: '收入稳定', w: 2, tilt: { r: -0.2 } }, { k: 'zhuan', label: '考高职，读大专', sub: '再读三年', w: 4, tilt: { c: 0.4 } }, { k: 'city', label: '去大城市打工', sub: '', w: 1.5, tilt: { r: 0.3, e: 0.2 } }],
    }),
    apply: k => {
      S.edu = Math.max(S.edu, 4); S.school = null; markDoc('school', '已毕业', 'blue'); gradDoc(4);
      if (k === 'skilled') { hireInCity('skilled'); return `在${S.loc.city}的一家工厂当了技术工人。`; }
      if (k === 'zhuan') { const L = cityLoc(S.home.p, PBY[S.home.p].cities[0]); admit('大专', 3, L); return `考上了${L.city}的一所高职，九月开学。`; }
      hire(wpick({ migrant: 2, rider: 1, factory: 2, sales: 1 }), migrantCity()); return `去了${S.loc.city}，做了${JOBS[S.job].n}。`;
    },
  },

  graduate: {
    fork: true,
    build: () => {
      const lv = { 大专: 5, 本科: 6, 硕士: 7 }[S.school], top = ['top', '211'].includes(S.flags.tier);
      const ch = [];
      // 深造率：中上游 985 约 53%–75%，211 约 50%–64%，地方本科国内读研约 14%（各校就业质量报告、麦可思）
      if (lv === 6) ch.push({ k: 'kaoyan', label: S.flags.tier === 'top' || S.flags.tier === '211' ? '读研（保研或考研）' : '考研', sub: '再读三年', w: { top: 9, '211': 6, ben1: 3, ben: 2.5 }[S.flags.tier] || 2, tilt: { c: 0.4 } });
      ch.push({ k: 'civil', label: '考公务员或事业编', sub: '稳定，但竞争激烈', w: 2, tilt: { r: -0.3, c: 0.2 } });
      ch.push({ k: 'big', label: '去大城市找工作', sub: '工资高，房租也高', w: top ? 4 : 2, tilt: { r: 0.3, e: 0.2 } });
      const U = S.flags.uni;
      if (U && U.prov !== S.home.p && !BIG[U.city]) ch.push({ k: 'stay', label: `留在${U.city}工作`, sub: '读了几年书，已经熟悉这座城市', w: 2 });
      ch.push({ k: 'home', label: awayFromHome() ? '回家乡找份工作' : '留在家乡找份工作', sub: '离家近，节奏慢', w: 2, tilt: { r: -0.2 } });
      return { title: '毕业去向', body: `${S.school}毕业了。${S.flags.major ? `你学的是${S.flags.major}。` : ''}`, fact: '2026届全国高校毕业生预计为1270万人', choices: ch, ctx: { lv } };
    },
    apply: (k, ctx) => {
      S.edu = Math.max(S.edu, ctx.lv); S.school = null; gradDoc(ctx.lv);
      const top = ['top', '211'].includes(S.flags.tier);
      if (k === 'kaoyan') {
        // 考研总体录取率约 27%–32%（2024–2025）；名校有推免名额，成功率高得多
        const base = { top: 0.75, '211': 0.6, ben1: 0.38, ben: 0.3, zhuan: 0.15 }[S.flags.tier] || 0.3;
        if (chance(clamp(base + (S.st.kn - 62) / 50, 0.08, 0.92))) { admit('硕士', 3); return { t: base >= 0.6 && chance(0.5) ? '拿到了保研名额，免试读研。' : '考上了研究生。', k: 'good', pic: 'master' }; }
        quitJob(); return { t: '考研差了几分，没上线。先找工作吧。', k: 'bad', f: '2026年考研报名343万人，2025年硕士招生123.7万人' };
      }
      if (k === 'civil') return civilTry();
      // 毕业即失业：16–24 岁（不含在校生）调查失业率 2026 年 8 月为 18.9%
      // 毕业半年后未落实去向：双一流 8.1%、地方本科 14.4%、高职 11.9%（麦可思 2024/2025 届）
      if (chance({ top: 0.08, '211': 0.09, ben1: 0.13, ben: 0.145, zhuan: 0.12 }[S.flags.tier] || 0.14)) { if (k === 'big') { const city = wpick({ 深圳: 3, 上海: 3, 北京: 3, 杭州: 2, 广州: 2, 成都: 1.5 }); moveTo(cityLoc(BIG[city].p, city)); } else if (k === 'home') moveTo(homeCity()); quitJob(); return { t: `投了几十份简历，毕业时还没有找到工作。`, k: 'bad', f: '2024届本科毕业生半年后去向落实率：“双一流”高校91.9%，地方本科85.6%（麦可思）' }; }
      if (k === 'big') { const city = wpick({ 深圳: 3, 上海: 3, 北京: 3, 杭州: 2, 广州: 2, 成都: 1.5 }); moveTo(cityLoc(BIG[city].p, city)); hire(gradJob(true)); return `去了${city}，成了一名${JOBS[S.job].n}。`; }
      if (k === 'stay') { hire(gradJob(false)); return `留在了${S.loc.city}，做了${JOBS[S.job].n}。`; }
      const back = awayFromHome();
      moveTo(homeCity()); hire(gradJob(false)); return `${back ? '回到' : '留在'}${S.loc.city}，做了${JOBS[S.job].n}。`;
    },
  },

  // 考了三次还没考上的不再问：只剩「不考了」，不弹窗（lifecycle.ts 的 openDec），时间线上写放下了考公的书
  civilretry: {
    build: () => ({ title: '再考一次？', body: `你已经考了${S.flags.civilN || 1}次公务员，这一年都在家里备考。`, choices: [{ k: 'again', label: '再考一年', sub: '全职备考', w: 2, tilt: { r: -0.4, c: 0.3 }, off: (S.flags.civilN || 1) >= 3 }, { k: 'stop', label: '不考了，去找工作', sub: '', w: 3 }] }),
    apply: k => {
      if (k === 'again') { S.flags.civilN = (S.flags.civilN || 1) + 1; return civilTry(); }
      S.flags.civilRetry = 0; hireInCity(gradJob(S.loc.kind === 'big'));
      return `${(S.flags.civilN || 1) >= 3 ? `考了${S.flags.civilN}次，还是差一点。` : ''}放下了考公的书，做了${JOBS[S.job].n}。`;
    },
  },

  seek: {
    // 一生最多问两次、隔六年以上（askAgain）；别的时候顺其自然：降低要求，找份普通工作
    quiet: () => askAgain('seek', 2, 6) ? false : 'any',
    build: () => S.job !== 'seeking' || S.flags.disabled ? null : ({
      title: '还没有工作', body: `${asked('seek') ? '你又没有工作了' : '你现在没有工作'}。${cashLeft()}。`,
      // 人就在老家的，「回老家」换成在当地托亲戚朋友打听
      choices: [{ k: 'gig', label: '先送外卖或跑网约车', sub: '马上有收入', w: 0.7, tilt: { r: 0.5 } }, { k: 'any', label: '降低要求，找份普通工作', sub: '', w: 3.5 }, { k: 'home', label: awayFromHome() ? '回老家' : '托亲戚朋友打听', sub: '', w: 1, tilt: { r: -0.4 } }],
    }),
    // 送外卖、跑网约车马上能上岗，回家种地也是；其余要找一阵子（HUNT），找到以前仍是待业、没有工资，到时候由 huntMonth 上岗
    apply: k => {
      if (k === 'gig') return gig();
      const lj = S.flags.lastJob;
      if (k === 'any') {
        const same = lj && !['boss', 'shop', 'farmer'].includes(lj) && chance(0.6);
        S.flags.hunt = { at: nowM() + ri(...HUNT.any), job: same ? lj : S.edu >= 5 ? wpick({ clerk: 3, sales: 2 }) : wpick({ factory: 2, sales: 1, migrant: 1, shop: 0.5 }), same: same ? 1 : 0 };
        return null;
      }
      const away = awayFromHome();
      moveTo(S.home);
      const job = S.home.kind === 'rural' ? (chance(0.5) ? 'farmer' : 'shop') : wpick({ clerk: 1, sales: 1, shop: 1 });
      if (job === 'farmer') { hire(job); return away ? `回到了${placeName()}，帮家里种地。` : '先在家帮着种地。'; }
      S.flags.hunt = { at: nowM() + ri(...HUNT.home), job, home: 1 };
      return away ? `回到了${placeName()}，托亲戚朋友打听工作。` : '托亲戚朋友打听工作。';
    },
  },

  bigcity: {
    fork: true,
    build: () => {
      if (!isWorking() || S.loc.kind === 'big') return null;
      const ok = bigCities(); if (!ok.length) return null;
      const city = wpick(ok.map(c => [c, BIGCITY_W[c]]));
      const r = BIG[city].inc / placeInc();
      return {
        title: '去大城市闯一闯？', body: `老同学在${city}，说那边机会多。${city}的收入水平大约是你这里的${r.toFixed(1)}倍，房租也贵得多。`,
        choices: [{ k: 'go', label: `去${city}`, sub: '收入↑ 房租↑ 离家更远', w: 2, tilt: { r: 0.4, e: 0.2 } }, { k: 'stay', label: '留在这里', sub: '', w: 3 }], ctx: { city },
      };
    },
    apply: (k, ctx) => {
      if (k === 'stay') return null;
      const keep = ['clerk', 'tech', 'engineer', 'sales', 'rider', 'driver', 'nurse'].includes(S.job) ? S.job : wpick({ rider: 1, factory: 2, migrant: 1.5, clerk: S.edu >= 5 ? 3 : 0.5, sales: 1.5 });
      hire(keep, cityLoc(BIG[ctx.city].p, ctx.city)); eff({ so: -3 });
      return `拖着行李箱到了${ctx.city}，做了${JOBS[S.job].n}。`;
    },
  },

  crisis: {
    fork: true,
    build: () => {
      if (!(JOBS[S.job] && JOBS[S.job].priv)) return null;
      const ch: Choice[] = [{ k: 'same', label: '找类似的工作，接受降薪', sub: '', w: 3, tilt: { c: 0.3 } }, { k: 'gig', label: '先去送外卖或开网约车', sub: '', w: 1.5, tilt: { r: 0.3 } }, { k: 'boss', label: '拿补偿金自己创业', sub: '风险很大', w: 1, tilt: { r: 0.8 } }];
      if (awayFromHome()) ch.push({ k: 'home', label: '回老家', sub: '', w: 1, tilt: { r: -0.4 } }); // 人就在老家的没有这一项
      const why = [loanBal() ? `房贷还欠${wan(loanBal())}` : '', kidsAlive().some(k => k.age < 18) ? '孩子还在上学' : ''].filter(x => x).join('，');
      return {
        title: '35岁', body: `公司“降本增效”，你所在的部门被裁撤了。你${S.age}岁了${why ? '，' + why : ''}。`,
        fact: '不少企业招聘时会写明“35岁以下”，这被称为“35岁门槛”；国考的年龄上限已在2025年度放宽到38岁',
        choices: ch,
      };
    },
    apply: k => {
      const comp = severance(); // 部门被裁撤：N+1 经济补偿
      eff({ h: -6, money: comp });
      logLater(`公司按工龄给了${wan(comp)}的经济补偿。`);
      if (k === 'same') { if (chance(0.55)) { hire(S.job); raise(0.8); return '投了上百份简历，几个月后找到了一份类似的工作，工资降了两成。'; } quitJob(); return { t: '投了上百份简历，大多数没有回音。', k: 'bad' }; }
      if (k === 'gig') return gig();
      if (k === 'boss') { eff({ money: -placeInc() * 1.5 }); hire(wpick({ boss: 1, shop: 2 })); return `拿出积蓄开了一家${pick(['奶茶店', '小饭馆', '便利店', '培训工作室', '网店'])}。`; }
      hire(wpick({ clerk: 2, sales: 1, shop: 1 }), homeCity()); const pw = parentsWord();
      return `回到了${S.loc.city}，做了${JOBS[S.job].n}。工资少了一大截，${pw ? `但离${pw}近了` : '但回到了熟悉的地方'}。`;
    },
  },

  // 跳槽不算岔路口：只是工资高一点、忙一点。一生最多问两次：第一次有人来挖你，和过了三十五岁还有人来挖你（第一次在三十五岁以前的）；
  // 别的时候就是留在原来的地方
  jobhop: {
    quiet: () => {
      const r = S.flags.asks?.jobhop;
      if (r && !(r.n === 1 && r.a < 35 && S.age >= 35 && S.age - r.a >= 8)) return 'stay';
      askAgain('jobhop', 2, 0); return false;
    },
    build: () => {
      if (!isWorking() || SELF_EMP.has(S.job)) return null;
      const w = S.wageK, x = raise(RAISE.hop); S.wageK = w; // 先算一下能涨多少（不消耗随机数），选了跳槽时 apply 里照样再涨一次
      const more = x >= 1.1 ? '一成多' : x >= 1.06 ? '一成左右' : '一点';
      return {
        title: '跳槽？', body: asked('jobhop') ? `${S.age}岁了，还有公司来挖你。这一行你干了${Math.max(1, Math.floor(S.jobY || 0))}年，对方开的工资高${more}，活也更多。` : `另一家公司来挖你，工资高${more}，但听说更忙。`,
        choices: [{ k: 'hop', label: '跳槽', sub: '收入↑ 健康↓', w: 2, tilt: { r: 0.3 } }, { k: 'stay', label: '留在原来的地方', sub: '', w: 3, tilt: { a: 0.2 } }, { k: 'boss', label: '干脆辞职自己干', sub: '风险很大', w: 0.4, tilt: { r: 0.5 } }],
        ctx: { more },
      };
    },
    apply: (k, c) => {
      if (k === 'stay') return null;
      // 涨工资统一走 raise（career.ts）：涨得多的人越往上越难涨，实际涨幅可能不到 RAISE.hop
      if (k === 'hop') { const w = S.wageK; hire(S.job); S.wageK = w; raise(RAISE.hop); eff({ hl: -2 }); return `跳槽到了新公司，工资涨了${c.more}。`; }
      eff({ money: -placeInc() * 1.2 }); hire(wpick({ boss: 1, shop: 1.5 })); return '辞了职，和朋友合伙做起了生意。';
    },
  },

  // 遇见了一个人：要不要在一起（一两年才遇见一个，见 romance.ts 的 meetMonth）。相亲时一次介绍两个（S.cand2）：一个条件好、一个合得来。
  // 不是个个都停下来问：一见如故的、条件很扎眼的（有编制、有房、家境很好，占两样）、老同学重新联系上的；还聊得来的，在第一次心动、
  // 你自己把时间放在了恋爱上、说了想找个人、单身了好几年的时候也问；一次介绍两个的相亲一生问两次。
  // 别的就是认识了一个人、见过几面、没了下文（drift：不追，维持现状；不替你「主动追求」）
  romance: {
    quiet: () => {
      const p = S.cand; if (!p || p.how === 'reunion') return false;
      // 说了「想找个人」（抉择 single）的两年里，家里介绍来的都问
      const look = S.flags.look != null && nowM() < S.flags.look;
      if (S.cand2) return look || askAgain('blind2', 2, 3) ? false : 'drift';
      const n = S.flags.romAsk || 0, cond = Number(bianzhi(p.jk)) + Number(!!p.house) + Number(p.q >= 5);
      // 玩家自己把格子放在了「恋爱」上（没选的格子每年按处境自动分，不算）；二十四岁以后单身了四年以上
      const mine = (S.slots || []).some((k, i) => k === 'love' && S.slotPin?.[i]);
      const ends = (S.loves || []).filter(l => l.kind === 'love').map(l => l.end ?? l.div ?? l.died ?? S.age);
      const alone = S.age >= 24 && S.age - Math.max(18, ...ends) >= 4;
      if (p.fit < 0.75 && cond < 2 && !((!n || mine || look || alone) && p.fit >= 0.5)) return 'drift';
      S.flags.romAsk = n + 1; return false;
    },
    build: () => {
      const p = S.cand, q = S.cand2;
      if (!p || S.fam.married || S.fam.dating) { S.cand = S.cand2 = null; return null; }
      const later: Choice = { k: 'later', label: '现在不想谈恋爱', sub: S.school ? '先把书读完，毕业以前不再考虑' : '先顾好眼前的事，这一年不再考虑', w: S.school ? 0.3 : 0.15, tilt: { c: 0.3, e: -0.3 } };
      // 成的可能：本人和家里综合起来，取整到一成
      const odds = x => `对方也有意的可能：约${'一二三四五六七八九'[clamp(Math.round(mutualP(x) * 10), 1, 9) - 1]}成`;
      const fact = '成不成，看你们合不合得来，也看你和你家的条件。';
      if (q) {
        // 相亲：两个人并排放在一张表上
        const A = partnerBrief(p), B = partnerBrief(q);
        const card: [string, string, string?][] = [['', p.name, q.name], ...A.map(([k, v], i): [string, string, string] => [k, v, B[i][1]]), ['见了一面', feelWord(p), feelWord(q)]];
        const fa = famView(p), fb = famView(q), why = v => v.bad || v.good || '人看着挺好'; // 两个人放在一起说，每人只说最要紧的一句
        const say = fa.who ? `${fa.who}说：“${p.name}${why(fa)}；${q.name}${why(fb)}。”` : '';
        const hi = p.q >= q.q ? p : q, tv = theirView(hi);
        return {
          title: '相亲', body: (p.city !== S.loc.city && q.city !== S.loc.city ? `${matchmaker()}在老家托人介绍了两个人，回家时各见了一面。` : `${matchmaker()}托人介绍了两个人，你各见了一面。`) + `${tv || ''}${say}`, card, fact,
          choices: [
            { k: 'go', label: `和${p.name}接着处`, sub: odds(p), w: pickW(p), tilt: { e: 0.3 } },
            { k: 'go2', label: `和${q.name}接着处`, sub: odds(q), w: pickW(q), tilt: { e: 0.3 } },
            { k: 'pass', label: '两个都不合适', sub: '', w: 0.7, tilt: { n: 0.3 } },
            later,
          ], ctx: {},
        };
      }
      const blind = p.how === 'blind';
      const away = p.city !== S.loc.city, ta = p.sex === 'M' ? '他' : '她';
      const body = (blind ? (away ? `${matchmaker()}在老家托人介绍了${p.name}。回家时见了一面，${feelWord(p)}。` : `${matchmaker()}托人介绍了${p.name}。见了一面，${feelWord(p)}。`)
        : p.how === 'reunion' ? `又和${p.name}联系上了，${feelWord(p)}。` : `在${MEET_HOW[p.how]}认识了${p.name}${away ? `，${ta}在${p.city}` : ''}，${feelWord(p)}。`) + (theirView(p) || '') + (famSay(p) || '');
      return {
        title: blind ? '相亲' : '心动', body, card: partnerRows(p), fact,
        choices: [
          { k: 'go', label: blind ? '继续接触' : '主动追求', sub: odds(p), w: pickW(p), tilt: blind ? { e: 0.3 } : { e: 0.5, r: 0.3 } },
          { k: 'pass', label: blind ? '觉得不合适' : '只做朋友', sub: '', w: 0.7, tilt: { n: 0.3 } },
          // 现在不想谈：一段时间里不再遇见新的人（还在读书的到毕业，否则一年）；改选「恋爱」重心就是又想谈了
          later,
        ], ctx: {},
      };
    },
    apply: k => {
      const p = k === 'go2' ? S.cand2 : S.cand, first = S.cand, second = S.cand2, alt = k === 'go' ? S.cand2 : k === 'go2' ? S.cand : null; S.cand = S.cand2 = null;
      if (k === 'drift') {
        // 时间线上只记还算聊得来的、四年里最多一句：一个个擦肩而过的人都写上，读着就是同一句话
        if (first.fit < 0.5 || (S.flags.driftAt != null && S.age - S.flags.driftAt < 4)) return null;
        S.flags.driftAt = S.age;
        const w = MEET_HOW[first.how] || '朋友聚会上', n = first.name, mm = matchmaker();
        if (second) return vary('drift2', [`${mm}托人介绍了${n}和${second.name}，你各见了一面，都没再约第二次。`, `${mm}又托人介绍了两个，${n}和${second.name}。见完面，你跟${mm}说再看看。`]);
        if (first.how === 'blind') return vary('driftB', [`${mm}托人介绍了${n}，见了一面，后来谁都没再联系。`, `和${mm}介绍的${n}吃了顿饭，饭桌上客客气气，散了以后就没了下文。`]);
        return vary('drift', [`在${w}认识了${n}，聊过几次，后来就没了下文。`, `和${n}是在${w}认识的。加了微信，聊了几天，慢慢就不聊了。`, `在${w}认识了${n}。见过两面，谁都没再约。`]);
      }
      // 没选的人记下来（回响、感情线）：相亲时没选的那个；很投缘却没追的
      if (alt) noteLove(alt, 'missed', p.name);
      else if (k !== 'go' && first.fit >= 0.7) noteLove(first, 'missed');
      if (k === 'pass') return null;
      if (k === 'later') {
        // 读书的到毕业那年的 7 月，至少一年；不读书的一年
        const grad = S.school && S.schoolEnd ? (S.schoolEnd - calYear()) * 12 + 7 - calMonth() : 0;
        S.flags.noLove = nowM() + Math.max(12, grad);
        return S.school ? `你对${first.name}说，现在只想先把书读完。` : `你对${first.name}说，现在没心思谈恋爱。`;
      }
      if (!chance(mutualP(p))) {
        eff({ h: -3 });
        // Ta 本人愿意、是家里拦着的，说清楚
        if (theirPar(p) < 0 && selfP(p) >= 0.6) return { t: `${p.name}挺喜欢你，可${p.sex === 'M' ? '他' : '她'}家里不同意。${theirView(p) || ''}`, k: 'bad' };
        return { t: p.how === 'blind' ? `又见了两次，${p.name}说觉得你们不太合适。` : `你鼓起勇气表白，${p.name}说只想做朋友。`, k: 'bad' };
      }
      p.love = clamp(55 + 25 * (p.fit - 0.5) + gauss(0, 8), 20, 90);
      S.fam.dating = p; noteLove(p); eff({ h: 6 });
      return { t: togetherLine(p), k: 'good' };
    },
  },

  // 感情淡了（romance.ts 的 loveStep）：苗头出现三个月还没缓过来。不再每个月掷骰子分手
  cold: {
    build: () => {
      const d = S.fam.dating; if (!d || d.love >= LOVE_COLD) return null;
      const ldr = d.city !== S.loc.city, yrs = S.age - d.metAt, ta = d.sex === 'M' ? '他' : '她';
      return {
        title: '感情淡了',
        body: `你和${d.name}在一起${yrs ? yrs + '年' : '快一年'}了。${ldr ? `你在${S.loc.city}，${ta}在${d.city}，见一面要提前好几个星期安排。` : '这几个月话越来越少，一开口就吵。'}`,
        card: partnerRows(d, { love: true }),
        choices: [
          { k: 'talk', label: '好好谈一次', sub: '也许能说开，也许谈不拢', w: 1 + d.fit * 2, tilt: { a: 0.4, e: 0.2 } },
          { k: 'drag', label: '就这么拖着', sub: `${d.name}可能会先开口`, w: 1, tilt: { c: -0.3, n: 0.2 } },
          { k: 'split', label: '分手', sub: '', w: 0.8, tilt: { n: 0.3, a: -0.2 } },
        ],
      };
    },
    apply: k => {
      const d = S.fam.dating, ldr = d.city !== S.loc.city;
      if (k === 'split') { breakUp(d, '', -5, ldr ? 'ldr' : 'cold'); return null; }
      if (k === 'drag') { d.drag = nowM(); return null; }
      // 谈得开的可能：合得来的大一些，异地的小一些（估计）。谈不拢就算拖着了
      if (chance(clamp(0.3 + 0.5 * d.fit - (ldr ? 0.15 : 0), 0.1, 0.85))) {
        d.love = clamp(d.love + 20, 0, 100); d.coldAt = undefined; eff({ h: 2 });
        return { t: ldr ? `你请了几天假去${d.city}找${d.name}，两个人把话都说开了。` : '你们找了个周末，把憋着的话都说开了。', k: 'good' };
      }
      d.drag = nowM(); d.love = clamp(d.love - 5, 0, 100); eff({ h: -2 });
      return { t: '谈到半夜，谁也说服不了谁。', k: 'bad' };
    },
  },

  // 见家长：有一边家里不同意（romance.ts 的 meetParents）。两家的态度后面落到彩礼、婚房上（marry）
  parents: {
    fork: true,
    build: () => {
      const d = S.fam.dating; if (!d || !(d.par < 0 || d.tpar < 0)) return null;
      const v = famView(d), ta = d.sex === 'M' ? '他' : '她';
      // 对方家里最在意的那一条（和算满不满意的是同一张表，romance.ts 的 theirWhys）
      const worst = worstOf(theirWhys(d));
      const why = (MEET_WHY[worst?.k] || MEET_WHY.poor)(d.name);
      const again = d.slowed != null;
      const theirs = d.tpar < 0 ? (again ? `又去了一趟${d.name}家。` : S.sex === 'M' ? `第一次去${d.name}家见家长。` : `${d.name}带你回家见了${ta}爸妈。`) + why : '';
      const mine = d.par < 0 && v.who ? `${d.name}${again ? '又来了一次' : '第一次来'}家里。人走了以后，${v.who}跟你说：“${v.bad || '这门亲事我不太同意'}。”` : '';
      return {
        title: '见家长', body: mine + theirs, card: partnerRows(d, { love: true }),
        choices: [
          { k: 'stick', label: '坚持在一起', sub: d.par < 0 ? '家里不高兴，以后结婚家里可能不帮衬' : `${d.name}家里不高兴，结婚时要求会更多`, w: 1.5 * clamp(d.love / 60, 0.3, 1.6), tilt: { a: -0.2, r: 0.3 } },
          { k: 'slow', label: '先缓一缓', sub: '过一阵再见，家里也许会松口', w: 1.2, tilt: { c: 0.3 } },
          { k: 'split', label: '听家里的，分手', sub: '', w: 0.4 + (d.love < 50 ? 0.8 : 0), tilt: { a: 0.3, n: 0.2 } },
        ],
      };
    },
    apply: k => {
      const d = S.fam.dating, v = famView(d);
      if (k === 'split') { breakUp(d, '家里不同意，', -6, 'parents'); return null; }
      if (k === 'slow') { d.slowed = nowM(); d.metParents = 0; d.love = clamp(d.love - 5, 0, 100); return '你们说好，过一阵再说。'; }
      d.slowed = undefined; eff({ h: -3 });
      return `你说：“我就认定${d.name}了。”` + (d.par < 0 && v.who ? `${v.who}叹了口气，没再说什么。` : '');
    },
  },

  // 你搬去别的城市，Ta 在原来的城市有工作（romance.ts 的 loveMove）
  ldr: {
    fork: true,
    // 两年里又搬了一次家（毕业去向、找工作接连换城市）：不再问，接着异地
    quiet: () => { const d = S.fam.dating; if (d.ldrAt != null && nowM() - d.ldrAt < 24) return 'keep'; d.ldrAt = nowM(); return false; },
    build: () => {
      const d = S.fam.dating; if (!d || d.city === S.loc.city || !d.jk) return null;
      const ta = d.sex === 'M' ? '他' : '她';
      return {
        title: '异地', body: `你去了${S.loc.city}，${d.name}还在${d.city}做${ptJobName(d)}。`, card: partnerRows(d, { love: true }),
        choices: [
          { k: 'come', label: `让${d.name}跟你过来`, sub: bianzhi(d.jk) ? `${ta}有编制，过来就得辞掉；愿不愿意，看感情` : `${ta}要辞掉那边的工作；愿不愿意，看感情`, w: 2, tilt: { e: 0.3 } },
          { k: 'ldr', label: '先异地', sub: '见面少了，感情容易淡', w: 1.5, tilt: { c: 0.2 } },
          { k: 'split', label: '分手', sub: '', w: 0.4 + (d.love < 50 ? 1 : 0), tilt: { a: -0.3 } },
        ],
      };
    },
    apply: k => {
      const d = S.fam.dating;
      if (k === 'keep') return null;
      if (k === 'split') { breakUp(d, '', -5, 'ldr'); return null; }
      if (k === 'ldr') return { t: '你们开始异地恋。', minor: 1 };
      // 愿不愿意过来看感情；有编制的舍不得（估计）
      if (chance((0.35 + d.love / 250) * (bianzhi(d.jk) ? 0.5 : 1))) {
        d.city = S.loc.city; partnerJob(d); eff({ h: 3 });
        return { t: `${d.name}辞了工作，跟你来了${S.loc.city}，成了一名${ptJobName(d)}。`, k: 'good' };
      }
      return { t: `${d.name}说放不下那边的${bianzhi(d.jk) ? '编制' : '工作'}。你们开始异地恋。`, k: 'bad' };
    },
  },

  // 两边老家不在一个省：结婚后头一个春节回谁家。定下来的就是以后的规矩（S.flags.nyHome，回响用）
  newyear: {
    build: () => {
      const p = S.fam.partner; if (!p || !p.alive) return null;
      const ta = p.sex === 'M' ? '他' : '她', mine = PBY[S.home.p].n, theirs = PBY[p.home].n;
      return {
        title: '回谁家过年', body: `结婚后的第一个春节。你老家在${mine}，${p.name}老家在${theirs}，两边的爸妈都在等。`,
        choices: [
          { k: 'mine', label: '回你家', sub: `${p.name}一年见不到自己爸妈`, w: 1, tilt: { a: -0.3 } },
          { k: 'theirs', label: `回${ta}家`, sub: '你一年见不到爸妈', w: 1, tilt: { a: 0.3 } },
          { k: 'turn', label: '一年一家，轮着来', sub: '每年都得提前商量', w: 2, tilt: { c: 0.3 } },
          { k: 'apart', label: '各回各家', sub: '过年两个人不在一起', w: 0.4, tilt: { e: -0.2 } },
        ],
      };
    },
    apply: k => {
      const p = S.fam.partner, ta = p.sex === 'M' ? '他' : '她';
      S.flags.nyHome = k;
      if (k === 'mine') { p.love = clamp((p.love ?? 63) - 6, 0, 100); eff({ h: 2 }); return `回了你家过年。年夜饭桌上，${p.name}一直给${ta}妈妈发消息。`; }
      if (k === 'theirs') { p.love = clamp((p.love ?? 63) + 4, 0, 100); eff({ h: -3 }); return `去了${p.name}家过年。除夕夜你躲到阳台上，给爸妈打了个视频电话。`; }
      if (k === 'apart') { p.love = clamp((p.love ?? 63) - 4, 0, 100); eff({ h: -1 }); return '各回各家过年。零点的时候，你们在电话里互相说了声新年快乐。'; }
      return '说好一年一家，今年先回了一边。';
    },
  },

  // 婚姻亮红灯（events.ts 的 marCrisis 之后三个月）。原来离婚是一个随机事件，现在先有苗头，再由你定
  split: {
    fork: true,
    build: () => {
      const p = S.fam.partner; if (!p || !p.alive || p.crisis == null) return null;
      const yrs = S.age - p.marriedAt, kids = kidsAlive().filter(k => k.age < 18).length;
      return {
        title: '婚姻亮了红灯', body: `你和${p.name}结婚${yrs ? yrs + '年' : '不到一年'}了。${kids ? `孩子${kids > 1 ? '们' : ''}还小，` : ''}这几个月，两个人都知道出了问题，谁也没先开口。`,
        card: [['结婚', `${yrs}年`], ['孩子', kids ? `${kids}个还没成年` : '没有未成年的孩子'], ['感情', loveWord(p.love ?? 63)]],
        choices: [
          { k: 'talk', label: '好好谈一次', sub: '也许能回到从前，也许谈不拢', w: 1 + p.fit * 2, tilt: { a: 0.4, c: 0.2 } },
          { k: 'stay', label: kids ? '为了孩子，先这么过着' : '就这么过着', sub: `${p.name}可能会先提离婚`, w: kids ? 2 : 1, tilt: { c: 0.3, n: 0.2 } },
          { k: 'divorce', label: '离婚', sub: `存款分走一部分${S.house?.pt ? `，房子归${p.name}` : ''}`, w: 0.8 + ((p.love ?? 63) < 40 ? 1 : 0), tilt: { a: -0.3, r: 0.3 } },
        ],
      };
    },
    apply: k => {
      const p = S.fam.partner;
      if (k === 'divorce') return divorce(p);
      if (k === 'stay') { p.stay = nowM(); return null; }
      // 谈得开的可能：合得来、感情还在的大一些（估计）。谈不拢就只能先这么过着
      if (chance(clamp(0.25 + 0.5 * p.fit + ((p.love ?? 63) - 50) / 200, 0.1, 0.8))) {
        p.crisis = undefined; p.love = clamp((p.love ?? 63) + 15, 0, 100); eff({ h: 4 });
        return { t: `你们找了个晚上，把这些年憋着的话都说了。${p.name}哭了，你也是。`, k: 'good' };
      }
      p.stay = nowM(); p.love = clamp((p.love ?? 63) - 5, 0, 100); eff({ h: -3 });
      return { t: '谈到后来又吵了起来。日子还得过，只是两个人都没再提。', k: 'bad' };
    },
  },

  // 一个人过？三十岁起每五年问一次（yearDecisions）。不打算结婚是一条正经的路：不再相亲、家里慢慢不催了；
  // 想谈了，把时间放在恋爱上就行（romance.ts 的 meetMonth）
  single: {
    fork: true,
    // 一生最多停下来问三次（三十、三十五、四十岁前后）；以后的那几次维持现状：不着急，遇到了再说
    quiet: () => askAgain('single', 3, 5) ? false : 'easy',
    build: () => {
      if (S.fam.dating || S.fam.married || S.cand) return null;
      const a = S.age, mom = S.fam.mom.alive ? '妈妈' : S.fam.dad.alive ? '爸爸' : null, last = S.flags.singleAt;
      return {
        title: '一个人过？',
        body: (last != null ? `${a - last}年前你说「${S.flags.look != null ? '想找个人' : '不着急'}」，这些年还是一个人。` : '') + (a >= 40 ? `${a}岁了。同学的孩子都上初中了。` : `${a}岁了，身边的朋友差不多都结了婚。`) + (mom ? `过年回家，${mom}又问起有没有对象。` : '爸妈都不在了，也没人再催。'),
        choices: [
          { k: 'look', label: '想找个人，去相亲', sub: '接下来两年，家里和朋友会多给你介绍', w: 2, tilt: { e: 0.4 } },
          { k: 'easy', label: '不着急，遇到了再说', sub: '', w: 2, tilt: { c: -0.2 } },
          { k: 'solo', label: '不打算结婚了', sub: '不再相亲，家里慢慢也不催了；哪天想谈了，把时间放在恋爱上', w: (a >= 40 ? 3 : 1.5) * (S.sex === 'M' ? 1.5 : 1), tilt: { e: -0.4, r: 0.2 } }, // 自动抉择的权重：45 岁从没结过婚的大致对上普查（男约 4%、女约 1%）
        ],
      };
    },
    apply: k => {
      S.flags.singleAt = S.age;
      if (k === 'look') { S.flags.look = nowM() + 24; return '你托朋友、托家里帮忙留意。'; }
      if (k === 'easy') return null;
      S.flags.noWed = 1; S.flags.soloAt ??= S.age; eff({ h: 2 });
      // 恋爱那一格换成别的：不然下个月就算「又想谈了」（以后自己再选恋爱，才是又想谈了）
      (S.slots || []).forEach((x, i) => { if (x === 'love') { setSlot(i, autoFocus(S.slots.find((y, j) => j !== i) ?? null)); S.slotPin[i] = false; } });
      const mom = S.fam.mom.alive ? '妈妈' : S.fam.dad.alive ? '爸爸' : null;
      return mom ? `你跟${mom}说，你不打算结婚了。${mom}没说话，过了好一会儿才说：“那你自己好好的。”` : '你想好了，以后就一个人过。';
    },
  },

  // 凑合着过的收尾（选了 split 的 stay 以后）：五年过去、孩子都大了，这么过下去，还是分开
  nest: {
    fork: true,
    build: () => {
      const p = S.fam.partner; if (!p || !p.alive || p.stay == null) return null;
      const yrs = Math.max(1, Math.round((nowM() - p.stay) / 12)), kids = kidsAlive().length, warm = (p.love ?? 63) >= 45;
      return {
        title: '这么过下去？', body: `说好「先这么过着」，一晃${yrs}年。${kids ? '孩子都大了，家里常常只剩你们两个。' : ''}`,
        card: [['结婚', `${S.age - p.marriedAt}年`], ['感情', loveWord(p.love ?? 63)]],
        choices: [
          { k: 'go', label: '接着过下去', sub: warm ? '这些年，好像也没那么难了' : `感情${loveWord(p.love ?? 63)}，${p.name}未必还愿意`, w: warm ? 2.5 : 1, tilt: { c: 0.3, a: 0.2 } },
          { k: 'part', label: '离婚', sub: kids ? '孩子大了，不用再为谁凑合' : '不用再凑合了', w: warm ? 0.6 : 2, tilt: { r: 0.3, a: -0.2 } },
        ],
      };
    },
    apply: k => {
      const p = S.fam.partner;
      if (k === 'part') return divorce(p, '你们去办了手续。');
      // 接着过：感情还在的，就这么过来了；感情差的，Ta 不愿意了（写在选项下面）
      if ((p.love ?? 63) < 45) return divorce(p, `${p.name}说，不想再这么过了。`);
      p.stay = p.crisis = undefined; p.love = clamp((p.love ?? 63) + 8, 0, 100); eff({ h: 3 });
      return { t: '这么多年，也就这么过来了。', k: 'good' };
    },
  },

  // 离婚时有没成年的孩子：跟谁（events.ts 的 divorce 之后马上问）。抚养费按到手收入的两成一个孩子、最多一半（估计，参照常见判法），给到孩子十八岁
  custody: {
    fork: true,
    build: () => {
      const c = S.flags.custody, kids = kidsAlive().filter(k => k.age < 18 && !k.ex).sort((a, b) => b.age - a.age);
      if (!c || !kids.length) { S.flags.custody = undefined; return null; }
      const ta = c.sex === 'M' ? '他' : '她', n = kids.length, who = n > 1 ? '孩子们' : kids[0].name;
      const get = supportOf(c.net, n), pay = supportOf(S.net / 12, n);
      const ch: Choice[] = [
        { k: 'me', label: `${who}跟你`, sub: `${c.name}每月给${wan(get)}抚养费；接送、家长会都是你一个人`, w: S.sex === 'F' ? 2 : 1, tilt: { a: 0.3 } },
        { k: 'ex', label: `${who}跟${ta}`, sub: `你每月给${wan(pay)}抚养费，周末才能见到`, w: S.sex === 'F' ? 1 : 1.5, tilt: { r: 0.2 } },
      ];
      if (n > 1) ch.push({ k: 'split', label: `${kids[0].name}跟你，小的跟${ta}`, sub: '兄弟姐妹分开过', w: 0.5 });
      return { title: '孩子跟谁', body: `离婚的手续还差最后一样：${kids.map(k => `${k.name}${k.age}岁`).join('、')}。`, choices: ch };
    },
    apply: k => {
      const c = S.flags.custody, kids = kidsAlive().filter(x => x.age < 18 && !x.ex).sort((a, b) => b.age - a.age);
      S.flags.custody = undefined;
      const mine = k === 'me' ? kids : k === 'split' ? kids.slice(0, 1) : [], theirs = kids.filter(x => !mine.includes(x));
      for (const x of theirs) x.ex = 1;
      const m = supportOf(c.net, mine.length) - supportOf(S.net / 12, theirs.length), youngest = Math.min(...kids.map(x => x.age));
      if (m) S.flags.support = { m, until: nowM() + (18 - youngest) * 12 };
      const ta = c.sex === 'M' ? '他' : '她';
      if (!theirs.length) return `孩子跟了你。${c.name}每月给${wan(m)}抚养费。`;
      if (!mine.length) return { t: `孩子跟了${ta}。你每月给${wan(-m)}抚养费，周末去接孩子出来吃顿饭。`, k: 'bad' };
      return { t: `${mine[0].name}跟了你，${theirs.map(x => x.name).join('、')}跟了${ta}。逢年过节，两边才凑得齐。`, k: 'bad' };
    },
  },

  // 结了婚，你要去别的城市，配偶在原来的城市有工作（place.ts 的 moveTo）：一起走，还是两地分居
  wedMove: {
    fork: true,
    build: () => {
      const p = S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
      if (!p || p.city === S.loc.city || !p.jk || p.retired) return null;
      const ta = p.sex === 'M' ? '他' : '她', bz = bianzhi(p.jk), kids = kidsAlive().some(k => k.age >= 6 && k.age < 18 && !k.ex);
      return {
        title: '一起走？', body: `你要去${S.loc.city}了。${p.name}在${p.city}做${ptJobName(p)}${kids ? '，孩子也在那边上学' : ''}。`,
        card: [['结婚', `${S.age - p.marriedAt}年`], ['感情', loveWord(p.love ?? 63)]],
        choices: [
          { k: 'come', label: `让${p.name}跟你过来`, sub: bz ? `${ta}有编制，过来就得辞掉，未必肯` : `${ta}要辞掉那边的工作`, w: bz ? 1 : 3, tilt: { e: 0.3 } },
          { k: 'apart', label: '两地分居', sub: '周末夫妻，感情容易淡；过一两年也许能调到一起', w: bz ? 2 : 1, tilt: { c: 0.2 } },
        ],
      };
    },
    apply: k => {
      const p = S.fam.partner, ta = p.sex === 'M' ? '他' : '她';
      // 有编制的有一半不肯走（写在选项下面）
      if (k === 'come' && !(bianzhi(p.jk) && !chance(0.5))) {
        const was = bianzhi(p.jk); p.city = S.loc.city; partnerJob(p); p.love = clamp((p.love ?? 63) - (was ? 4 : 1), 0, 100);
        return was ? { t: `${p.name}辞了编制，跟你来了${S.loc.city}。${ta}嘴上没说什么，收拾东西收拾了很久。`, k: 'bad' } : `${p.name}辞了工作，跟你来了${S.loc.city}，成了一名${ptJobName(p)}。`;
      }
      p.apart = nowM();
      return { t: k === 'come' ? `${p.name}说舍不得那边的编制。你们开始两地分居，每个周末总有一个人在路上。` : `你们开始两地分居，每个周末总有一个人在路上。`, k: 'bad' };
    },
  },

  marry: {
    fork: true,
    // 不替你定，也不限次数：时机不成熟就一直等，但要说清楚等什么（WAIT_SAID）。「行动」里随时可以求婚（plans/wed.ts），不用等它来问。
    // 每年谈一次（yearDecisions），只在要紧的时候停下来问你（quiet）：第一次谈婚论嫁；你说要等的那件事到了（毕业了、工作稳定了、买了房），
    // 或者对方家里要的婚房买上了；Ta 等不下去了（到了年纪、又等了两年以上：选项下面写明 Ta 家里开始给 Ta 介绍别人）。
    // 别的年份维持现状（keep）：什么都不变，只是 Ta 等不下去了的时候，Ta 可能会走
    quiet: () => {
      const p = S.fam.dating, t = wedTerms(p), m = wedMark(p, t.restless), o = p.wq;
      // 第一次谈：二十四岁以后、感情还行，处满三年或者二十五岁以后处满两年；或者已经有人催了。二十出头想结的，「行动」里随时可以求婚。
      // Ta 等不下去了那一问，离上一次问不到三年的先不问（刚问过，选项下面已经写了 Ta 等了几年）
      const yrs = S.age - p.metAt;
      const ask = !o ? (S.age >= 24 && p.love >= 45 && (yrs >= 3 || (S.age >= 25 && yrs >= 2))) || m.push : (m.met && !o.met) || (m.house && !o.house && !!p.wh) || (m.push && !o.push && nowM() - o.at >= 36);
      if (!ask) return 'keep';
      p.wq = { ...m, at: nowM() }; return false;
    },
    build: () => {
      // 年初排下以后，可能已经分手、换了人：弹出时再查一遍婚龄和在一起的年数
      if (!marryOK()) return null;
      const p = S.fam.dating, yrs = S.age - p.metAt, ta = p.sex === 'M' ? '他' : '她';
      // 结婚的条件：男方家里出彩礼；不少女方家里希望有婚房（估计）；见家长时不太满意的，一定要房（romance.ts 的 wedTerms）
      const T = wedTerms(p), { amt, wantHouse, relent, waited, restless } = T;
      p.wh = T.wh;
      const done = p.wf && waitDone(p) ? WAIT_DONE[p.wf] || '' : '';
      const push = waited >= 1 ? `${p.name}已经等了你${waited}年。` : '';
      const again = wantHouse && p.wh === 2 ? `上次求婚，${p.name}的爸妈说没有房子不能结婚。` : '';
      // 到了家里催得最紧的年纪
      const who = S.fam.mom.alive ? '妈妈' : S.fam.dad.alive ? '爸爸' : null;
      const urge = who && !done && S.age >= (S.sex === 'F' ? 28 : 30) ? `${who}催了好几回，问你们什么时候办事。` : '';
      const body = `你和${p.name}在一起${yrs}年了，感情${loveWord(p.love)}。${done}${push}${again}${urge}` + (S.sex === 'M' ? (amt >= 1000 ? `对方家里提出彩礼${wan(amt)}${wantHouse ? '，还希望你们有一套自己的房子' : ''}。` : wantHouse ? '对方家里不要彩礼，只希望你们有一套自己的房子。' : '对方家里不要彩礼。') : amt >= 1000 ? `男方家里说可以给${wan(amt)}彩礼。` : '男方家里没提彩礼的事。');
      // 想不想结婚：二十出头多半觉得还早，年纪越大越想定下来（READY_K 为校准系数）
      const ready = READY0 + Math.max(0, S.age - (S.sex === 'F' ? 24 : 26) - mShift()) * READY_K + Math.max(0, S.age - 30) * 0.5; // 三十岁以后家里催得更紧
      const wsub = restless ? `${p.name}家里已经开始给${ta}介绍别人了，再等，${ta}可能会走` : waited >= 1 ? `${p.name}已经等了${waited}年` : '';
      const waits: Choice[] = [];
      if (S.school || !p.jk) waits.push({ k: 'wait:grad', label: '等毕业了再说', sub: wsub, w: 1.2, tilt: { c: 0.3 } });
      if (!isWorking()) waits.push({ k: 'wait:job', label: '等工作稳定了再说', sub: wsub, w: 1, tilt: { c: 0.3 } });
      if (!S.house && (wantHouse || S.sex === 'M')) waits.push({ k: 'wait:house', label: '等买了房再说', sub: wsub, w: wantHouse ? 1.2 : 0.6, tilt: { c: 0.3, r: -0.2 } });
      waits.push({ k: 'wait:think', label: '还没想好，再处处看', sub: wsub, w: 1, tilt: { n: 0.5, r: -0.2 } });
      return {
        title: '结婚', body, card: partnerRows(p, { love: true }), fact: '2025年全国结婚登记676.5万对；2020年人口普查的平均初婚年龄：男29.38岁、女27.95岁',
        choices: [
          { k: 'yes', label: S.sex === 'M' ? '求婚' : '答应结婚', sub: !wantHouse ? '办酒席、领证' : p.wh === 2 ? `${p.name}的爸妈上次没同意；感情${loveWord(p.love)}，${relent ? '这次多半会松口' : '这次多半还是不行'}` : '没有房子，对方家里不会同意', w: ready * clamp(p.love / 60, 0.3, 1.6) * (wantHouse ? 0.6 : 1), tilt: { c: 0.3 } },
          ...waits,
          { k: 'no', label: '分手', sub: '', w: p.love < 45 ? 1.5 : 0.3, tilt: { a: -0.4 } },
        ], ctx: T,
      };
    },
    apply: (k, ctx) => {
      const p = S.fam.dating;
      if (k === 'keep') {
        // 没问你的年份：维持现状。Ta 等不下去了的（问你的那一次写在选项下面），每年有四分之一的可能不等了（估计）
        if (ctx.restless && chance(0.25)) breakUp(p, `${p.name}说不想再等了。`, -7, 'wait');
        return null;
      }
      if (k.startsWith('wait:')) {
        p.wf = k.slice(5); p.wAt = nowM(); p.w0 ??= p.wAt;
        // 选项下面已经写明 Ta 家里在给 Ta 介绍别人：这时再等，Ta 有四成可能不等了（估计）
        if (ctx.restless && chance(0.4)) { breakUp(p, `${p.name}说不想再等了。`, -7, 'wait'); return null; }
        // 说了再等等：维持现状，不算人生大事，也不算岔路口
        return p.wf === 'think' ? null : { t: `你对${p.name}说，${WAIT_SAID[p.wf]}。`, minor: 1 };
      }
      if (k === 'no') { breakUp(p, '', -5, 'no'); return null; }
      p.wf = undefined;
      // 女方家里要婚房、你还没有：第一次求婚，婚事先搁下，马上问一次买房（p.wh = 2）。
      // 第二次还是没房：感情不错的松口（不再要婚房，当场答应），不然就散了。都写在选项下面
      let pre = '';
      if (ctx.wantHouse && !S.house) {
        if (p.wh !== 2) {
          p.love = clamp(p.love - 8, 0, 100); p.wh = 2; eff({ h: -4 });
          // 对方家里说了没房不能结婚：马上问一次买房（钱凑不齐、银行不批的，只剩「继续租房」，不弹窗）
          if (isWorking()) { S.flags.houseWhy = 'wed'; soon('house'); }
          return { t: `${p.name}的爸妈说，没有房子不能结婚。婚事先放下了。`, k: 'bad' };
        }
        if (!ctx.relent) { breakUp(p, `${p.name}的爸妈还是那句话：没有房子，不能结婚。又拖了一阵，`, -8, 'house'); return null; }
        p.wh = 0; pre = `${p.name}的爸妈松了口：房子以后再说，先把婚结了。`;
      }
      // Ta 婚前就有房、你还没有：婚后住进 Ta 那套（在别的城市的先空着）；离婚时归 Ta
      let home = '';
      if (p.house && !S.house) {
        const L = partnerLoc(p), v = Math.round(placeHp(L) * 90 / 1e4) * 1e4;
        S.house = { city: L.city, p: L.p, v, paid: v, at: S.age, pt: 1 };
        home = L.city === S.loc.city ? `婚后住进了${p.name}的房子，不用再租房了。` : `${p.name}在${L.city}有一套房，先空着。`;
      }
      S.fam.married = true; S.fam.partner = p; p.marriedAt = S.age; S.fam.dating = null; p.city = S.loc.city;
      const le = loveOf(p); if (le) le.wed = S.age;
      if (p.jk) p.inc = partnerInc(p);
      marryDoc(p);
      // 彩礼和兄弟姐妹结婚时一样（kin.ts 的 sibWed）：娶亲的，父母在世就由家里出，不够的父母去借；父母都不在了才自己出。
      // 出嫁的，彩礼一半做陪嫁带走（进你的存款），另一半留在娘家；父母都不在了，整笔做陪嫁。酒席的钱自己出。
      // 原来男方一律自己出：48% 的男主角婚后欠着钱，其中不少父母存款超过 10 万
      const amt = S.age >= 50 ? 0 : ctx.amt, par = S.fam.mom.alive || S.fam.dad.alive, pw = parentsWord() || '家里'; // 五十岁以后再婚：不讲彩礼、不办酒席
      let bride = '';
      // 见家长时你家里不同意、你坚持了的：娶亲的家里不出彩礼，出嫁的彩礼全留在家里；男方家里不太情愿的，彩礼只给一半
      const against = par && p.par < 0;
      if (S.sex === 'M') {
        if (par && !against) { const b = famPayBride(amt); bride = `${pw}出了${wan(amt)}彩礼${b > 1e3 ? `，其中${wan(b)}是借的` : ''}。`; }
        else { eff({ money: -amt }); bride = against ? `${pw}一直不太同意这门亲事，彩礼${wan(amt)}是你自己出的。` : `彩礼${wan(amt)}是你自己出的。`; }
      } else {
        const got = p.tpar < 0 ? Math.round(amt / 2e3) * 1e3 : amt, half = p.tpar < 0 ? `男方家里不太情愿，彩礼只给了${wan(got)}` : `男方给了${wan(got)}彩礼`;
        if (against) { S.famMoney += got; bride = `${half}，${pw}一直不太满意，都留在了家里。`; }
        else if (par) { eff({ money: got * 0.5 }); S.famMoney += got * 0.5; bride = `${half}，一半做了你的陪嫁，另一半留在了娘家。`; }
        else { eff({ money: got }); bride = `${half}，都做了你的陪嫁。`; }
      }
      if (S.age >= 50) { p.wedHow = 'none'; eff({ h: 8, so: 6 }); return { t: `${pre}你和${p.name}去领了证。没办酒席，两家的孩子凑在一起吃了顿饭。${home}`, k: 'good' }; }
      const w = wedding(p, against || p.tpar < 0);
      eff({ money: -placeInc() * (p.wedHow === 'trip' ? 0.05 : 0.1), h: 8, so: 6 });
      return { t: `${pre}${wedLine(p)}${bride}${w}${home}`, k: 'good' };
    },
  },

  baby: {
    fork: true,
    // 每多一个孩子问一次；说了「暂时不要」的，过四年再问。中间顺其自然
    quiet: () => {
      const n = kidsAlive().length, b = S.flags.babyAsk;
      if (!b || b.n !== n || S.age - b.a >= 4) { S.flags.babyAsk = { n, a: S.age }; return false; }
      return 'no';
    },
    build: () => {
      if (!S.fam.married || !S.fam.partner || !S.fam.partner.alive) return null;
      const n = kidsAlive().length, p = S.fam.partner;
      return {
        title: n ? '再要一个孩子？' : '要孩子吗？',
        body: n ? `你们已经有${n}个孩子了。` : `结婚${S.age - p.marriedAt}年了。${S.fam.mom.alive ? '家里老人一直在催。' : ''}`,
        fact: '2025年全国出生人口为792万，比2024年少了162万',
        choices: [{ k: 'yes', label: n ? '再要一个' : '要孩子', sub: '幸福↑ 开销↑', w: n ? 1.2 : 4 }, { k: 'no', label: '暂时不要', sub: '', w: 2 }],
      };
    },
    apply: k => {
      if (k === 'no') return null;
      // 怀孕约十个月后出生（family.ts 的 conceive）；出生时的幸福、人际和开销在出生那个月记，这里不再加
      return conceive();
    },
  },

  // 买房：只在两个时候停下来问（见 yearDecisions、marry）：第一次够得着首付的那一年，和对方家里说了没房不能结婚的时候。
  // 买在工作的城市还是回老家，是这一问里真正的取舍。别的时候买不买是你自己的事：「行动」里的「买房」（plans/house.ts），
  // 自动的人生按那里的规则买。钱凑不齐、银行不批的，只剩「继续租房」，不弹窗（lifecycle.ts 的 openDec）
  house: {
    fork: true,
    build: () => {
      if (S.house || !isWorking()) return null;
      const why = S.flags.houseWhy; S.flags.houseWhy = undefined;
      const H = houseHere(), O = houseHome(), bad = badCredit(), price = H.price;
      // 自动抉择时：月供占收入越高，越不愿意买
      const stretch = p => clamp(2.2 - p.pay / Math.max(1, hhIncome()) * 5, 0.05, 1.5);
      const ch: Choice[] = H.plans.map(p => ({ k: 'buy:' + p.kind, label: `在${S.loc.city}买 · ${p.label}`, sub: bad ? '征信有不良记录，银行不放贷' : planSub(p), off: bad || p.off, w: (p.kind === 'com' ? 2 : 3) * stretch(p) }));
      ch.push({ k: 'rent', label: '继续租房', sub: S.hpf ? '公积金可以提取一部分付房租' : '', w: 2 });
      if (O) ch.push({ k: 'home', label: O.where, off: !O.plan, sub: O.plan ? `90平米约${wan(O.price)}，${O.plan.label}，${planSub(O.plan)}` : `90平米约${wan(O.price)}，${bad ? '征信有不良记录，银行不放贷' : '眼下负担不起'}`, w: O.price < price ? 1 : 0.3 });
      // 第一次够得着首付：记下来，一生只问这一次（只剩「继续租房」的那一次不算）
      if (ch.some(c => c.k !== 'rent' && !c.off)) S.flags.houseAsk ??= S.age;
      // 结了婚是两个人一起买：存款、公积金都是家里的，两边的爸妈各出一份
      const help = houseHelp(), pt = mate(), inlaw = inlawHelp(), d = S.fam.dating;
      const who = pt ? '你们' : '你', helps = [help ? `${pt ? '你' : ''}${parentsWord()}说能拿出${wan(help)}` : '', pt && inlaw ? `${pt.name}的爸妈说能拿出${wan(inlaw)}` : ''].filter(Boolean);
      const lead = why === 'wed' && d ? `${d.name}的爸妈说，没有房子不能结婚。` : pt ? `你和${pt.name}商量着买房。` : '';
      return {
        title: '买房',
        body: `${lead}${S.loc.city}一套90平米的房子大约${wan(price)}。${cashLeft(`${who}手上有`)}${S.hpf ? `，${pt ? '两个人的' : ''}公积金账户里有${wan(S.hpf)}` : '，没有公积金'}${helps.length ? '，' + helps.join('，') : ''}。`,
        fact: '商贷最低首付15%、最长40年（2026年8月起）；公积金贷款首套利率2.6%，但有最高额度，而且要连续缴存一段时间才能贷',
        choices: ch, ctx: { price, plans: H.plans, home: O && O.plan ? { price: O.price, L: O.L, plan: O.plan } : null },
      };
    },
    apply: (k, c) => {
      if (k === 'rent') return null;
      if (k === 'home') { const t = buyNow(c.home.price, c.home.L, c.home.plan, true); eff({ h: 2 }); return t; }
      const plan = c.plans.find(p => 'buy:' + p.kind === k);
      const t = buyNow(c.price, S.loc, plan); eff({ h: 5 });
      return { t, k: 'good' };
    },
  },

  // 提前还房贷：不是岔路口。第一次手上攒够了钱问一次；以后只在头一回够一次还清的时候再问一次；平时想还就在「行动」里还（plans/house.ts）
  prepay: {
    quiet: (d: any) => {
      const all = d.choices[0].k === 'all';
      if (asked('prepay') && !(all && !S.flags.preAll)) return 'no';
      if (!askAgain('prepay', 2, 0)) return 'no';
      if (all) S.flags.preAll = 1;
      return false;
    },
    build: () => {
      const bal = loanBal(); if (!bal) return null;
      // 留出一年半的生活费应急
      const spare = S.money - placeInc() * 1.5, part = Math.min(bal, Math.round(spare / 1e4) * 1e4);
      if (part <= 0) return null;
      // 取整到万以后已经够还清的（原来会出现一个和「一次还清」金额相同的「提前还」，还完写「月供降到了0元」），只留「一次还清」，权重是两项之和
      const ch: Choice[] = [];
      if (spare > bal || part >= bal) ch.push({ k: 'all', label: `一次还清剩下的${wan(bal)}`, sub: '无债一身轻', w: part >= bal ? 4 : 2, tilt: { r: -0.5, c: 0.2 } });
      if (part < bal) ch.push({ k: 'part', label: `提前还${wan(part)}`, sub: '月供变少，利息省一些', w: 2, tilt: { r: -0.3 } });
      ch.push({ k: 'no', label: '不还，钱留在手里', sub: '应急、理财或者给孩子用', w: 2, tilt: { r: 0.3 }, noWhy: true });
      const rate = `利率${(S.loans[0].rate * 100).toFixed(2)}%`;
      return { title: '提前还房贷？', body: asked('prepay') ? `房贷还剩${wan(bal)}，${rate}。这几年手上又攒下了一些钱。` : `房贷还剩${wan(bal)}，${rate}。存款理财的收益越来越低，身边不少人都在提前还贷。`, fact: '2023–2024年出现“提前还贷潮”，全国个人住房贷款余额连续下降', choices: ch, ctx: { part } };
    },
    apply: (k, c) => {
      if (k === 'no') return null;
      if (k === 'all') { prepayLoans(loanBal()); eff({ h: 4 }); return { t: '把房贷一次还清了。', k: 'good' }; }
      prepayLoans(c.part); eff({ h: 2 });
      return S.loans.length ? `提前还了${wan(c.part)}，月供降到了${wan(loanPayY() / 12)}。` : { t: `提前还了${wan(c.part)}，房贷还清了。`, k: 'good' };
    },
  },

  arrears: {
    build: () => {
      if (!S.house || !loanBal()) return null;
      return {
        title: '房贷还不上了', body: `手上现金${wan(S.money)}，房贷已逾期${wan(loanArrears())}，另外还有欠款${wan(S.debt || 0)}。房贷每月${wan(loanPayY() / 12)}，还剩${wan(loanBal())}没还。房子现在大约值${wan(S.house.v)}。`,
        fact: '2025年全国约11.3万套住宅法拍成交，成交价约为评估价的74%',
        choices: [{ k: 'sell', label: '把房子卖了', sub: '按市价打折卖，先还清贷款', w: S.flags.heldOn ? 3 : 1.5, tilt: { r: -0.4 } }, { k: 'hold', label: '找亲戚借钱周转', sub: (S.flags.heldOn || 0) >= 2 ? '已经借过两次，亲戚那边也借不动了' : '幸福↓', off: (S.flags.heldOn || 0) >= 2 || (S.debt || 0) >= placeInc() * 0.5, w: S.flags.heldOn ? 1 : 3, tilt: { e: 0.3 } }, { k: 'stop', label: '断供', sub: '房子被法拍，征信留下污点', w: 0.5, tilt: { r: 0.6, c: -0.3 } }],
      };
    },
    apply: k => {
      if (k === 'hold') { const borrowed = borrowMoney(loanArrears() + loanPayY() / 4, placeInc() * 0.5); eff({ h: -6, so: -3 }); S.flags.heldOn = (S.flags.heldOn || 0) + 1; return { t: `找亲戚借到了${wan(borrowed)}，先周转眼前的月供。这笔钱还要还。`, k: 'bad' }; }
      if (k === 'sell') { const got = sellHouse(0.92); eff({ h: -8 }); return { t: `急着出手，房子卖了${wan(got)}，还完贷款${liquidBalance() >= 0 ? '还剩一点' : '还欠着一些'}。`, k: 'bad' }; }
      const got = foreclose(); eff({ h: -15, so: -5 }); return { t: `停止还贷。几个月后房子被法院拍卖，只卖了${wan(got)}。`, k: 'bad' };
    },
  },

  // 手头紧了：选项按处境出现，每一项都有代价。规则和后续在 tight.ts。
  // 自动抉择的权重（估计）：卖房是最后一招，欠得越多（相对一年的收入）越可能卖；约 41% 的老人和成年子女同住（CHARLS），
  // 所以有成年子女的老人搬去同住、向子女开口都常见；在别处有自己房子的，搬回去住最省钱；符合低保条件的多会去申请；
// 年轻人（没找到工作、刚工作、销售行情差的年份）最常见的是找父母要钱，30 岁以后少一些
  // 不算岔路口。一生最多问三次、隔五年以上；别的时候维持现状（keep：先扛着，什么都不变）
  tight: {
    quiet: () => askAgain('tight', 3, 5) ? false : 'keep',
    build: () => {
      const st = S.statement, incM = st ? st.income - (st.incomeDetails?.aid || 0) : 0, size = S.fam.married && S.fam.partner?.alive ? 2 : 1;
      const sev = clamp((S.debt || 0) / Math.max(placeInc() * 0.3, incM * 12), 0.3, 3); // 欠款相对一年收入有多重
      const H = S.house, here = !!H && H.city === S.loc.city, elsewhere = !!H && !here;
      const retired = S.job === 'retired', idle = !isWorking(), kids = grownKids(), lj = lastJob(), work = rehireText();
      const ch: Choice[] = [];
      if (H) ch.push({ k: 'sell', label: here ? '把房子卖了还债' : `把${H.city}的房子卖了`, sub: `房子大约值${wan(H.v)}，卖掉按九五折到手${loanBal() ? '，先还清房贷' : ''}${here ? '，以后租房住' : ''}`, w: 0.5 * sev, tilt: { r: 0.2 } });
      if (here && !loanBal()) ch.push({ k: 'downsize', label: '换一套小点的房子', sub: `卖了换套便宜些的，差价约${wan(H.v * (SELL_K - DOWNSIZE_K))}拿来还债、过日子`, w: 1 * sev, tilt: { c: 0.2 } });
      if (parentsCan()) ch.push({ k: 'parents', label: `找${parentsWord() || '爸妈'}要钱`, sub: `${parentsWord() || '爸妈'}最多能拿出约${wan(Math.min((S.debt || 0) + placeCons() / 4, S.famMoney * PAR_SHARE))}`, w: S.age < 30 ? 3 : 1.5, tilt: { a: 0.2, r: -0.2 } });
      if (S.age >= 60 && kids && !S.flags.oldLive && !S.flags.grandHelp) ch.push({ k: 'kids', label: '搬去和子女一起住', sub: '不用再付房租，吃住在一起', w: 2.5, tilt: { a: 0.3 } });
      if (retired && kids && !(S.kidAdv > 0) && S.debt > 0) ch.push({ k: 'ask', label: '跟子女开口', sub: `子女先拿出约${wan(Math.min(S.debt, kidSupportY(placeCons()) * KID_ADV_Y))}帮你还债，以后每月给你的钱先扣回这笔`, w: 2, tilt: { a: 0.2, n: -0.2 } });
      // 回老家只给在这里没有房子的人：在这里有房的本来就不付房租，回老家反倒要租房（原来约 0.24% 的「手头紧了」里，当地有房的被安排回了老家）
      if (idle && !S.flags.oldLive && !S.flags.grandHelp && !here && (elsewhere || awayFromHome())) ch.push({ k: 'move', label: elsewhere ? `搬回${H.city}自己的房子住` : `回老家${S.home.city}`, sub: elsewhere ? '不用再付这边的房租' : S.home.kind === 'rural' ? '老家不用租房，开销也小' : '那边房租、开销都便宜些', w: elsewhere ? 2.5 : 1.2, tilt: { r: -0.2 } });
      if (retired && !S.flags.rehire && S.age < 70 && S.st.hl > 40 && !S.flags.disabled && lj !== 'farmer') ch.push({ k: 'work', label: '再出去找点活干', sub: work, w: 1.5, tilt: { c: 0.3 } });
      if (!S.flags.frugal) ch.push({ k: 'frugal', label: '节衣缩食', sub: '吃穿都省着，还清以前基本生活少花两成', w: 2.5, tilt: { c: 0.3 } });
      if (!S.flags.dibao && dibaoOK(incM, size)) ch.push({ k: 'dibao', label: '去社区申请低保', sub: `按家里人均收入补到每人每月${S.loc.kind === 'rural' ? DIBAO_M.rural : DIBAO_M.city}元`, w: 3 });
      ch.push({ k: 'hold', label: '先扛着', sub: '欠的钱照样计息', w: 2, tilt: { r: 0.2 } });
      const why = st && st.shortfall > 0 ? '这几个月连基本开销都付不起' : '这几个月欠的钱一直在涨，还不上';
      return {
        title: '手头紧了', body: `${asked('tight') ? '手头又紧了。' : ''}${tightText()}。${why}，每月到手约${wan(incM)}。`,
        fact: `2025年5月底，全国城乡低保平均标准分别为每人每月${DIBAO_M.city}元、${DIBAO_M.rural}元（民政部）`,
        choices: ch, ctx: { work },
      };
    },
    apply: (k, c) => {
      if (k === 'keep') return null;
      if (k === 'sell') { const city = S.house.city, lb = loanBal(), got = sellHouse(SELL_K); eff({ h: -6 }); return { t: `把${city}的房子卖了，到手${wan(got)}，${lb ? '先还清了房贷，' : ''}剩下的拿来还债。`, k: 'bad' }; }
      if (k === 'parents') { const pw = parentsWord() || '爸妈', x = askParents(placeCons()); eff({ h: -2 }); return `硬着头皮给${pw}打了电话。${pw}没多问，转过来${wan(x)}，只说“别饿着自己”。`; }
      if (k === 'downsize') { const x = downsize(); eff({ h: -3 }); return `卖掉老房子，在附近换了一套小一点的。差价${wan(x)}，先把欠的钱还上了。`; }
      if (k === 'kids') { S.flags.oldLive = 'kid'; eff({ so: 3, h: -1 }); return '搬去和子女一起住。房租省下了，就是凡事要看人脸色，说话也得掂量着。'; }
      if (k === 'ask') { const x = askKids(placeCons()); eff({ h: -3 }); return `跟子女开了口。他们凑了${wan(x)}帮你把账还了，嘴上没说什么。`; }
      if (k === 'move') {
        const H = S.house, elsewhere = !!H && H.city !== S.loc.city;
        moveTo(elsewhere ? cityLoc(H.p, H.city) : S.home); eff({ so: -2 });
        return elsewhere ? `搬回了${S.loc.city}自己的房子，不用再付房租了。` : `回到了老家${S.loc.city}，开销小了不少。`;
      }
      if (k === 'work') { startRehire(); eff({ hl: -1 }); return `又出去干活了：${c.work}。每年能挣${wan(S.flags.rehire.inc)}。`; }
      if (k === 'frugal') { S.flags.frugal = 1; eff({ h: -2 }); return '开始节衣缩食：菜挑便宜的买，衣服缝缝补补，能不出门就不出门。'; }
      if (k === 'dibao') { S.flags.dibao = 1; eff({ h: -2 }); return { t: '去社区申请了低保。填了好几张表，入户核查过了，名字在小区门口公示了一个星期。', f: '低保按家庭人均收入低于当地标准的差额发放，审批要入户调查、公示' }; }
      eff({ h: -1 }); return '咬着牙先扛着，想着过一阵就好了。';
    },
  },

  parentcare: {
    fork: true,
    build: () => {
      if (!(S.fam.mom.alive && S.fam.mom.ill === 1) && !(S.fam.dad.alive && S.fam.dad.ill === 1)) return null;
      const who = S.fam.mom.alive && S.fam.mom.ill === 1 ? 'mom' : 'dad', p = S.fam[who], wn = who === 'mom' ? '妈妈' : '爸爸';
      // 不在老家、也没和父母住在一起的，才有「回老家照顾」和「接到身边」；中风致残的自己干不了活，没有「回老家找份工作」
      const away = farFromParents(), work = isWorking();
      const ch = away
        ? [...(S.flags.disabled ? [] : [{ k: 'back', label: work ? '辞职回老家照顾' : '回老家照顾', sub: work ? '收入↓ 陪伴↑' : '陪伴↑', w: 1.5, tilt: { a: 0.5 } }]), { k: 'care', label: '花钱请护工', sub: '开销↑', w: 2, noWhy: true }, { k: 'take', label: `把${wn}接到身边`, sub: '', w: 1.5, tilt: { a: 0.4 } }]
        : [{ k: 'self', label: '自己照顾', sub: '健康↓ 陪伴↑', w: 2, tilt: { a: 0.5, c: 0.2 } }, { k: 'care', label: '花钱请护工', sub: '开销↑', w: 2, noWhy: true }];
      return { title: `${wn}病了`, body: `${wn}${p.age}岁了，${pick(['中风后行动不便', '查出了阿尔茨海默病，开始认不出人', '摔了一跤，髋骨骨折，卧床了'])}，需要人照顾。`, choices: ch, ctx: { who } };
    },
    apply: (k, c) => {
      S.fam[c.who].ill = 2;
      const wn = c.who === 'mom' ? '妈妈' : '爸爸';
      if (k === 'back' || k === 'take') S.flags.parWithMe = 1;
      if (k === 'back') {
        // 在职、待业的回去找份工作；已经退休的只是搬回去
        const was = S.loc.city, work = isWorking();
        if (S.job === 'retired') moveTo(S.home);
        else hire(S.home.kind === 'rural' ? (chance(0.5) ? 'farmer' : 'shop') : wpick({ clerk: 1, sales: 1, shop: 1 }), S.home);
        eff({ so: 4, h: -3 });
        return `${work ? `辞了在${was}的工作，` : `离开${was}，`}回到${placeName()}照顾${wn}。`;
      }
      if (k === 'care') { eff({ money: -placeInc() * 0.8, h: -2 }); return '请了护工，每个月的开销多了一大块。'; }
      if (k === 'take') { eff({ h: -3, so: 3, money: -placeInc() * 0.3 }); return '把老人接来同住。房子小了，日子挤了，但心里踏实些。'; }
      eff({ hl: -3, h: -3, so: 3 });
      if (S.flags.parWithMe) return `${isWorking() ? '每天下班回到家' : '每天在家'}，给${wn}喂饭、擦身、陪着说话。`;
      return `${isWorking() ? '每天下班先去' : '每天一早就去'}${bothParents() ? '爸妈' : wn}家，喂饭、擦身、陪着说话。`;
    },
  },

  illness: {
    fork: true,
    build: () => {
      const k = S.flags.ill.k, I = ILL[k] || ILL.cancer, ins = reimburse('local').emp ? '职工医保' : '城乡居民医保';
      const sub = w => `总费用约${wan(I.cost[w])}，${ins}报销后自付约${wan(oop(k, w))}`;
      const facts = {
        cancer: '中国癌症5年生存率为43.7%（2019–2021，国家癌症中心），城市高于农村；肺癌约29%、肝癌约14%、乳腺癌约81%',
        heart: '急性心梗住院期间死亡率约4%，出院后一年内约2.8%',
        stroke: '缺血性脑卒中一年内死亡率约3%–13%，约13%–33%的人留下较重残疾',
        liver: '肝硬化和肝癌在中国常与乙肝相关',
        resp: '中国40岁以上人群慢阻肺患病率约13.7%，大多数人从没做过肺功能检查',
      };
      return {
        title: '治疗', body: `${CAUSE[k]}。医生说要尽快决定治疗方案。你参加的是${ins}。`, fact: facts[k],
        choices: [
          { k: 'big', label: S.loc.kind === 'big' ? '去最好的三甲医院' : '去大城市的三甲医院', sub: sub('big') + (S.loc.kind === 'big' || S.loc.kind === 'capital' ? '' : '（异地就医，报销少一些）'), w: S.money > oop(k, 'big') ? 3 : 1 },
          { k: 'local', label: '在本地医院治', sub: sub('local'), w: 3 },
          { k: 'none', label: '保守治疗，不折腾了', sub: `自付约${wan(oop(k, 'none'))}`, w: S.age > 75 ? 2 : 0.4 },
        ],
      };
    },
    apply: k => {
      const il = S.flags.ill; il.treat = k;
      eff({ money: -oop(il.k, k), h: k === 'none' ? -2 : -4 });
      if (il.k === 'stroke' && chance(ILL.stroke.disable * (k === 'big' ? 0.7 : 1))) {
        S.flags.disabled = 1; eff({ hl: -15, h: -6 }); log('命保住了，但半边身子不太灵活，生活需要人照顾。', 'bad');
        // 干不了活了：到了能退休的年纪就退（见 sickRetireAge），否则辞职在家养病，到了那个年纪再退（huntMonth）。之后不再找工作（见 monthDecisions）
        if (isWorking()) {
          if (S.age >= sickRetireAge(S.job)) { log(RESID_PENSION_JOBS.has(S.job) ? '原来的活干不了了，不再干了。' : '干不了原来的工作了，单位给办了病退。', 'ev'); retire(); }
          else { quitJob('病退'); log('原来的活干不了了，辞了工作，在家养病。', 'ev'); }
        }
        S.flags.hunt = null;
      }
      if (S.debt > 0 && !S.flags.illDebt) { S.flags.illDebt = 1; log('为了治病，家里欠下了一笔债。', 'bad', '大病医疗费用曾是农村家庭致贫的主要原因：2016年建档立卡贫困户中约42%因病致贫'); }
      if (k === 'big') return '在大医院排了一个月队，住进了病房。家里人轮流请假来陪床。';
      if (k === 'local') return '在本地医院开始治疗。';
      return '决定不做大的治疗，回家好好过剩下的日子。';
    },
  },

  oldcare: {
    fork: true,
    build: () => {
      const has = kidsAlive().length > 0;
      // 付不付得起：养老院的费用减去养老金、子女给的、老伴的收入，差的部分要靠积蓄撑。撑不到两年的不能选；
      // 撑得越久越愿意去，撑满 CARE_YEARS 年（80 岁左右的余寿，估计）和收入够付的一样。原来不看钱，权重固定，付不起的也住进去，欠款一直累积到去世
      const fee = careFeeY(), short = Math.max(0, fee - oldIncomeY()), years = short ? Math.max(0, liquidBalance()) / short : Infinity;
      const careSub = `每年约${wan(fee)}${short ? `，养老金和子女给的钱每年差${wan(short)}${years < 2 ? '，积蓄撑不了两年' : ''}` : '，养老金够付'}`;
      const ch: Choice[] = [{ k: 'home', label: '去养老院', sub: careSub, off: years < 2, w: 1.5 * clamp(years / CARE_YEARS, 0.1, 1) }, { k: 'self', label: '还是自己住', sub: '', w: 2, tilt: { a: -0.4 } }];
      // 能不能搬去和子女住，看亲疏（actions.ts）：孩子们很少联系的，没人提这件事
      const kc = grownClose();
      if (has) ch.unshift({ k: 'kid', label: '搬去和子女一起住', sub: kc != null && kc < 35 ? '孩子们很少联系，没人提过这件事' : kc != null && kc >= 75 ? '孩子们一直在催你过去' : '', off: kc != null && kc < 35, w: 3 * clamp((kc ?? 70) / 70, 0.3, 1.5), tilt: { a: 0.3 } });
      const pt = S.fam.married && S.fam.partner && S.fam.partner.alive;
      return { title: '晚年', body: pt ? '年纪大了，老两口互相照应，也越来越吃力。' : '年纪大了，一个人生活越来越吃力。', choices: ch };
    },
    apply: k => {
      if (k === 'kid') { S.flags.oldLive = 'kid'; eff({ so: 5, h: 2 }); return (S.flags.grandkids || 0) > 0 ? '搬去和子女同住，每天看着孙辈进进出出。' : '搬去和子女同住，每天等着他们下班回来一起吃饭。'; }
      if (k === 'home') { S.flags.oldLive = 'home'; eff({ so: 2, h: -2 }); return '住进了养老院，和几个老人一间屋。每年的费用从养老金和积蓄里出。'; }
      eff({ so: -3 }); return '还是住在自己家，邻居偶尔过来看看。';
    },
  },

  // ---------- 家里的大事（规则在 kin.ts） ----------
  demolish: {
    fork: true,
    build: () => {
      if (!parentsWord()) return null; // 年初排下以后父母都走了：拆迁由继承的人处理（kin.ts）
      const H = S.famHouse, rural = S.home.kind === 'rural', u = rural ? 'rural' : 'urban';
      const cash = Math.round(H.v * DEMOL_K.cash[u] / 1e3) * 1e3, swap = Math.round(H.v * DEMOL_K.swap[u] / 1e3) * 1e3;
      return {
        title: '拆迁',
        body: `${H.where}${rural ? '老家的宅子' : '家里的老房子'}划进了征收范围，墙上画了一个红圈，里面写着“拆”。${parentsWord()}打电话来，问你的意思。房子估价约${wan(H.v)}。`,
        card: [['货币补偿', `约${wan(cash)}，含搬迁费和奖励`], ['产权调换', `等${DEMOL_K.swapWait}年，换一套约值${wan(swap)}的安置房`]],
        fact: '《国有土地上房屋征收与补偿条例》：货币补偿不得低于类似房地产的市场价格；被征收人可以选择货币补偿，也可以选择房屋产权调换。2013–2022 年全国棚户区改造累计开工 4300 多万套（住建部）',
        choices: [
          { k: 'cash', label: '拿钱', sub: `一次拿到补偿款，${parentsWord()}另买房子`, w: 3, tilt: { r: -0.2 } },
          { k: 'swap', label: '换安置房', sub: `新房更值钱，但要租房等${DEMOL_K.swapWait}年`, w: 2 },
          { k: 'hold', label: '先不签，等更好的条件', sub: '可能多拿，也可能闹僵', w: 0.6, tilt: { r: 0.5, a: -0.4 } },
        ],
      };
    },
    apply: k => demolish(k),
  },

  kidhome: {
    fork: true,
    build: () => {
      const kd = weddingKid(); if (!kd) return null;
      const c = kidHomeCost(kd), have = Math.max(0, S.money), son = kd.sex === 'M';
      const lack = (x: number) => have < x ? `，不够的${sibsAlive().length ? '找兄弟姐妹' : '找亲戚'}借` : '';
      // 自动抉择时按「这一项一共要花多少（连酒席）÷ 手上的钱」压低权重：钱够的不压，只够一半的压到四分之一；
      // 存款加一年的收入都不够的，不能选（原来不管存款多少，「首付全包」「一半首付」的权重都很高，会背上几十万到一百多万的债）
      const inc = Math.max(0, hhIncome());
      const fit = (x: number) => { const r = Math.min(1, have / Math.max(1, x + c.feast)); return r * r; };
      const off = (x: number) => have + inc < x + c.feast;
      const cash = cashLeft('你手上有'), br = c.bride >= 1000; // 有的省份彩礼数据是 0（不兴彩礼）
      const body = son
        ? `${kd.name}要结婚了。女方家里${br ? `提出彩礼${wan(c.bride)}，还希望` : '没要彩礼，只希望'}有一套婚房。${S.loc.city}一套90平米的房子约${wan(c.price)}，首付三成要${wan(c.down)}。${cash}。`
        : `${kd.name}要结婚了。男方家里准备买婚房，首付三成要${wan(c.down)}，还差一些。按老规矩，娘家要准备陪嫁。${cash}。`;
      const tooMuch = '存款加上一年的收入也不够';
      // 选项下面写和孩子的亲疏往哪边走（kin.ts 的 KID_HELP）
      const rem = ' · 亲疏↑', sore = ' · 亲疏↓';
      return {
        title: son ? '儿子的婚房' : '女儿的陪嫁', body,
        fact: '据贝壳研究院2021年对约40万名90后购房客户的调研，61.1%买房时靠父母出钱（全款或部分资助）',
        choices: son ? [
          { k: 'all', label: br ? '出彩礼，首付也全包了' : '首付全包了', sub: (off(c.bride + c.down) ? `一共${wan(c.bride + c.down)}，${tooMuch}` : `一共${wan(c.bride + c.down)}${lack(c.bride + c.down)}`) + rem, off: off(c.bride + c.down), w: 3 * fit(c.bride + c.down) },
          { k: 'part', label: br ? '出彩礼和一半首付' : '出一半首付', sub: (off(c.bride + c.down / 2) ? `一共${wan(c.bride + c.down / 2)}，${tooMuch}` : `一共${wan(c.bride + c.down / 2)}${lack(c.bride + c.down / 2)}`) + rem, off: off(c.bride + c.down / 2), w: 3 * fit(c.bride + c.down / 2) },
          { k: 'none', label: br ? '只出彩礼，房子让他们自己想办法' : '房子让他们自己想办法', sub: (br ? wan(c.bride) : '只出酒席钱') + sore, w: have < c.bride + c.down / 2 + c.feast ? 3 : 1 },
        ] : [
          { k: 'all', label: '陪嫁一辆车，再帮着出一半首付', sub: (off(c.car + c.down / 2) ? `一共${wan(c.car + c.down / 2)}，${tooMuch}` : `一共${wan(c.car + c.down / 2)}${lack(c.car + c.down / 2)}`) + rem, off: off(c.car + c.down / 2), w: 2 * fit(c.car + c.down / 2) },
          { k: 'part', label: '陪嫁一辆车', sub: (off(c.car) ? `${wan(c.car)}，${tooMuch}` : wan(c.car) + lack(c.car)) + rem, off: off(c.car), w: 3 * fit(c.car) },
          { k: 'none', label: '彩礼原样带过去，算作陪嫁', sub: '不额外出钱', w: 1.5 },
        ],
        ctx: { ...c, son },
      };
    },
    apply: (k, c) => {
      const kd = weddingKid(); if (!kd) return null;
      const spend = c.feast + (c.son ? c.bride + (k === 'all' ? c.down : k === 'part' ? c.down / 2 : 0) : (k === 'all' ? c.car + c.down / 2 : k === 'part' ? c.car : 0));
      marryKid(kd, spend, k === 'all' ? KID_HELP.all : k === 'part' ? KID_HELP.part : c.son ? KID_HELP.noneSon : KID_HELP.noneDau);
      eff({ h: k === 'none' ? (c.son ? -2 : 1) : 4 });
      const owe = `${c.son && c.bride >= 1000 ? '连彩礼、酒席在内' : '连酒席在内'}，一共花了约${wan(spend)}。` + (S.debt > 0 ? `目前还欠着${wan(S.debt)}。` : '');
      if (c.son) return { t: `${kd.name}结婚了。${k === 'none' ? '婚房没买成，小两口先租房住，亲家那边有些不高兴。' : `你出了${k === 'all' ? '全部' : '一半'}首付，婚房写的是他们的名字。`}${owe}`, k: 'good' };
      return { t: `${kd.name}出嫁了。${k === 'none' ? '男方给的彩礼，你们原样让她带了过去。' : k === 'all' ? '你陪嫁了一辆车，还帮小两口出了一半首付。' : '你陪嫁了一辆车。'}${owe}`, k: 'good' };
    },
  },

  sibloan: {
    build: () => {
      const adults = sibsAlive().filter(s => s.age >= 22); if (!adults.length || S.money <= 0) return null;
      const s = pick(adults), why = pick(['买房凑首付', '做生意周转', '孩子要上学', '家里有人看病']);
      const amt = Math.max(1e4, Math.round(Math.min(S.money * 0.5, placeInc() * 1.5) / 1e3) * 1e3);
      return {
        title: `${s.rel}来借钱`,
        body: `${s.rel}打来电话，${parentsWord() ? `先问了问${parentsWord()}的身体` : '先说了说家里的近况'}，又绕了半天，最后说${why}，想借${wan(amt)}。你手上有${wan(S.money)}。`,
        fact: '向父母、兄弟姐妹、朋友借钱是中国家庭借钱的主要渠道之一，越穷的家庭越依赖这类借款（基于中国家庭金融调查的研究）',
        choices: [
          { k: 'all', label: `借${wan(amt)}`, sub: '亲兄弟姐妹，不打借条', w: 2.5, tilt: { a: 0.5 } },
          { k: 'half', label: `先借${wan(Math.round(amt / 2 / 1e3) * 1e3)}`, sub: '说手头只有这么多', w: 2 },
          { k: 'no', label: '不借', sub: '可能伤感情', w: 1.2, tilt: { a: -0.4, c: 0.2 } },
        ],
        ctx: { rel: s.rel, amt },
      };
    },
    apply: (k, c) => {
      if (k === 'no') { eff({ so: -4, h: -2 }); return { t: `你说最近手头也紧。${c.rel}说“那算了”。之后过年见面，话少了很多。`, k: 'bad' }; }
      const x = k === 'all' ? c.amt : Math.round(c.amt / 2 / 1e3) * 1e3;
      lendSib(c.rel, x); eff({ so: 2 });
      return `借给了${c.rel}${wan(x)}，没打借条。`;
    },
  },

  // 父母都走了、房子归了你（独生子女，或者按老规矩归你）：七七过后回去收拾老房子，定下它以后怎么办。
  // 留着的，以后每隔几年回去一趟，最后塌了、拆了、收回去了（content/echoes.ts 的 oldHomeVisit、oldHomeEnd）
  oldhome: {
    fork: true,
    build: () => {
      const i = S.inheritedHomes?.findIndex(home => !home.reviewed) ?? -1, home = i >= 0 ? S.inheritedHomes[i] : null;
      if (!home) return null;
      const rur = S.home.kind === 'rural' && home.city === S.home.city, where = rur ? placeName(S.home) : home.city;
      return {
        title: '老房子',
        body: `七七过了，你回${where}收拾爸妈的房子。${rur ? '院子里的草长到了膝盖，灶台上还放着妈妈用惯的那口锅。' : '屋里的摆设和你小时候差不多，墙上的挂历还停在爸妈走的那个月。'}房子估价约${wan(home.v)}。`,
        choices: [
          { k: 'sell', label: '卖掉', sub: `到手约${wan(home.v * 0.95)}；以后回去，就没有自己的家了`, w: liquidBalance() < 0 ? 5 : 2, tilt: { c: 0.3 } },
          { k: 'move', label: '搬回去住', sub: '住进去，省下房租', off: !!S.house || home.share < 0.999, w: 1 },
          { k: 'keep', label: '留着，逢年过节回去看看', sub: '不变现，隔几年要回去收拾一趟', w: rur ? 3 : 1.5, tilt: { n: 0.3 } },
        ], ctx: { index: i, rur },
      };
    },
    apply: (k, c) => {
      const home = S.inheritedHomes?.[c.index];
      if (!home) return '';
      S.flags.oldHome = { k, at: S.age, rur: c.rur };
      if (k === 'sell') { const x = sellInherited(c.index); return `把爸妈的房子卖了，到手${wan(x)}。交钥匙那天，你把门上的春联揭了下来，折好放进了包里。`; }
      if (k === 'move' && !S.house && home.share >= 0.999) {
        S.house = { city: home.city, p: home.p, v: home.v, paid: 0, at: S.age };
        moveTo(home.p === S.home.p && home.city === S.home.city ? { ...S.home } : cityLoc(home.p, home.city));
        S.inheritedHomes.splice(c.index, 1);
        return `搬回了爸妈留下的房子。夜里躺在小时候睡的那张床上，听得见${c.rur ? '院子里的狗叫' : '楼下有人在下棋'}，和很多年前一样。`;
      }
      home.reviewed = true;
      return '房子留了下来。走之前，你把家具都盖上了旧床单，锁门的时候，在门口站了一会儿。';
    },
  },

  inheritedhome: {
    build: () => {
      const index = S.inheritedHomes?.findIndex(home => !home.reviewed) ?? -1;
      const selected = index >= 0 ? index : 0, home = S.inheritedHomes?.[selected];
      if (!home) return null;
      return { title: '继承的房子怎么安排', body: `${home.city}的房产权益估值约${wan(home.v)}。这笔资产还没有变成现金。`,
        choices: [
          { k: 'sell', label: '出售，拿到现金', sub: `扣除交易折价后约${wan(home.v * 0.95)}`, w: liquidBalance() < 0 ? 5 : 1 },
          { k: 'move', label: '搬进去住', sub: '省下当地的房租', off: !!S.house || home.share < 0.999, w: 2 },
          { k: 'keep', label: '先留着', sub: '继续持有，不计租金收入', w: 2 },
        ], ctx: { index: selected } };
    },
    apply: (choice, context) => {
      const home = S.inheritedHomes?.[context.index];
      if (!home) return '';
      if (choice === 'sell') return `出售了继承的房产权益，实际到账${wan(sellInherited(context.index))}。`;
      if (choice === 'move' && !S.house && home.share >= 0.999) {
        S.house = { city: home.city, p: home.p, v: home.v, paid: 0, at: S.age };
        moveTo(home.p === S.home.p && home.city === S.home.city ? { ...S.home } : cityLoc(home.p, home.city));
        S.inheritedHomes.splice(context.index, 1);
        return '搬进了父母留下的房子，往后不用再付这边的房租。';
      }
      home.reviewed = true;
      return '把房子留了下来。房产记在名下，存款没有增加。';
    },
  },

  heritage: {
    fork: true,
    build: () => {
      const H = S.famHouse, f = S.fam, rural = S.home.kind === 'rural';
      const bros = sibsAlive().filter(s => s.sex === 'M').length;
      const eq = heirShares(1), cashOnly = heirShares(0), all = heirShares(eq.n);
      // 老规矩：房子（尤其农村的宅子）留给儿子。你是女儿、家里有兄弟时，多半让出来；你是唯一的儿子时，多半归你
      const daughter = S.sex === 'F' && bros > 0, onlySon = S.sex === 'M' && bros === 0;
      const got = (x: number) => x >= 100 ? `你分到约${wan(x)}` : '存款没剩下什么，你几乎分不到钱';
      const ch: Choice[] = [{ k: 'equal', label: '房子卖了，所有东西平分', sub: got((eq.cash + eq.house * 0.95) / eq.n), w: rural ? 1.5 : 3 }];
      if (onlySon) ch.push({ k: 'take', label: '按老规矩，房子归你，姐妹只分存款', sub: `继承约${wan(all.share)}的资产，房子暂不变现`, w: rural ? 3 : 1, tilt: { a: -0.3 } });
      const heir = bros ? '兄弟' : '姐妹';
      if (!onlySon) ch.push({ k: 'give', label: `房子留给${heir}，你只分存款`, sub: got(cashOnly.share), w: daughter ? (rural ? 4 : 2) : 1, tilt: { a: 0.5 } });
      ch.push({ k: 'court', label: '谈不拢，去法院', sub: '按法律平分，但要打官司', w: 0.12, tilt: { a: -0.6, r: 0.3 } });
      return {
        title: '老房子怎么分',
        body: `爸妈都走了，留下${H.where}的${rural ? '老宅' : '老房子'}（约${wan(eq.house)}）${eq.cash >= 100 ? `和存款约${wan(eq.cash)}` : '，存款没剩下什么'}。兄弟姐妹${eq.n}个人坐在一起，商量怎么分。${daughter && rural ? '村里的老规矩是，房子和宅基地留给儿子。' : ''}`,
        fact: '《民法典》第1126条：继承权男女平等。第1130条：同一顺序继承人继承遗产的份额，一般应当均等；继承人协商同意的，也可以不均等',
        choices: ch, ctx: { n: eq.n, daughter, onlySon, heir },
      };
    },
    apply: (k, c) => {
      // 记下是哪一位兄弟姐妹（让出房子时是拿到房子的那位，打官司时是年纪最大的那位），回响里接着写（content/echoes.ts）
      const sibs = S.fam.sibs.map((s, i) => ({ s, i })).filter(x => x.s.alive), bro = sibs.find(x => x.s.sex === 'M');
      S.flags.heir = { k, at: S.age, sib: (k === 'give' && bro ? bro : sibs.sort((a, b) => b.s.age - a.s.age)[0])?.i ?? -1 };
      if (k === 'give') { const x = inheritSplit(0, true); eff({ so: 2, h: c.daughter ? -2 : 0 }); return `父母都走了。房子留给了${c.heir}，${x >= 100 ? `你分到存款约${wan(x)}` : '存款没剩下什么，你什么也没分到'}。${c.daughter ? '你没说什么，回去的路上一直没说话。' : ''}`; }
      if (k === 'take') { const x = inheritSplit(c.n, true); eff({ so: -2 }); return `父母都走了。按老规矩，房子归了你，连同存款共继承约${wan(x)}的资产，房子还没有卖。姐妹们没争，只是后来走动少了。`; }
      const x = inheritSplit(1, true, true);
      if (k === 'court') { const fee = Math.round(x * 0.05 / 1e2) * 1e2; eff({ money: -fee, so: -8, h: -5 }); return { t: `父母都走了，兄弟姐妹为老房子打了一年多官司。按法律平分，你分到约${wan(x)}，律师费花了${wan(fee)}。兄弟姐妹之间，从此不再来往。`, k: 'bad' }; }
      eff({ so: -1 }); return `父母都走了。老房子卖了，所有东西兄弟姐妹${c.n}人平分，你分到约${wan(x)}。`;
    },
  },

  // ---------- 工作和晚年的关口（规则在 turns.ts） ----------
  // 一生最多问两次、隔六年以上；别的年份没人来问你，名单上有没有你听天由命（fate：留下来的和拼命加班的一样多）
  layofflist: {
    fork: true,
    quiet: () => askAgain('layofflist', 2, 6) ? false : 'fate',
    build: () => {
      // 这一年已经因为「35岁」被裁过的，不再有裁员名单
      if (!(JOBS[S.job] && JOBS[S.job].priv) || doneAge('crisis') === S.age || S.done.promo === S.age) return null; // 这一年刚升过职的也不上名单
      // 失业保险金能领几个月按缴费年数算（finance.ts 的 uiMonths）；S.jobY 是这一行干了几年（跳槽了也接着算），所以写「这一行」
      const pct = ri(1, 3) * 10, n = severance(), ui = uiMonths();
      return {
        title: '裁员名单',
        body: `${asked('layofflist') ? `公司又要裁员了，这一轮大约裁掉${pct}%的人。HR又开始一个个约谈，这回有人提前给你透了风：名单上可能有你。` : `公司说要“优化组织结构”，这一轮大约要裁掉${pct}%的人。HR开始一个个约谈，有人悄悄告诉你，名单上可能有你。`}${S.jobY ? `你干这一行${S.jobY}年了` : '你干这一行还不到一年'}${S.age >= 35 ? `，今年${S.age}岁` : ''}。`,
        card: [['如果被裁', `在这家公司干了${(S.empY || 0) >= 1 ? `${Math.floor(S.empY)}年` : '不到一年'}，按N+1补偿约${wan(n)}`], ['失业保险金', !S.flags.empIns ? '没交过失业保险' : ui ? `最长可以领${ui}个月` : '失业保险交了不满一年，领不了']],
        fact: '《劳动合同法》第47条：经济补偿按在本单位的工作年限，每满一年支付一个月工资；第40条：没有提前30天通知的，再额外支付一个月工资。2025年全国城镇调查失业率平均5.2%（国家统计局）',
        choices: [
          { k: 'stay', label: '拼命加班，表现给领导看', sub: '累，未必有用', w: 3, tilt: { c: 0.5 } },
          { k: 'connect', label: '找领导吃饭，托托关系', sub: S.st.so >= 60 ? '你人缘不错' : '你在公司里人缘一般', w: 1.5, tilt: { e: 0.5 } },
          { k: 'next', label: '悄悄投简历，先找好下家', sub: S.age >= 35 ? '这个年纪不好找' : '', w: 2, tilt: { r: 0.4 } },
          { k: 'take', label: '主动去谈，拿N+1走人', sub: `约${wan(n)}`, w: 1, tilt: { n: -0.3, a: 0.2 } },
        ],
      };
    },
    apply: k => {
      const cut = () => { const n = layOff(); eff({ h: -6 }); return n; };
      if (k === 'fate') {
        if (chance(KEEP.stay)) return { t: vary('listFate0', ['公司又裁了一轮人。名单下来，上面没有你。', '又一轮裁员，隔壁组走了一半。你的名字不在名单上。', '公司又在“优化”。你低着头干了三个月的活，最后名单上没有你。']), minor: 1 };
        const n = cut();
        return { t: vary('listFate1', [`公司又裁了一轮人，这回名单上有你。拿了${wan(n)}补偿。`, `又一轮裁员。HR约你谈话，十分钟就签了字，拿了${wan(n)}补偿。`]), k: 'bad' };
      }
      if (k === 'take') { const n = layOff(); eff({ h: -2 }); return `你主动找HR谈了，签了协议，拿了${wan(n)}补偿。收拾东西那天，工位上的绿萝送给了隔壁同事。`; }
      if (k === 'next') {
        if (chance(KEEP.next())) { jumpShip(); eff({ h: 3 }); return { t: `名单公布之前，你拿到了另一家公司的offer，还是做${JOBS[S.job].n}，工资涨了一点。`, k: 'good' }; }
        if (chance(KEEP.nextStay)) { eff({ h: -2 }); return '简历投了几十份，只有两个面试，都没下文。好在这一轮名单上最后没有你。'; }
        const n = cut(); return { t: `简历投了几十份，都没下文。名单下来，上面有你。拿了${wan(n)}补偿。`, k: 'bad' };
      }
      if (k === 'connect') {
        eff({ money: -placeInc() * 0.05 });
        if (chance(KEEP.connect())) { eff({ so: 2 }); return '请领导吃了两顿饭，过年还送了礼。名单下来，上面没有你。'; }
        const n = cut(); eff({ so: -2 }); return { t: `饭也请了，礼也送了。名单下来，上面还是有你。领导说“我也没办法”。拿了${wan(n)}补偿。`, k: 'bad' };
      }
      eff({ hl: -4, h: -3 });
      if (chance(KEEP.stay)) return '连着三个月最后一个走。名单下来，上面没有你，旁边的工位空了好几个。';
      const n = cut(); return { t: `连着三个月加班到深夜，名单下来，上面还是有你。拿了${wan(n)}补偿。`, k: 'bad' };
    },
  },

  retireplan: {
    fork: true,
    build: () => {
      const j = lastJob(), f = S.fam, rural = S.loc.kind === 'rural';
      const kidsGrown = kidsAlive().some(k => k.married || k.age >= 22), away = awayFromHome();
      const ch: Choice[] = [], work = rehireText();
      // 中风致残的不再返聘、不去带孩子；还没有孙辈的，是去子女那边帮着照应家里
      const dis = !!S.flags.disabled, gk = (S.flags.grandkids || 0) > 0;
      if (j !== 'farmer' && S.st.hl > 40 && !dis) ch.push({ k: 'rehire', label: '再干几年', sub: work, w: S.pension < placeInc() * 0.6 ? 3 : 1.5, tilt: { c: 0.4 } });
      if (kidsGrown && !dis) ch.push({ k: 'grand', label: gk ? '去帮子女带孩子' : '搬去子女那边住', sub: gk ? '搬去他们那边住' : '帮他们做做饭、看看家', w: gk ? 3.5 : 1.5, tilt: { a: 0.4 } });
      if (away) ch.push({ k: 'home', label: '回老家养老', sub: `回${S.home.city}，老邻居、老同学都在`, w: 2, tilt: { r: -0.3 } });
      if (!rural && S.money > placeInc() * 3 && S.st.hl > 45) ch.push({ k: 'snow', label: '冬天去海南，夏天回来', sub: '每年花一笔房租和路费', w: 1, tilt: { r: 0.4 } });
      ch.push({ k: 'school', label: '上老年大学，跳跳广场舞', sub: '书法、合唱、摄影……', w: 2, tilt: { e: 0.5 } });
      const pen = S.pension ? `每月养老金约${wan(S.pension / 12)}。` : '';
      return {
        title: '退休以后',
        body: `${j === 'farmer' ? '地种不动了，交给了亲戚。' : `${S.age}岁，退休了。`}${pen}${gk && !dis ? '子女那边的孙辈还小，' + (f.married && f.partner && f.partner.alive ? '老伴总念叨着' : '你总惦记着') + '想去帮忙。' : ''}往后的日子，打算怎么过？`,
        fact: '2010年人口普查：60岁及以上老人的主要生活来源，城市66%是离退休金，农村41%靠自己劳动、48%靠家人供养',
        choices: ch.slice(0, 4), ctx: { work },
      };
    },
    apply: (k, c) => {
      if (k === 'rehire') { startRehire(); eff({ so: 1, h: 1 }); return `闲不住，${c.work}。每年多挣${wan(S.flags.rehire.inc)}。`; }
      if (k === 'grand') { S.flags.grandHelp = 1; eff({ so: 3, h: 2, hl: -1, money: -placeInc() * 0.1 }); return { t: (S.flags.grandkids || 0) > 0 ? '搬去子女家，住进了次卧。每天买菜、做饭、接送孙辈，比上班还忙。' : '搬去子女家，住进了次卧。每天买菜、做饭，等他们下班回来。', f: '约41%的60岁及以上老人和成年子女住在一起（中国健康与养老追踪调查 CHARLS 基线）' }; }
      if (k === 'home') { goHomeOld(); eff({ so: 3, h: 3 }); return `回到了${S.loc.city}。早上去公园打拳，下午和老同学喝茶、打牌。`; }
      if (k === 'snow') { startSnowbird(); eff({ h: 4 }); return { t: '入冬以后，和一群老乡在海南租了间房，住到开春再回来。', f: '2017年10月到2018年4月，在海南过冬的“候鸟”约165万人，多是北方来的老人（海南省数据）' }; }
      eff({ so: 4, kn: 2, h: 3 }); return { t: `报了老年大学的${pick(['书法班', '合唱团', '摄影班', '国画班', '智能手机班'])}，每周去两次。晚上还加入了小区的广场舞队。`, f: '全国有7.6万多所老年大学和老年学校，在校学员1000多万人（中国老年大学协会，2024年）' };
    },
  },
  // 回响引出的岔路口（发小拉你创业、找你借钱）
  ...ECHO_DEC,
};
