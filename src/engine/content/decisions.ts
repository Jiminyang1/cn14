// 抉择：哪些抉择会出现、在哪个月（monthDecisions、yearDecisions、schoolDecision），以及每个抉择的选项和结果（DEC）。
// 抉择：{ build: () => { title, body, fact?, card?, choices, ctx? } | null, apply: (选中的 k, ctx) => 文字或{t,k,f} | null }

import { gradDoc, lastDoc, markDoc, marryDoc, schoolRows, unitName, vocSchool } from '../docs';
import type { Choice, Partner } from '../types';
import { flog, fpow } from '../fmath';
import { BIG, BIRTH_TOTAL, NATION, PBY } from '../data';
import { CAUSE } from '../mortality';
import { EDU_LV, HS_NAME, UNIS, admit, enroll, pickMajor, uniLoc, gkLines, gkPool, gkRank, gkResolve, gkScore, gkShock, hsTier, majorOrder, schoolStart, tutorFee } from '../education';
import { gkAgain, gkApps, gkBase, gkLabel, gkMiss, gkParse, gkPick, gkSchoolLabel, gkSheet } from './gaokao';
import { ILL, illSurviveP, oop, reimburse } from '../health';
import { JOBS, RAISE, RESID_LOW, RESID_PENSION_JOBS, civilP, civilTry, didJob, gig, gradJob, hire, hireInCity, homeJob, isWorking, mjDream, pickJob, pickVocMj, quitJob, raise, retire, workInCity } from '../career';
import { supportOf } from '../family';
import { LOVE_COLD, MEET_HOW, togYrs, READY0, READY_K, becameJob, breakUp, bianzhi, soon, wedAgeOK, wedMark, wedTerms, famSay, famView, feelWord, loveOf, loveWord, noteLove, partnerBrief, selfP, theirWhys, matchmaker, mShift, mutualP, myEdu, partnerInc, partnerJob, partnerLoc, partnerRows, pickW, ptJobName, theirPar, theirView, togetherLine, wedLine, worstOf, SLOW_RELENT } from '../romance';
import { S } from '../state';
import { log, logLater, nth, nthOf, seedSay, vary } from '../journal';
import { badCredit, houseAt, houseUp, upsize, rentY, buyNow, houseHelp, houseHere, houseHome, inlawHelp, mate, foreclose, hhIncome, loanBal, loanArrears, loanPayY, planSub, prepayLoans, sellHouse, sellInherited } from '../housing';
import { awayFromHome, cityLoc, farFromParents, homeCity, migrantCity, moveTo, placeCons, placeHp, placeInc, placeLive, placeName, wageBase } from '../place';
import { babyP, canBaby, conceive, kidsAlive, sibsAlive, sibsWord } from '../family';
import { MONTHS, calMonth, calYear, perMonth } from '../monthly';
import { livingCost, styleOf } from '../budget';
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
    homeAsk?: number;  // 房子在老家、人在外面：问你要不要在这座城市安家是几岁（抉择 homehere，一生只问这一次）
    houseWhy?: string; // 这次问买房是因为什么：wed 对方家里说了没房不能结婚（抉择 marry 被拒之后马上问）
    houseWed?: string; // 为了结婚问过买房的是哪一位对象（等着婚房的，钱够了再问一次，每位对象一次）
    hsFee?: number;    // 花钱上的民办高中：一年学费多少（抉择 zhongkao，household.ts 的 payTuition 每年 9 月交）
    romAsk?: number;   // 停下来问过几次「心动」（第一次总要问，以后只问要紧的人，见抉择 romance 的 quiet）
    seekK?: string;    // 上一回「还没有工作」是怎么定的（第二回接着写）
    romNo?: number;    // 上一回心动说了「只做朋友」「先顾好眼前」是几岁（之后三年只问要紧的人）
    driftAt?: number;  // 上一次在时间线上写「认识了一个人，没了下文」是几岁
    asks?: Record<string, { n: number; a: number }>; // 反复出现的抉择问过几次、上一次是几岁（askAgain）
    preAll?: number;   // 问「提前还房贷？」时已经够一次还清了（以后不再为这个问）
    feast?: { k: 'big' | 'small' | 'none'; at: number; who: string; x: number; host: 'dad' | 'mom' };
    inhM?: number;     // 继承父母遗产是出生后第几个月（household.ts 的 inheritSplit）
    oldHome?: { k: 'sell' | 'move' | 'keep' | 'fell'; at: number; rur: boolean }; // 爸妈的老房子归了你以后怎么办的（抉择 oldhome）
    homeBack?: { k: 'home' | 'bring' | 'stay'; at: number }; // 人到中年回不回老家（抉择 homeback）：怎么选的、几岁（回响 homeBackLife）
    sibAsk?: { rel: string; k: string; amt: number; at: number; why: string; back: number | null }[]; // 兄弟姐妹来借钱：每一回是谁、怎么定的、借了多少、几岁还（null 是没还）
    heir?: { k: string; at: number; sib: number }; // 兄弟姐妹怎么分的老房子（抉择 heritage）、几岁、拿到房子或者打官司的是哪一位（S.fam.sibs 的下标） // 升学宴：怎么办的、几岁、随礼的一位亲戚和他随了多少、谁张罗的
  }
}
import { chance, clamp, gauss, pick, ri, wpick } from '../rng';
import { eff } from '../stats';
import { bothParents, carer, homeWord, parentsWord } from '../parents';
import { divorce, rural } from './events';
import { ECHO_DEC, meetCrush, palAtWed } from './echoes';
import { LATE_DEC, lateMonth } from './late';
import { KID_DEC, kidDecisions } from './kid';
import { KIDS_DEC, kidsDecisions, withMe } from './kids';
import { MID_DEC, midDecisions, midMonth } from './mid';
import { YC_DEC, ycDecisions, ycMonth } from './yearcards';
import { MAJOR_DEC, mjDue, mjGradLine, mjMark, turnJob } from './major';
import { autoFocus, domK, setSlot } from '../focus';
import { autoPick } from '../lifecycle';
import { grownClose, kidClose } from '../actions';
import { wan } from '../format';
import { careFeeY, maidFeeY, mySize, oldIncomeY, uiMonths } from '../finance';
// 晚年住养老院的抉择：积蓄要撑多少年才和收入够付的一样愿意去（80 岁左右的余寿约 9 年，估计）
const CARE_YEARS = 9;
import { borrowMoney, changeMoney, liquidBalance } from '../accounts';
import { inKg } from '../schedule';
import { KID_HELP, demolDue, demolish, famPayBride, kidHomeCost, lendSib, marryKid, weddingKid } from '../kin';
import { demolBuild } from '../demol';
import { atKid, hostKid, kidCity, kidsW, moveInKid, moveOutKid, pickHost } from '../abode';
import { wedLocal } from './origin';
import { abroadChoice, abroadHead, famPays, goAbroad, houseHelpWord, illBack, studyNote } from './backing';
import { heirShares, inheritSplit, nurseY } from '../household';
import { KEEP, goHomeOld, jumpShip, lastJob, layOff, listDue, rehireText, severance, startRehire, startSnowbird } from '../turns';
import { pz, shape } from '../personality';
import { type Offer, byScore, curPkg, gradOffers, hopOffers, noise, offerChoice, offerScore, payW, pkgW, roleDo, takeOffer, vocOffers } from './offers';
import { orgName, orgOf } from '../org';
import { DIBAO_M, DOWNSIZE_K, KID_ADV_Y, PAR_SHARE, SELL_K, askKids, askParents, parentsCan, dibaoOK, downsize, freshOut, grownKids, kidSupportY, parWord, tightDue, tightText } from '../tight';
import { hobby } from '../hobby';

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

// 选项「成了」的几率不写在小字里：写在选项的 p 上（types.ts 的 Choice），界面上统一画成五个圆点（ui/Odds.tsx）。
// p 就是 apply 里那一次 chance() 用的数，或者按同一个公式算出来；build 里算，不耗随机数
// 考研：总体录取率约 27%–32%（2024–2025）；名校有推免名额，高得多。再看学识
const KAOYAN: Record<string, number> = { top: 0.75, '211': 0.6, ben1: 0.38, ben: 0.3, zhuan: 0.15 };
const kaoyanP = () => clamp((KAOYAN[S.flags.tier] || 0.3) + (S.st.kn - 62) / 50, 0.08, 0.92);
// 常有人跨考的几个（法硕非法学、会计专硕、金融专硕、计算机、学科教学）；跨考比本专业难一截，计算机、金融更难
const KY_CROSS = ['计算机', '会计', '法学', '金融', '师范教育'];
const crossP = (m: string, own: number) => clamp(own - 0.1 - (m === '计算机' || m === '金融' ? 0.1 : 0), 0.05, 0.9);
// 考研和高考一样只填一行：考哪所学校、考什么专业（界面上 ui/Modal.tsx 的 PairForm）。学校：本校，再加几所比本校好的
// （读书那个省、老家那个省的 211、985 各一所，北京上海的一所），没读过省属重点的再加一所老家省城的省属重点。
// 考比本校高一档的，每高一档少一成二；同一档的外校也比本校难一点（本校有保研名额、熟悉老师）。考上了外校的，往后按好的那一档算（S.flags.tier）
const KY_RK: Record<string, number> = { top: 4, '211': 3, ben1: 2, ben: 1, zhuan: 0 };
const kyRk = (u: any) => u.tier === '985' ? (u.pct < 0.003 ? 5 : 4) : u.tier === '211' ? 3 : u.tier === 'ben1' ? 2 : 1;
const KY_TIER: Record<string, string> = { '985': 'top', '211': '211', ben1: 'ben1' };
type KyU = { name: string; city: string; prov: string; tier: string; label: string; p: number; own?: 1 };
function kySheet(own: string | undefined, crosses: string[], kyP: number) {
  const U = S.flags.uni, me = KY_RK[S.flags.tier] ?? 1, hp = S.home.p, us: KyU[] = [];
  if (U) us.push({ name: U.name, city: U.city, prov: U.prov, tier: U.tier, label: `本校 · ${gkSchoolLabel(U)}`, p: kyP, own: 1 });
  const add = (u: any) => {
    if (!u || us.length >= 5 || us.some(x => x.name === u.name)) return;
    const gap = kyRk(u) - me;
    us.push({ name: u.name, city: u.city, prov: u.prov, tier: u.tier, label: gkSchoolLabel(u), p: clamp(kyP - 0.05 - 0.12 * Math.max(0, gap) + 0.04 * Math.max(0, -gap), 0.05, 0.9) });
  };
  const up = (u: any) => kyRk(u) > me || (kyRk(u) === me && me >= 3), easy = (xs: any[]) => xs.sort((a, b) => b.pct - a.pct)[0];
  for (const pv of [...new Set([U?.prov, hp].filter(Boolean))]) for (const t of ['211', '985']) add(easy(UNIS.filter(u => u.prov === pv && u.tier === t && up(u))));
  add(easy(UNIS.filter(u => (u.city === '北京' || u.city === '上海') && u.tier === '985' && up(u) && u.pct >= 0.002)));
  if (me < 2) { const cap = PBY[hp].cities[0]; add({ name: `${cap}的一所省属重点大学`, city: cap, prov: hp, tier: 'ben1' }); }
  const ms = [...(own ? [{ k: own, label: `${own}（本专业）` }] : []), ...crosses.map(m => ({ k: m, label: `${m}（跨考）` }))];
  const p: Record<string, number> = {};
  us.forEach((u, i) => { for (const m of ms) p[`${i}|${m.k}`] = m.k === own ? u.p : crossP(m.k, u.p); });
  return { us, ms, p };
}
/** 考研那一行怎么说：「考武汉大学的研究生，跨考会计」 */
function kyLabel(k: string, ctx: any) {
  const [, i, m] = k.split('|'), u: KyU | undefined = ctx.ky?.us[+i];
  if (!u || !m) return null;
  return `考${u.own ? '本校' : u.name}的研究生，${m === ctx.own ? `接着读${m}` : `跨考${m}`}`;
}
const CRISIS_SAME = 0.55; // 「35岁」被裁以后找到类似的工作（估计）
const HOP_ASK = 0.5;      // 拿着 offer 找领导谈，领导松口（估计）
const MOVE_BZ = 0.5;      // 结了婚两地：有编制的那一位肯辞了跟过来（估计）
// 感情淡了、婚姻亮红灯，好好谈一次谈得开：合得来、感情还在的大一些，异地的小一些（估计）
const coldTalkP = (d: Partner) => clamp(0.3 + 0.5 * d.fit - (d.city !== S.loc.city ? 0.15 : 0), 0.1, 0.85);
const splitTalkP = (p: Partner) => clamp(0.25 + 0.5 * p.fit + ((p.love ?? 63) - 50) / 200, 0.1, 0.8);
// 异地：Ta 肯不肯辞了工作跟过来看感情，有编制的舍不得；先把婚结了的肯得多（估计）
const ldrComeP = (d: Partner) => (0.35 + d.love / 250) * (bianzhi(d.jk) ? 0.5 : 1);
const ldrWedP = (d: Partner) => (0.6 + d.love / 250) * (bianzhi(d.jk) ? 0.6 : 1);
// 见家长缓一缓：过一阵再见，不同意的每一边各有 SLOW_RELENT 松口（romance.ts 的 meetParents）；两边都松了口才算成
const slowP = (d: Partner) => (d.par < 0 ? SLOW_RELENT : 1) * (d.tpar < 0 ? SLOW_RELENT : 1);
const cashLeft = (have = '存款还有') => `${have}${wan(S.money)}${S.debt > 0 ? `，另有欠款${wan(S.debt)}` : ''}`;

// 找工作要花的月数（估计）：降低要求找份普通工作 2–12 个月（平均 7），回老家托亲戚朋友 1–8 个月。
// 按年推进时，从失业到「还没有工作」弹出平均约一年，这一年都没有工资；按月以后抉择一两个月内就弹出，
// 找工作的时间放在这里。18–60 岁每 100 人年待业的月数：按年时 51.6，按月 31.5（其中备考公务员都是 8.2），
// 即待业约占这个年龄段时间的 2.6%（按年时 4.3%；2025 年城镇调查失业率平均 5.2%，分母是劳动力）
export const HUNT: Record<'any' | 'home', [number, number]> = { any: [2, 12], home: [1, 8] };
// 中风致残、干不了活的人什么时候退休：交职工养老保险的单位职工办病退（因病完全丧失劳动能力，男 50 岁、女 45 岁起）；
// 务农、打零工、个体户这些只交城乡居民养老保险的，60 岁起领城乡居民养老金
const sickRetireAge = (job: string) => RESID_PENSION_JOBS.has(job) ? 60 : S.sex === 'M' ? 50 : 45;
// 大病怎么治：[去大医院, 在本地医院]
const TREAT: Record<string, [string, string]> = {
  cancer: ['手术做了六个小时，接着是一轮一轮的化疗。头发一把一把地掉，你干脆让人剃了光头。', '在本地医院做了手术，接着化疗。每次化疗完吐得吃不下饭，过两天又硬撑着吃。'],
  heart: ['放了两个支架，在心内科住了半个月。', '在本地医院放了一个支架，住了十来天。'],
  stroke: ['在神经内科住了一个月，每天做康复，从扶着墙走开始练。', '在本地医院住了一个月，每天做康复，从扶着墙走开始练。'],
  liver: ['住了一个多月，每天抽血、输液，肚子里的水抽了好几回。', '在本地医院住了一个多月，出院时带回来一大袋药。'],
  resp: ['在呼吸科住了半个月，出院时带回来一台制氧机。', '在本地医院住了半个月，出院时带回来一台制氧机和一大袋药。'],
};
const OLD_CANCER: [string, string] = ['专家会诊了一回，说这个年纪做手术、化疗都扛不住，换成了口服的药，每个月去复查一次。', '在本地医院住了半个月。医生说这个年纪不建议手术，开了一大袋药，让回去好好养着。'];
/** 放了支架以后医生交代的话：七十岁以后、不抽烟的，交代的不是「烟酒都得戒了」 */
const heartTip = () => S.flags.smoke ? '出院的时候医生说：烟得戒了。' : S.age >= 70 ? '出院的时候医生说：药一顿也不能落下，别再累着。' : '出院的时候医生说：烟酒都得戒了。';
/** 住院时谁来陪床：看身边还有谁（原来一律写「家里人轮流请假来陪床」，一辈子没结婚、亲人都走了的也这么写）。
 *  一个人过的晚年，签了意定监护的（late.ts 的 guard），来的是托付的那个人 */
function careBy() {
  // 离婚后跟着另一半的孩子（ex）还常来往、或者你就住在孩子家的，也算（原来和儿子住在一起，住院还是「没有人能来陪床」）
  const f = S.fam, pt = f.married && f.partner && f.partner.alive ? f.partner : null, kids = kidsAlive().filter(k => k.age >= 18 && (!k.ex || kidClose(k) >= 35 || atKid()));
  if (pt && kids.length) return `${pt.name}和${kids.length > 1 ? '孩子们' : kids[0].name}轮流${pt.retired || S.age >= 65 ? '' : '请假'}来陪床。`;
  if (pt) return pt.retired || S.age >= 65 ? `${pt.name}天天守在床边，夜里就趴在床沿上睡。` : `${pt.name}请了长假，天天守在床边。`;
  // 孩子自己也退休了的（你九十多岁），不是「请了假」
  if (kids.length) return kids.length > 1 ? `孩子们轮流${kids.every(k => k.age >= 60) ? '' : '请假'}来陪床。` : kids[0].age >= 60 ? `${kids[0].name}天天来陪床，${kids[0].sex === 'M' ? '他' : '她'}自己也是${'六七八九'[Math.min(3, Math.floor(kids[0].age / 10) - 6)]}十多岁的人了。` : `${kids[0].name}请了假来陪床。`;
  if (S.age < 60 && parentsWord()) return `${parentsWord()}赶来，${parentsWord() === '爸妈' ? '轮流' : '天天'}守在床边。`; // 只剩一位的不是「轮流」
  const g = S.late?.guard, w = g?.who;
  if (g?.k === 'kin' && w) return `${w.name}请了假来陪床，签字也是${w.sex === 'M' ? '他' : '她'}签的。`;
  if (g?.k === 'pal' && w && (S.ppl?.pal?.name === w.name ? S.ppl.pal.alive : !!S.late?.mate?.alive && S.late.mate.name === w.name)) return `${w.name}拄着拐杖来签的字，又帮你请了一个护工。`;
  if (g?.k === 'org') return '社区的人来签的字，又帮你请了一个护工。';
  const s = sibsAlive()[0];
  return s ? `${s.rel}来陪了几天，后来请了个护工。` : '没有人能来陪床，请了一个护工。';
}
// 自己干的营生，找着了怎么说
const OWN_DO: Record<string, string> = { shop: '盘下了一个小门面，做起了小买卖', boss: '和人合伙，自己当起了老板', rider: '在平台上注册了，骑上电动车送外卖', driver: '租了一辆车，跑起了网约车', farmer: '回村里种地' };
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
  if (H.home) { hire(H.job); log(`在${placeName()}找到了工作，${didJob()}。`, 'ev'); return; }
  hireInCity(H.job);
  // 第二回找到工作写「又」，再往后换着说（原来同一句「又找到了一份……的工作」一生里写好几遍）；做回老本行的写熟
  const n = (S.job as string) === 'migrant' ? '进厂打工' : JOBS[S.job].n, k = nth('huntOk'), again = H.same || k > 1;
  // 自己干的不是「找到了一份……的工作」（原来写「又找到了一份个体户的工作」）
  const own = OWN_DO[S.job as string];
  if (own) { const j = nth('huntOwn'); log(j === 1 ? `${again ? '又' : ''}${own}。` : j === 2 ? `兜兜转转，还是自己干：${own}。` : `第${'一二三四五六七八九十'[Math.min(9, j - 1)]}回从头再来，还是自己干。`, 'ev'); return; }
  log(k >= 3 ? vary('huntOk3', [`兜兜转转几个月，总算又有了着落：${n}。`, `这回没等太久，找到了新的工作，${n === '进厂打工' ? '还是进厂打工' : '做' + n}。`, `托人介绍了一份工作，${n === '进厂打工' ? '进了一家厂' : '做' + n}。`])
    : n === '进厂打工' ? `${again ? '又' : ''}找到了活干，进了一家厂打工。`
    : k > 1 ? (H.same ? `找了几个月，又做回了${n}。这一行你已经熟得不能再熟。` : `投了一圈简历，这回落脚的是一份${n}的工作。`)
    : again ? `又找到了一份${n}的工作。` : `找到了一份${n}的工作。`, 'ev');
}

/** 毕业那一年 6 月该出现的升学、毕业抉择 */
export function schoolDecision() {
  return { 初中: 'zhongkao', 高中: 'gaokao', 复读: 'gaokao', 职高: 'vocgrad', 大专: 'graduate', 本科: 'graduate', 硕士: 'graduate' }[S.school];
}

/** 每个月开始时：这个月该出现的抉择（按优先级排，schedule.ts 每月最多排两个） */
// 童年的小抉择（每一局按出身抽几道、各自的年龄窗口、回响）在 content/kid.ts

// 没有雇主的工作：不会有别的公司来挖
const SELF_EMP = new Set(['rider', 'driver', 'shop', 'boss', 'farmer']);
// 去大城市闯一闯：老同学在哪座城市（权重）；只去收入比这里高一成以上的（否则「收入↑」不成立）
const BIGCITY_W = { 深圳: 3, 上海: 2.5, 北京: 2, 杭州: 2, 广州: 2.5, 成都: 1.5 };
const bigCities = () => { const inc = placeInc(); return Object.keys(BIGCITY_W).filter(c => BIG[c].inc >= inc * 1.1); };

// 回老家（抉择 homeback）：在世的爸妈里年纪大的过了 68 岁，眼下没有病倒的（病倒了问 parentcare）
const oldParent = () => { const f = S.fam, ps = [f.mom, f.dad].filter(p => p.alive); return ps.length > 0 && ps.some(p => p.age >= 68) && !ps.some(p => p.ill === 1); };
// 丢了工作先去跑外卖、开网约车的：多是男人，五十岁以后跑得少（自动抉择的权重）
const gigW = () => (S.sex === 'F' ? 0.4 : 1) * (S.age >= 50 ? 0.5 : 1);
// 职高毕业直接工作：学什么干什么（抉择 vocgrad 的第一项）。学烹饪的在饭馆后厨熬几年，多半自己出来开个小馆子
const VOC_FIRST: Record<string, { job: string; label: string; sub: string; t: (c: string) => string }> = {
  数控技术: { job: 'skilled', label: '进厂当技术工人', sub: '收入稳定', t: c => `在${c}的一家工厂当了技术工人。` },
  汽车维修: { job: 'skilled', label: '去修车厂当技工', sub: '收入稳定，一身油', t: c => `在${c}的一家修车厂当了技工，从换机油干起。` },
  计算机应用: { job: 'skilled', label: '进厂管设备和电脑', sub: '收入稳定', t: c => `在${c}的一家工厂当了技术员，管车间里的设备和电脑。` },
  电子商务: { job: 'sales', label: '去电商公司做运营', sub: '底薪加提成', t: c => `在${c}的一家电商公司做运营，底薪加提成。` },
  学前教育: { job: 'teacher', label: '去幼儿园当老师', sub: '工资不高，离家近', t: c => `在${c}的一家幼儿园当了老师。` },
  护理: { job: 'nurse', label: '去医院当护士', sub: '三班倒，收入稳定', t: c => `在${c}的一家医院当了护士。` },
  烹饪: { job: 'shop', label: '去饭馆后厨学手艺', sub: '起早贪黑，学成了自己开店', t: c => `在${c}的一家饭馆后厨干了两年，后来自己支起了一个小馆子。` },
  会计: { job: 'clerk', label: '去公司做出纳', sub: '坐办公室，工资不高', t: c => `在${c}的一家公司做了出纳，每天对账、跑银行。` },
  美容美发: { job: 'shop', label: '去理发店当学徒', sub: '从洗头干起，学成了自己开店', t: c => `在${c}的一家理发店从洗头干起，几年后自己盘下了一个小门面。` },
};
// 读大专接着学的专业
const VOC_ZHUAN: Record<string, string> = { 数控技术: '机械工程', 汽车维修: '汽车维修', 计算机应用: '计算机', 电子商务: '电子商务', 学前教育: '学前教育', 护理: '护理', 会计: '会计', 美容美发: '市场营销' };

// 兄弟姐妹来借钱的事由：几岁的人说得通、借多少（当地一年收入的几倍，再不超过你手上的一半；估计）
const SIB_WHY: { k: string; t: string; x: number; ok: (age: number) => boolean }[] = [
  { k: 'house', t: '买房凑首付', x: 1.8, ok: a => a < 48 },
  { k: 'biz', t: '做生意周转', x: 1.2, ok: a => a < 58 },
  { k: 'school', t: '孩子要上学', x: 0.6, ok: a => a >= 30 && a < 58 },
  { k: 'ill', t: '家里有人看病', x: 1, ok: () => true },
  { k: 'wed', t: '孩子结婚，彩礼还差一截', x: 1.5, ok: a => a >= 45 && a < 70 },
  { k: 'roof', t: '老房子漏雨，要翻修', x: 0.5, ok: a => a >= 55 },
];
// 「35岁」每年的概率，按职业分。平均约 1%：在私企干到 48 岁的约一成会遇到（智联招聘：46–50 岁求职者 11.5% 曾因年龄被裁）。
// 互联网最高：2020 年普查城市里信息技术业 40–44 岁的人只有 30–34 岁的 38%，全行业是 70%。各行业的倍数是估计，见 DATA.md「35 岁被裁」
const CUT35: Record<string, number> = { tech: 0.025, clerk: 0.012, sales: 0.01, engineer: 0.008 };

export function monthDecisions() {
  midMonth(); // 人到中年那几个岔路口到期的事（content/mid.ts）：留在国外的孩子在那边结婚，要先于下面的婚房
  const a = S.age, f = S.fam, d = [], J = JOBS[S.job], working = !!J && J.m > 0;
  // ---- 由状态触发：一出现就排 ----
  if (S.flags.ill && !S.flags.ill.treat) d.push('illness');
  // 等春招的：到了春天投一轮（抉择 spring），这之前不问「还没有工作」
  if (S.flags.spring != null && (S.job !== 'seeking' || S.school)) S.flags.spring = undefined;
  if (S.flags.spring != null) { if (nowM() >= S.flags.spring) d.push('spring'); }
  else if (S.job === 'seeking' && !S.school && !S.flags.hunt && !S.flags.disabled) { // 中风致残的不再找工作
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
  if (mjDue()) d.push('switchmj'); // 大一下学期：转专业？（content/major.ts，没录到想学的才问）
  // 房子归了你：七七过后（继承后四个月）回去收拾，定下老房子怎么办（oldhome，只问一次）；以后手头紧了再问的只谈钱（inheritedhome）
  const fresh = !!S.inheritedHomes?.some(home => !home.reviewed), firstHome = fresh && once('oldhome');
  if (S.indep && firstHome && nowM() - (S.flags.inhM ?? -Infinity) >= 4) d.push('oldhome');
  else if (S.indep && !firstHome && S.inheritedHomes?.length && monthsSince('inheritedhome') >= 12 &&
    (fresh || liquidBalance() < 0 || loanArrears() > 0)) d.push('inheritedhome');
  if (S.job === 'retired' && once('retireplan') && a <= 75) d.push('retireplan');
  d.push(...lateMonth()); // 晚年：带孙辈、老伴走后（content/late.ts）
  d.push(...kidsDecisions()); // 当了父母：带在身边？上初中（content/kids.ts）
  const lb = loanBal(), inc = lb || S.indep ? placeInc() : 0;
  const arrears = lb && loanArrears() >= Math.max(1, loanPayY() / 12 * 2);
  // 钱的弹窗（房贷还不上了、手头紧了）12 个月里最多一个，别的顺延：欠着的月供、欠款照样记着，到时候一起问。
  // 原来断供隔三个月就再问一次，一年里两回「房贷还不上了」中间还夹一个「手头紧了」
  const moneyGap = Math.min(monthsSince('arrears'), monthsSince('tight')) >= 12;
  if (arrears && moneyGap) d.push('arrears');
  // 手头紧了（tight.ts）：连续几个月付不起基本开销或者欠款还在涨。房贷断供有自己的抉择（arrears），那时不再问这个；
  // 经济独立的头一年不问（家里拿得出钱的直接接济，见 tight.ts 的 freshAidMonth）
  if (S.indep && !S.school && a >= 18 && !arrears && moneyGap && !freshOut() && tightDue(placeInc())) d.push('tight');
  // ---- 童年的小抉择 ----
  d.push(...kidDecisions());
  // ---- 每年一定概率：按月换算 ----
  // 头胎说了「暂时不要」的，两年里不再问（有界面的人生；无界面的不记 babyAsk）
  const ba = S.flags.babyAsk, babyWait = !!ba && ba.n === 0 && !kidsAlive().length && S.age - ba.a < 2;
  if (f.married && f.partner && f.partner.alive && canBaby() && !babyWait && babyP() > 0 && yearly('baby', babyP())) d.push('baby');
  if (working && S.loc.kind !== 'big' && a >= 19 && a <= 32 && once('bigcity') && !J.stable && bigCities().length && yearly('bigcity', 0.18)) d.push('bigcity');
  // 人到中年，在外地，爸妈老了：回不回老家（一生只问一次；爸妈病了是另一个抉择 parentcare）
  if (working && a >= 38 && a <= 52 && awayFromHome() && !S.flags.parWithMe && !S.flags.disabled && S.job !== 'civil' && oldParent() && once('homeback') && yearly('homeback', 0.2)) d.push('homeback');
  // 每年 1%：在私企干到 48 岁的约一成会遇到（智联招聘：46–50 岁求职者 11.5% 曾因年龄被裁，见 DATA.md）；这一年出过的，裁员名单不再出现（见 layofflist）
  // 单位不一样，三十五岁这一关的险也不一样（org.ts 的 r35）：大厂高得多，国企、银行几乎没有
  if (J && J.priv && a >= 35 && a <= 48 && once('crisis') && yearly('crisis', (CUT35[S.job] ?? 0.01) * orgOf().r35)) d.push('crisis');
  // 跳槽：被别的公司挖，只说得通有雇主的工作（骑手、司机、个体户、小老板、务农不算）；刚进这家单位不满一年的，没人来挖
  // 工地上的活跟着包工头走，没有「被挖去别的公司」一说
  // 外面来的 offer（抉择 jobhop）：在这家干满一年半、隔五年以上，每年不到一成；格子放在工作上的多。三十五岁以后少一些。
  // 一生只停下来问三回（隔五年以上），别的几回按性格自己定
  if (working && J.risk > 0 && !SELF_EMP.has(S.job) && S.job !== 'build' && a >= 24 && a <= 52 && (S.empY || 0) >= 1.5 && gapOK('jobhop', 5) && yearly('jobhop', 0.08 * domK('work') * (a >= 35 ? 0.6 : 1))) d.push('jobhop');
  if (a >= 78 && once('oldcare') && yearly('oldcare', 0.3)) d.push('oldcare');
  if (S.indep && a >= 24 && a <= 65 && !S.flags.sibLoan && sibsAlive().some(s => s.age >= 22) && S.money > inc * 0.6 && gapOK('sibloan', 10) && yearly('sibloan', 0.015)) d.push('sibloan'); // 有兄弟姐妹的人一辈子约被借 0.6 次（估计）
  if (lb && !arrears && !(S.debt > 0) && S.money - inc * 1.5 > Math.max(inc * 0.5, lb * 0.2) && gapOK('prepay', 4) && yearly('prepay', 0.3)) d.push('prepay');
  d.push(...midDecisions()); // 人到中年：孩子去哪儿读大学、换一行、体检报告（content/mid.ts）
  d.push(...ycMonth()); // 「今年」的牌里有季节的两张：暑假打工、去孩子那儿过冬（content/yearcards.ts）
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
const WAIT_LATE = { grad: '上次说等毕业了再说，一晃三年过去了。', job: '上次说等工作稳定了再说，三年过去了，工作还是没个着落。', house: '上次说等买了房再说，三年过去了，房子还是没买上。', think: '上次说还没想好，再处处看。这一处，又是一年多。' };

// ===== 谈婚论嫁：这一回是因为什么 =====
// 每一次停下来问你，都是处境变了的那一刻（见 AGENTS.md「抉择」），每一种处境一张单子，标题、正文、选项各不一样：
// first 第一次谈婚论嫁；house 婚房有了（Ta 家里要的房、你说要等的房）；home 你们自己买了房；met 你说要等的那件事到了（毕业了、工作稳当了）；
// push Ta 等不下去了（Ta 家里开始给 Ta 介绍别人；等的那件事一直没等到的，写在这一回的正文里）。
// 光是时间过去了（「还没想好」又过了一年半、房子三年还没买上）、你家里又催了，处境没变，不单为它问一回：写在正文里。
// 同一个人、同一种处境只问一回；问满三回以后，只有婚房有了、Ta 等不下去了这两件大事才再问。别的年份维持现状（keep）：
// 不替你定，也不催你定，想结婚的随时可以在「行动」里求婚（plans/wed.ts）。Ta 等不下去了，是会走的（写在选项下面）
const WED_BIG = new Set(['house', 'push']);
export function wedOccs(p, T = wedTerms(p)): string[] {
  const m = wedMark(p, T.restless), o = p.wq, used = p.wo || {}, yrs = S.age - p.metAt, r: string[] = [];
  if (S.house && !o?.house && (p.wf === 'house' || p.wh === 2 || !!o && !!p.wh)) r.push('house');
  // Ta 等不下去了：离上一回问你满两年才问（刚问过的，选项下面已经写了 Ta 等了几年、可能会走）
  if (m.push && (!o || o.at == null || nowM() - o.at >= 24)) r.push('push');
  if (!o) { if (S.age >= 24 && p.love >= 45 && (yrs >= 3 || S.age >= 25 && yrs >= 2)) r.push('first'); }
  else {
    if (S.house && !o.house && !r.includes('house')) r.push('home');
    if (m.met && !o.met && p.wf !== 'house') r.push('met');
  }
  return r.filter(k => !used[k] && ((p.wn || 0) < 3 || WED_BIG.has(k)));
}
// 结婚要花的钱（和「行动」里的求婚写的一样）：彩礼谁出、酒席
function wedCost(p, T) {
  const par = S.fam.mom.alive || S.fam.dad.alive;
  const b = T.amt < 1000 ? '' : S.sex === 'M' ? `${par && !(p.par < 0) ? '家里出' : '你自己出'}彩礼${wan(T.amt)}` : `男方给彩礼${wan(p.tpar < 0 ? Math.round(T.amt / 2e3) * 1e3 : T.amt)}`;
  return [b, `酒席约${wan(placeInc() * 0.1)}`].filter(Boolean).join(' · ');
}
// 不用随机数挑一句（弹窗的正文：无界面的人生每年都会搭一张单子，不为它耗随机数）
const altSay = <T,>(xs: T[], p) => xs[(S.age + p.age + (p.metAt || 0)) % xs.length];
/** 谈婚论嫁的单子：occs 是这一回赶上的处境（第一个是主要的），没有的是每年那一张（只有开着自动抉择、无界面的人生会用到） */
function wedSheet(p, T, occs: string[]) {
  const occ = occs[0], yrs = togYrs(p), ta = p.sex === 'M' ? '他' : '她', lw = loveWord(p.love);
  const { amt, wantHouse, relent, waited, restless } = T;
  const who = S.fam.mom.alive ? '妈妈' : S.fam.dad.alive ? '爸爸' : null, M = S.sex === 'M';
  const mk = wedMark(p, restless), long = p.wAt != null && nowM() - p.wAt >= 30;
  const lateT = !p.wf ? '' : p.wf === 'think' && long ? '上次说还没想好，再处处看。这一处，又是好几年。' : WAIT_LATE[p.wf] || '';
  const terms = M ? (amt >= 1000 ? `对方家里提出彩礼${wan(amt)}${wantHouse ? '，还希望你们有一套自己的房子' : ''}。` : wantHouse ? '对方家里不要彩礼，只希望你们有一套自己的房子。' : '对方家里不要彩礼。') : amt >= 1000 ? `男方家里说可以给${wan(amt)}彩礼。` : '男方家里没提彩礼的事。';
  // 想不想结婚：二十出头多半觉得还早，年纪越大越想定下来（READY_K 为校准系数）
  const ready = READY0 + Math.max(0, S.age - (S.sex === 'F' ? 24 : 26) - mShift()) * READY_K + Math.max(0, S.age - 30) * 0.5; // 三十岁以后家里催得更紧
  const yesSub = !wantHouse ? wedCost(p, T) : p.wh === 2 ? `${p.name}的爸妈上次没同意；感情${lw}，${relent ? '这次多半会松口' : '这次多半还是不行'}` : '没有房子，对方家里不会同意';
  const yes = (label: string): Choice => ({ k: 'yes', label, sub: yesSub, w: ready * clamp(p.love / 60, 0.3, 1.6) * (!wantHouse ? 1 : p.wh === 2 ? (relent ? 0.8 : 0.2) : 0.1), tilt: { c: 0.3 } }); // 明知没房会被拒的求婚，自动的人生很少去碰
  const no = (label = '分手', sub = ''): Choice => ({ k: 'no', label, sub, w: p.love < 45 ? 1.5 : 0.3, tilt: { a: -0.4 } });
  const wsub = restless ? `${p.name}家里已经开始给${ta}介绍别人了，再等，${ta}可能会走` : waited >= 1 ? `${p.name}已经等了${waited}年` : '';
  const can = { grad: !!S.school || !p.jk, job: !isWorking(), house: !S.house && (wantHouse || M), think: true };
  const WW = { grad: [1.2, { c: 0.3 }], job: [1, { c: 0.3 }], house: [wantHouse ? 1.2 : 0.6, { c: 0.3, r: -0.2 }], think: [1, { n: 0.5, r: -0.2 }] } as const;
  const wait = (k: string, label: string, sub = wsub): Choice => ({ k: 'wait:' + k, label, sub, w: WW[k][0], tilt: WW[k][1] });
  const waits = (think: string) => [can.grad && wait('grad', '等毕业了再说'), can.job && wait('job', '等工作稳定了再说'), can.house && wait('house', '等买了房再说'), wait('think', think)].filter(Boolean) as Choice[];
  // 接着等那件事：还说得通就接着等它，不然就是「再处处看」
  const same = p.wf && can[p.wf] ? p.wf : 'think';
  const sorry = `说好的事到了又要等，${p.name}会失望（感情↓）`;
  // 到了家里催得最紧的年纪
  const urge = who && S.age >= (S.sex === 'F' ? 28 : 30) ? `${who}催了好几回，问你们什么时候办事。` : '';
  switch (occ) {
    case 'first': return {
      title: '谈婚论嫁',
      body: `你和${p.name}在一起${yrs}年了，感情${lw}。` + altSay([`${p.name}的${p.sex === 'M' ? '哥们' : '闺蜜'}上个月结了婚。喝完喜酒回来的路上，${ta}问你：「我们呢？」`,
        `过年的时候，${p.name}家里第一次问起你们俩的打算。`, `${p.name}没提过这件事，可${ta}手机里存了好几张婚纱照的样片。`], p) + terms,
      fact: '2025年全国结婚登记676.5万对；2020年人口普查的平均初婚年龄：男29.38岁、女27.95岁',
      choices: [yes(M ? '求婚' : '答应结婚'), ...waits(S.age < 27 ? '还年轻，再处处看' : '还没想好，再处处看'), no()],
    };
    case 'house': return {
      title: '婚房',
      body: (p.wf === 'house' ? WAIT_DONE.house : p.wh === 2 ? `房子买下来了。上次${p.name}的爸妈说，没有房子不能结婚。` : `房子买下来了。${p.name}家里要的就是这个。`) + (S.house.city !== S.loc.city ? `房子在${S.house.city}。` : '') + terms,
      choices: [yes(M ? `拿着房本去${p.name}家提亲` : '答应结婚'), wait('think', '先住进去，婚的事不急', sorry), no()],
    };
    case 'home': return {
      title: '有了房子',
      body: `房子买下来了。${S.house.city === S.loc.city ? `搬家那天，${p.name}来帮你挑了窗帘。` : ''}${who ? `${who}在电话里问：「房子都有了，什么时候办事？」` : ''}${terms}`,
      choices: [yes(M ? '趁着搬新家，求婚' : '趁着搬新家，把婚结了'), wait('think', '先住着，不急'), no()],
    };
    case 'met': return {
      title: p.wf === 'grad' ? '毕业了' : '工作稳当了',
      body: `${WAIT_DONE[p.wf]}${p.name}没再提这件事，可你知道${ta}在等你开口。${terms}`,
      choices: [yes(M ? '说到做到，求婚' : '说到做到，结婚'), ...(can.house ? [wait('house', '再等等，先把房子买了', sorry)] : []), wait('think', '还是想再等等', sorry), no()],
    };
    case 'push': return {
      title: '等不起了',
      body: `${p.name}已经等了你${waited}年，今年${p.age}岁了。${ta}家里开始给${ta}介绍别人，${ta}去见了一面，回来跟你说了。那天晚上${ta}问你：「你到底怎么想的？」${mk.late ? lateT : ''}${urge}${terms}`,
      choices: [yes(M ? '不等了，求婚' : '不等了，结婚'), wait(same, `求${ta}再给你一点时间`, `${ta}家里在给${ta}介绍别人：再等，${ta}可能就走了`), no(`放手，让${ta}去`)],
    };
  }
  // 每年那一张（没停下来问的年份，开着自动抉择的照样抽一次）
  const done = !p.wf ? '' : mk.met ? WAIT_DONE[p.wf] || '' : mk.late ? lateT : '';
  return {
    title: '结婚', body: `你和${p.name}在一起${yrs}年了，感情${lw}。${done}${waited >= 1 ? `${p.name}已经等了你${waited}年。` : ''}${p.wh === 2 && wantHouse ? `上次求婚，${p.name}的爸妈说没有房子不能结婚。` : ''}${done ? '' : urge}${terms}`,
    fact: '2025年全国结婚登记676.5万对；2020年人口普查的平均初婚年龄：男29.38岁、女27.95岁',
    choices: [yes(M ? '求婚' : '答应结婚'), ...waits('还没想好，再处处看'), no()],
  };
}
/** 五十岁以后的黄昏恋：不谈彩礼、酒席，也没有毕业、工作这些等头；领不领证，孩子们会有想法。不领证、搭伙过着也是一种过法（Ta 不会因为等而走，见 wedTerms） */
function oldWedSheet(p, T, occs: string[]) {
  const occ = occs[0], yrs = togYrs(p), ta = p.sex === 'M' ? '他' : '她', lw = loveWord(p.love);
  const kid = kidsAlive().filter(k => k.age >= 18 && !k.ex).sort((a, b) => b.age - a.age)[0], mine = !!S.house && !S.house.pt;
  const line = occ === 'first' ? `${p.name}说，${ta}的孩子问起你们俩到底算怎么回事。` : '';
  const kl = kid ? `${kid.name}${mine ? '没说不同意，话里话外在问房子以后怎么算' : '说随你'}。` : '';
  const ready = READY0 + Math.max(0, S.age - (S.sex === 'F' ? 24 : 26) - mShift()) * READY_K + Math.max(0, S.age - 30) * 0.5;
  return {
    title: occ === 'first' ? '搭个伴' : '领证？',
    body: `你和${p.name}在一起${yrs ? yrs + '年' : '不到一年'}了，感情${lw}。${line}${kl}`,
    choices: [
      { k: 'yes', label: '去领证', sub: T.wantHouse ? `没有房子，${p.name}家里不会同意` : `不办酒席，两家的孩子凑一起吃顿饭${mine && kid ? '；房子以后怎么算，孩子心里会有想法' : ''}`, w: ready * clamp(p.love / 60, 0.3, 1.6) * (T.wantHouse ? 0.6 : 1), tilt: { c: 0.3 } },
      { k: 'wait:think', label: '不领证，搭伙过着', sub: '有个照应，房子、存款各归各的', w: 1, tilt: { n: 0.5, r: -0.2 } },
      { k: 'no', label: '还是一个人过', sub: '', w: p.love < 45 ? 1.5 : 0.3, tilt: { a: -0.4 } },
    ] as Choice[],
  };
}

/** 生日那个月：每年判定一次的抉择，schedule.ts 把它们放在这一年随机的一个月 */
export function yearDecisions() {
  const a = S.age, d = [];
  // 谈了一两年，每年谈一次结婚的事（弹出时再查一遍：这期间可能分手、换了人）
  if (marryOK()) d.push('marry');
  // 三十岁起还没结过婚、身边也没人：每五年问一次以后怎么打算，到五十岁（不打算结婚的不再问）
  const last = S.flags.singleAt, never = !S.fam.partner && S.flags.divorced == null && S.flags.widowed == null;
  if (never && !S.fam.dating && !S.cand && S.flags.noWed == null && a >= 30 && a <= 50 && (last == null || a - last >= 5)) d.push('single');
  // 还在上一回出名单的那家公司（在这家干的年数比上一回到现在还长）：隔七年才再裁到你头上（原来同一家公司十年里裁了三回）
  if (isWorking() && gapOK('layofflist', (S.empY || 0) > a - (doneAge('layofflist') ?? a) ? 7 : 4) && listDue()) d.push('layofflist');
  if (a >= 18 && demolDue()) d.push('demolish');
  // 买房：第一次够得着首付的那一年问一次（在这里或者回老家，钱凑得齐、银行也批）。以后买不买是你自己的事，在「行动」里（plans/house.ts）；
  // 对方家里说了没房不能结婚的，求婚被拒以后马上问一次（抉择 marry）
  // 结了婚的、二十八岁以后的，或者说了「等买了房再结婚」、对方家里等着婚房的，才算到了要不要买房的时候
  // 对方家里等着婚房、当时钱又凑不齐的（只剩「继续租房」，没弹出来）：后来够得着了再问一次，每位对象一次。
  // 原来一生只问第一次够得着的那一回，问过以后对方家里再说没房不能结婚，钱够了也不会再弹
  // 同一年里刚问过买房的不再问（第一次够得着首付问过，接着对方家里说了没房不能结婚：同一张单子再弹一遍，读着像复读）
  const dt = S.fam.dating, wedWait = !!dt && (dt.wh === 2 || dt.wf === 'house'), wedAsk = wedWait && S.flags.houseWed !== dt.name && (S.done.dec_house == null || a - S.done.dec_house >= 1);
  if ((S.flags.houseAsk == null || wedAsk) && !S.house && isWorking() && a >= 24 && a <= 50 && (S.fam.married || a >= 28 || wedWait) && canBuy()) d.push('house');
  // 房子买在了老家（多是县城）、人在外面的城市上班：结了婚、第一次在这里够得着的时候问一次，在这里安家还是接着租（以后在「行动」里）
  if (S.flags.homeAsk == null && S.house && S.house.city !== S.loc.city && S.loc.kind !== 'rural' && !S.house.pt && isWorking() && S.fam.married && a >= 26 && a <= 50 && houseUp(90).plan) d.push('homehere');
  d.push(...ycDecisions()); // 「今年」的牌（content/yearcards.ts）
  return d;
}
const canBuy = () => !!houseHere().plan || !!houseHome()?.plan;
// 老屋修过没有（「今年」的牌 ycRoof）：爸妈走后收拾老房子、兄弟姐妹商量怎么分的时候，看得出来
const roofLine = (sib = false) => {
  const R = S.yc?.roof; if (!R) return '';
  if (R.k === 'full') return sib ? '那年老宅大修，换瓦、通自来水、修卫生间，都是你出的钱。' : `那年你回来大修过一回：瓦是新换的，卫生间里的热水器还是你装的。${S.age - R.at >= 8 ? '这些年下了那么多场雨，一处也没漏。' : ''}`;
  if (R.k === 'fix') return sib ? `老宅的屋顶，是你${R.at}岁那年回来翻的。` : `屋顶是你${R.at}岁那年回来翻的，堂屋的墙上，还看得出你刷的那一层白。`;
  return sib ? '' : '屋顶漏雨的那一角，地上还摆着一个接水的盆。';
};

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
// ===== 心动：这个人身上最要紧的那一条取舍 =====
// 原来六局的心动一字不差，选项下面直接写「对方也有意的可能：约八成」，没什么好犹豫的。现在挑出这个人、这个时候最要紧的那一条：
// 你在备考、你刚分手、你还带着孩子、Ta 在外地、家里不同意、Ta 家里看不上你家、条件差得远、年纪差得多，选项照着它写，代价写在下面。
// 备考的分心（学识↓）、刚分手的心里没腾干净（在一起时感情起点低一些）在 apply 里；别的代价本来就在规则里（异地、见家长、彩礼婚房）
const lastLove = () => (S.loves || []).filter(l => l.kind === 'love' && l.end != null).sort((a, b) => b.end - a.end)[0];
const singleMom = () => kidsAlive().find(k => k.age < 18 && !k.ex && (S.flags.divorced != null || S.flags.widowed != null));
const examNow = () => S.school === '高中' || S.school === '复读' ? 'gk' : S.flags.civilRetry && S.job === 'seeking' ? 'civil' : null;
function romRub(p): { k: string; go?: string; sub: string; pass?: string; passSub?: string } {
  const ta = p.sex === 'M' ? '他' : '她', v = famView(p), ll = lastLove(), kid = singleMom(), ex = examNow();
  if (S.age >= 55) return { k: 'old', sub: kidsAlive().some(k => k.age >= 18 && !k.ex) ? '孩子们嘴上不说，心里会有想法' : '多个人说说话' };
  if (ex) return { k: 'exam', go: ex === 'gk' ? '先处着，书照样读' : '先处着，书照样看', sub: `${ex === 'gk' ? '高考' : '备考'}要分心，学识会掉一点` };
  if (ll && S.age - ll.end <= 1) return { k: 'fresh', go: '再开始一段', sub: `你和${ll.name}分开还不到一年` };
  if (kid) return { k: 'kid', sub: `你还带着${kid.name}，${ta}得一起接受` };
  if (p.city !== S.loc.city) return { k: 'away', go: '追，异地也认了', sub: `${ta}在${p.city}，见一面得提前安排；异地的感情容易淡`, pass: '隔得太远，算了' };
  if (v.par < 0 && v.who) return { k: 'fam', go: '不管家里怎么说', sub: `${v.who}不太同意；以后见家长有得磨`, pass: '听家里的，算了' };
  if (theirPar(p) < 0) return { k: 'their', sub: `${ta}家里多半看不上你家的条件；以后见家长有得磨` };
  const up = [bianzhi(p.jk) && !bianzhi(S.job) && '有编制', p.house && !S.house && '有房', p.q - S.q >= 2 && '家里条件比你家好得多'].filter(Boolean);
  if (up.length >= 2 || p.q - S.q >= 2) return { k: 'up', sub: `${ta}${up.join('、')}，家里眼光高` };
  if (S.q - p.q >= 2) return { k: 'down', sub: `${ta}家里条件比你家差一截` };
  const ag = p.age - S.age;
  if (Math.abs(ag) >= 6) return { k: 'age', sub: `${ta}比你${ag > 0 ? '大' : '小'}${Math.abs(ag)}岁，两家都会说` };
  // 没有扎眼的那一条：合不来的，在一起也要磨合；很投缘的，错过了就是错过了（没追的人记在感情线上，以后还会听说 Ta 的消息）
  return p.fit < 0.5 ? { k: '', sub: '聊不太来，在一起也要磨合' } : p.fit >= 0.7 ? { k: '', sub: '', passSub: '这么投缘的人，错过了未必再有' } : { k: '', sub: '' };
}
// Ta 对你有没有意思：不报几成，写一句看得见的（按 mutualP 分三档：Ta 本人加上 Ta 家里）
function loveSign(p) {
  const x = mutualP(p), ta = p.sex === 'M' ? '他' : '她', h = p.how, i = hashOf(p.name + p.how);
  const one = (xs: string[]) => xs[i % xs.length];
  if (x >= 0.75) return h === 'blind' ? `介绍人回话说，${ta}那边对你印象挺好。` : p.retired ? `${ta}每天早上在公园门口等你一起走。` : h === 'work' ? `${ta}午饭常端着盘子坐到你这一桌。`
    : h === 'school' ? `${ta}借了你的笔记，还回来的时候夹了一张便利贴。` : h === 'app' ? `${ta}回消息很快，常常聊到半夜。`
    : one([`${ta}好像也常往你这边看。`, `散的时候，${ta}特意问了你住哪儿。`, `第二天一早，${ta}就发消息问你昨晚到家没有。`]);
  if (x >= 0.55) return h === 'blind' ? `介绍人说，${ta}那边说「可以再处处看」。` : h === 'app' ? `${ta}回消息不快不慢，聊得客客气气。`
    : one([`${ta}对你挺客气，看不出什么。`, `${ta}话不多，你说话的时候倒是听得很认真。`]);
  return h === 'blind' ? '介绍人回话含含糊糊。' : h === 'app' ? `${ta}的消息常常隔半天才回。` : one([`${ta}身边好像不缺人。`, `约过${ta}一回，${ta}说那天有事。`]);
}
// 怎么认识的：每种几个说法，按名字挑（不耗随机数；名字每局不一样，读起来也就不一样）
const hashOf = (s: string) => [...s].reduce((a, c) => a + c.charCodeAt(0), 0);
const MEET_SAY: Record<string, ((n: string, p) => string)[]> = {
  friends: [n => `在朋友聚会上认识了${n}`, n => `朋友攒的饭局上，坐在你旁边的是${n}`, n => `朋友约着去爬山，同行的有一个${n}`],
  work: [n => `公司新来了一个${n}`, n => `和隔壁部门的${n}一起做了一个项目`, n => `加班到深夜，电梯里又碰见了${n}`],
  wedding: [(n, p) => `同学婚礼上，伴${p.sex === 'M' ? '郎' : '娘'}是${n}`, n => `同学婚礼上，你和${n}被安排在了同一桌`],
  hobby: [n => `在${hobby().club}里认识了${n}`, n => `${hobby().club.replace(/^一个/, '')}里新来了一个${n}`], // 这一生的爱好（hobby.ts）
  app: [n => `在社交软件上认识了${n}`, n => `${n}在社交软件上给你发了第一条消息`],
  school: [n => `在学校里认识了${n}`, n => `图书馆里，${n}总坐在你对面那个位置`, n => `社团招新那天，给你递传单的是${n}`],
  reunion: [n => `又和${n}联系上了`, n => `同学聚会上又见到了${n}，散场以后你们多聊了一会儿`],
};
// 晚年想再找个老伴、在老年大学认识的（late.ts 的 lateMeet 已经写了怎么认识的）
const meetLine = p => p.retired ? `散了以后，你和${p.name}又一起走到了公交站` : (MEET_SAY[p.how] || MEET_SAY.friends)[hashOf(p.name) % (MEET_SAY[p.how] || MEET_SAY.friends).length](p.name, p);
const GO_HOW: Record<string, (ta: string) => string> = { work: ta => `下班约${ta}吃饭`, school: ta => `约${ta}一起上自习`, app: ta => `约${ta}出来见一面`, reunion: () => '再试一次' };
// 「现在不想谈」怎么说：看你眼下在忙什么（七十六岁的人不说「先顾好眼前的事」）。[选项, 小字, 对 Ta 说的话]
function laterOf(): [string, string, string] {
  const ex = examNow(), ll = lastLove();
  if (S.age >= 55) return ['这把年纪，不想再折腾了', '一个人清净；这一年不再考虑', '这把年纪了，不想再折腾'];
  if (ex === 'gk') return ['等高考完再说', '毕业以前不再考虑', '等高考完再说'];
  if (S.school) return ['先把书读完', '毕业以前不再考虑', '现在只想先把书读完'];
  if (ex) return ['等考完再说', '这一年不再考虑', '等考完公务员再说'];
  if (ll && S.age - ll.end <= 1) return ['自己先待一阵', '这一年不再考虑', '刚分开，想自己先待一阵'];
  if (singleMom()) return ['孩子还小，先不考虑', '这一年不再考虑', '孩子还小，先不考虑这些'];
  if (S.job === 'seeking') return ['工作还没着落，先不谈', '这一年不再考虑', '工作还没着落，现在没心思谈恋爱'];
  return ['先顾好眼前的事', '这一年不再考虑', '现在没心思谈恋爱'];
}
// 相亲的两个人：选项下面写各自是什么样的取舍（条件、合不合得来）；Ta 有没有意思是选项上的几率（mutualP）
function pairSub(p) {
  const c = [bianzhi(p.jk) && '有编制', p.house && '有房', p.q >= 4 && '家里条件好', p.q <= 2 && '家里条件差些', p.city !== S.loc.city && `在${p.city}`].filter(Boolean);
  return `${c.length ? c.join('、') : '条件一般'} · ${feelWord(p)}`;
}

// 晚年再婚以后住哪：住着养老院、跟着孩子住的，交代一句搬去了哪里（原来八十多岁住在养老院里领了证，住处一句没提，以后照样写「养老院那间屋」）。
// 本地有房的（Ta 的、你的、农村自家的）搬出来两个人住；都没有的，Ta 也搬进养老院，换一间双人房（费用按两个人算，finance.ts 的 careFeeY）。
// home：婚后住进 Ta 房子的那一句（只在没有这两种情况时用）
function lateWedHome(p: Partner, home: string) {
  const F = S.flags, here = !!S.house && S.house.city === S.loc.city, theirs = here && !!S.house.pt, own = here || S.loc.kind === 'rural';
  if (F.oldLive === 'home') {
    if (!own) return `${p.name}也搬进了养老院，你们换了一间双人房。`;
    F.oldLive = undefined;
    return theirs ? `你从养老院搬了出来，住进了${p.name}的房子。` : '你从养老院搬了出来，两个人住回了你自己的家。';
  }
  if (F.oldLive === 'kid' || F.grandHelp) {
    const h = hostKid(); moveOutKid();
    return `你从${h ? `${h.name}家` : '孩子家'}搬了出来，${theirs ? `住进了${p.name}的房子` : own ? `和${p.name}住回了你自己的家` : `和${p.name}在附近租了一套小房子`}。`;
  }
  return home;
}

// 毕业去向（graduate）的结算
function gradApply(k: string, ctx: any) {
  S.edu = Math.max(S.edu, ctx.lv); S.school = null; gradDoc(ctx.lv);
  if (k === 'abroad' && ctx.ab) return goAbroad(ctx.ab);
  if (k.startsWith('kaoyan')) {
    // 考哪所、考什么：志愿表上填的（「kaoyan|学校|专业」）；只定了「考研」的（自动的人生）考本校，专业按 ctx.auto（读着不喜欢的考想学的）
    const [, si, mj] = k.split('|'), i = si ? +si : 0, u: KyU | undefined = ctx.ky?.us[i];
    const to: string | undefined = mj || ctx.auto || ctx.own, cross = to && to !== ctx.own ? to : null;
    const p = ctx.ky?.p[`${i}|${to}`] ?? (cross ? crossP(cross, ctx.kyP ?? kaoyanP()) : ctx.kyP ?? kaoyanP());
    const out = u && !u.own ? u : null, base = KAOYAN[S.flags.tier] || 0.3;
    if (chance(p)) {
      admit('硕士', 3, out ? uniLoc(out) : undefined);
      // 考上了外校的：记下读研的学校，往后找工作按好的那一档算
      if (out) { S.flags.ms = { name: out.name, city: out.city, prov: out.prov, tier: out.tier }; const t = KY_TIER[out.tier]; if (t && (KY_RK[t] ?? 0) > (KY_RK[S.flags.tier] ?? 0)) S.flags.tier = t; }
      const at = out ? `${out.name}的` : '';
      // 跨专业考上了：往后按它找工作；考的是当年想学的，不再是「读着不喜欢」的那一个
      if (cross) {
        const dream = cross === mjDream();
        S.flags.major = cross; S.flags.mjMeh = undefined; if (dream && S.flags.mjSw) S.flags.mjSw.cross = 1;
        return { t: dream ? `跨专业考上了${at}${cross}研究生，当年想学的，终于学上了。` : `跨专业考上了${at}${cross}研究生。`, k: 'good', pic: 'master' };
      }
      return { t: out ? `考上了${out.name}的研究生。` : base >= 0.6 && chance(0.5) ? '拿到了保研名额，免试读研。' : '考上了本校的研究生。', k: 'good', pic: 'master' };
    }
    // 没考上的是岔路口，但不是人生大事（small）：什么都没发生，等春招（应届生身份还在）
    quitJob(); S.flags.spring = nowM() + 1;
    return { t: `${out ? `考${out.name}` : '考研'}${cross ? `，跨考${cross}` : ''}，差了几分，没上线。秋招已经过了，只能等春招。`, k: 'bad', f: '2026年考研报名343万人，2025年硕士招生123.7万人', small: 1 };
  }
  if (k === 'civil') { const r = civilTry(); return r.k === 'bad' ? { ...r, small: 1 } : r; }
  // 拿着 offer 去的：去哪座城市、哪类单位、做什么、年包多少，都是 offer 上写的
  if (k[0] === 'o') {
    const o: Offer = ctx.os[+k.slice(1)], moved = o.L.city !== S.loc.city;
    takeOffer(o);
    return seedSay('gradOffer', [`${moved ? `去了${o.L.city}，` : `留在了${o.L.city}，`}进了${orgName()}，${roleDo()}。第一年的${payW(o).replace(' ', '是')}。`,
      `${moved ? `拖着行李箱到了${o.L.city}。` : ''}入职${orgName()}，${roleDo()}，${payW(o).replace(' ', '')}。`]);
  }
  // 都不去，等春招：秋招的 offer 都推了，先在家待几个月（春招在第二年三月前后，抉择 spring）
  if (k === 'spring') { quitJob(); S.flags.spring = nowM() + ri(6, 9); return { t: ctx.os?.length ? '秋招的offer都推了，打算春招再试一次。' : '秋招没有着落，打算春招再试一次。', small: 1 }; }
  // 毕业即失业：16–24 岁（不含在校生）调查失业率 2026 年 8 月为 18.9%
  // 毕业半年后未落实去向：双一流 8.1%、地方本科 14.4%、高职 11.9%（麦可思 2024/2025 届）。没拿 offer、自己去找的才有这一下，所以高一些
  if (chance(1.5 * ({ top: 0.08, '211': 0.09, ben1: 0.13, ben: 0.145, zhuan: 0.12 }[S.flags.tier] || 0.14))) { if (k === 'big') { const city = wpick({ 深圳: 3, 上海: 3, 北京: 3, 杭州: 2, 广州: 2, 成都: 1.5 }); moveTo(cityLoc(BIG[city].p, city)); } else if (k === 'home') moveTo(homeCity()); quitJob(); return { t: `投了几十份简历，毕业时还没有找到工作。`, k: 'bad', f: '2024届本科毕业生半年后去向落实率：“双一流”高校91.9%，地方本科85.6%（麦可思）' }; }
  if (k === 'big') { const city = wpick({ 深圳: 3, 上海: 3, 北京: 3, 杭州: 2, 广州: 2, 成都: 1.5 }); moveTo(cityLoc(BIG[city].p, city)); hire(gradJob()); return `去了${city}，${didJob()}。`; }
  if (k === 'stay') { hire(gradJob()); return `留在了${S.loc.city}，${didJob()}。`; }
  if (k === 'turn') { hire(ctx.tj); eff({ h: 2 }); return `没去找${S.flags.major}对口的工作，在${S.loc.city}${didJob()}，从头学起。`; }
  const back = awayFromHome();
  moveTo(homeCity()); hire(gradJob()); return `${back ? '回到' : '留在'}${S.loc.city}，${didJob()}。`;
}

// ===== 抉择 =====
export const DEC = {
  // ---------- 童年的小抉择（content/kid.ts） ----------
  ...KID_DEC,
  ...MAJOR_DEC, // 大一那年转专业（content/major.ts）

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
      // 家境好的、分数不够：花钱上民办高中，三年后照样高考（原来只有职高、复读、打工）。学费约当地人均收入的四成（估计：县城一年一万多，城里两三万）；
      // 家里的钱撑得起三年的才有这一项
      const fee = Math.round(placeInc() * 0.4 / 1e3) * 1e3;
      if (!pass && S.q >= 4 && S.famMoney >= fee * 3) choices.splice(1, 0, { k: 'priv', label: '花钱上民办高中', sub: `一年学费约${wan(fee)}，三年后照样考大学`, w: S.q >= 5 ? 6 : 3, tilt: { c: 0.2 } });
      return { title: '中考', body, fact: '2025年普通高中与中职招生之比约为74:26（教育部；若计入技工学校约为67:33）', choices, ctx: { back, fee } };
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
      if (k === 'priv') {
        // 民办高中的学费每年 9 月从家里的账上交（household.ts 的 payTuition）；学校本身按普通高中算
        S.flags.hs = 'normal'; S.flags.hsFee = ctx.fee;
        const name = `${S.loc.kind === 'rural' ? '县里' : S.loc.city}的一所民办高中`;
        admit('高中', 3, undefined, schoolRows(name, '高中'));
        return { t: `${parentsWord() || '家里'}托了人，花钱进了${name}，一年学费${wan(ctx.fee)}。九月开学。`, pic: 'high' };
      }
      if (k === 'voc') { const mj = S.flags.vocMj = pickVocMj(); admit('职高', 3, undefined, schoolRows(vocSchool(), '职高', mj)); return { t: `报了职业高中，学${mj}，九月开学。`, pic: 'voc' }; }
      if (k === 'redo') { S.flags.zkRedo = 1; S.school = '初中'; S.schoolEnd = calYear() + 1; eff({ kn: 5, h: -5 }); return '又回到初三的教室，坐在一群比你小一岁的同学中间。'; }
      S.school = null;
      if (S.age < 16) { S.flags.toWork = 1; return '不读了。还不满16岁，工厂不收，先在家帮着干点活，等满了16岁再出去。'; } // 满 16 岁那个月出去（huntMonth）
      hire(chance(0.6) ? 'factory' : 'migrant', migrantCity()); eff({ h: -3 });
      return `收拾行李去了${S.loc.city}，进了一家工厂。你是车间里年纪最小的。`;
    },
  },

  gaokao: {
    fork: true,
    // 一张志愿表（content/gaokao.ts）：冲、稳、保三行，每一行自己挑学校、挑专业。k 是「冲;稳;保」（不服从调剂的再加「|x」）；
    // 单子上是几种有代表性的填法，岔路口记在那一项上（填的不是其中一项的，没走的路就是那几项）
    base: gkBase,
    label: gkLabel,
    build: () => {
      const hp = S.home.p, P = PBY[hp], L = gkLines(hp);
      const rank = gkRank(), score = gkScore(rank, hp);
      const pool = gkPool(hp, score);
      const n = Math.round(NATION.gaokao * P.b / BIRTH_TOTAL), pos = Math.max(1, Math.round(n * rank));
      const line = score >= L.special ? '过了特控线' : score >= L.benke ? '过了本科线' : score >= L.zhuanke ? '只过了专科线' : '没过专科线';
      // 自动抉择：几种填法合起来的权重（够得着的学校少的，不会因此更多人去复读）
      const redoW = score < L.benke ? 1.5 : 0.4;
      const hi = score >= (L.benke + L.special) / 2, order = majorOrder();
      const sh = gkSheet(score, hp, pool, order, hi, score >= L.zhuanke ? 6 : 0.5), choices: Choice[] = sh.choices;
      // 复读完再考的：和去年比多了还是少了几分
      const last = S.school === '复读' ? S.flags.gkLast : null, d = last ? score - last.score : 0;
      const again = !last ? '' : d > 0 ? `，比去年多了${d}分` : d < 0 ? `，比去年少了${-d}分` : '，和去年一分不差';
      if (S.school !== '复读') choices.push({ k: 'redo', label: '复读一年', w: redoW, tilt: { c: 0.5 } });
      // 复读了一年、又够得上学校的，很少再不读了
      choices.push({ k: 'work', label: '不读了，去工作', w: score < L.zhuanke ? 3 : S.school === '复读' ? 0.15 : 0.5, tilt: { c: -0.3, r: 0.2 } });
      return {
        title: '高考', form: 'zhiyuan',
        body: (gkShock() || '') + `你在${P.n}参加高考，考了${score}分（满分${L.total}）${again}，全省排名约第${pos.toLocaleString('zh-CN')}名（前${(rank * 100).toFixed(rank < 0.01 ? 2 : 1)}%）。今年${P.n}的特控线${L.special}分、本科线${L.benke}分、专科线${L.zhuanke}分。你${line}。`,
        fact: NATION.gaokaoFact || '2026年全国高考报名人数为1290万（教育部）',
        choices, ctx: { rank, score, us: sh.us, slots: sh.slots, d: sh.d, want: sh.want, order, hi, top: sh.top, topRk: sh.topRk },
      };
    },
    apply: (k, ctx) => {
      S.edu = Math.max(S.edu, 3);
      if (!(lastDoc('school')?.marks || []).length) markDoc('school', '已毕业', 'blue'); // 高中的学籍卡：高考那年毕业（复读的不再盖）
      // 复读完再考的：这一年值不值，写在结果前面（多考了几分、够得着的换没换一档；没变、考砸了的照直说）
      const last = S.school === '复读' ? S.flags.gkLast : null, again = last ? gkAgain(last, ctx.score, ctx.top, ctx.topRk, gkLines(S.home.p).benke, k === 'work') : '';
      S.flags.gkLast = { score: ctx.score, top: ctx.top, rk: ctx.topRk };
      if (k === 'redo') { S.school = '复读'; S.schoolEnd = calYear() + 1; eff({ kn: 4, h: -6 }); return '回到高三，又过了一年每天只睡六个小时的日子。'; }
      if (k === 'work') { S.school = null; workInCity(); return `${again}没有再读书，去了${S.loc.city}，${didJob()}。`; }
      // 冲、稳、保一行一行投（education.ts 的 gkResolve）
      const g = gkParse(k), r = gkResolve(gkApps(ctx.us, g.rows), ctx.score, g.adjust), pick = gkPick(r);
      // 想学的、录到的是不是调剂的记下来：大一那年问转专业（content/major.ts）。退档、滑档读了征集志愿的，算调剂
      mjMark(r.want ?? null, !r.ok || !!r.adjusted);
      if (r.ok) { const e = enroll(r.c, r.major, r.adjusted); return { ...e, t: again + gkMiss(ctx.us, g.rows, r) + e.t, pick }; }
      S.flags.slip = { score: ctx.score };
      S.queue.unshift({ at: S.t, type: 'dec', id: 'slip' });
      return { t: again + (r.rejected ? `${r.rejected.name}投了你的档，但想读的专业没录上，你又没有服从调剂，被退档了。` : '冲、稳、保都没有录取，滑档了。'), k: 'bad', pick };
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
      if (k === 'work') { S.school = null; workInCity(); return `去了${S.loc.city}，${didJob()}。`; }
      const P = PBY[S.home.p], city = pick(P.cities);
      return enroll({ name: `${city}的一所高职`, city, prov: S.home.p, tier: 'zhuan', attr: '' }, pickMajor(true, 1), false); // 征集志愿剩下的空位多在冷门专业
    },
  },

  // 考上大学的那个暑假（7–8 月，等开学）：办不办升学宴。花的钱和收的礼都走家里的账（开学时从里面交学费）；
  // 收下的礼，以后亲戚家的孩子考上了要还回去（回响 feastBack），自己的孩子考上时会想起这一回（kidFeast）
  // 只在有意思的时候问（原来考上大学的八成人生都弹）：家里第一个读本科的、考得特别好的、家里欠着钱或者最穷、办不办得起都是事的。
  // 别的顺其自然：农村照规矩摆酒，城里请几桌至亲（时间线上照样写那一顿饭，后来的人情、回响都接得上）
  feast: {
    quiet: d => d.ctx.hot ? false : d.ctx.rur ? 'big' : 'small',
    build: () => {
      const T = S.flags.toSchool, u = S.flags.uni, rur = S.home.kind === 'rural', inc = placeInc(S.home), pw = homeWord();
      if (!T || !pw) return null;
      const good = !!u && ['985', '211', 'ben1'].includes(u.tier), zhuan = T.s === '大专', debt = (S.famDebt || 0) > inc * 0.5;
      const firstGen = !zhuan && S.fam.dad.edu < 5 && S.fam.mom.edu < 5, hot = good || debt || firstGen || S.q <= 1;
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
        ctx: { n, rur, big, small, pw, hot },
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
      return { t: `${seedSay('feastSmall', ['只请了几桌至亲，又请班主任和几个任课老师吃了顿谢师宴。', `在${S.loc.city}的一家小饭馆里订了两桌，请的是至亲和你的几个老师。`, '没大办，一家人请了几个亲戚和老师，在家门口的饭店里吃了一顿。'])}${lb}${seedSay('feastTeacher', ['班主任喝了两杯，拍着你的肩膀说：「到了大学，别忘了回来看看。」', '班主任把你叫到一边，塞给你一支钢笔，说是他当年考上大学时买的。', '数学老师喝多了，说你高二那年的数学差点没救回来，一桌人都笑了。'])}${host === 'dad' ? pick(['回家的路上，爸爸一直哼着歌。', '爸爸给每个老师都敬了酒，一句话说了好几遍：「孩子交给你们，我们放心。」', '那天爸爸穿了一件新衬衫，领子上的标签都没剪。']) : pick(['回家的路上，妈妈一直挽着你的胳膊。', '妈妈给每个老师都塞了一包喜糖，自己一口没吃。'])}`, k: 'good' };
    },
  },

  // 职高毕业：直接工作的那条路看学的是什么（原来学护理、学前教育的也是「进厂当技术工人」）；考高职的多半接着读相近的专业
  vocgrad: {
    fork: true,
    build: () => {
      const mj = S.flags.vocMj, v = VOC_FIRST[mj] || VOC_FIRST.数控技术;
      // 学的是能进单位的（数控、护理、学前、会计……）：学校推荐的一两份工作列出来（content/offers.ts 的 vocOffers），写单位、岗位、城市、月薪；
      // 学烹饪、美容美发的从学徒干起，没有 offer
      const os = vocOffers(v.job), first: Choice[] = os.length ? os.map((o, i) => ({ ...offerChoice(o, 'o' + i), w: 2 / os.length, tilt: { r: -0.2 } }))
        : [{ k: 'skilled', label: v.label, sub: v.sub, w: 2, tilt: { r: -0.2 } }];
      return {
        title: '职高毕业', body: `三年职高读完了。${mj ? `你学的是${mj}。` : ''}${os.length ? '学校推荐了几个工作的去处。' : ''}`, fact: v.job === 'skilled' ? '技术工人是中国制造业长期紧缺的岗位' : undefined,
        choices: [...first, { k: 'zhuan', label: '考高职，读大专', sub: '再读三年', w: 4, tilt: { c: 0.4 } }, { k: 'city', label: '去大城市打工', sub: '', w: 1.5, tilt: { r: 0.3, e: 0.2 } }], ctx: { os },
      };
    },
    apply: (k, c) => {
      S.edu = Math.max(S.edu, 4); S.school = null; markDoc('school', '已毕业', 'blue'); gradDoc(4);
      const vm = S.flags.vocMj;
      if (k[0] === 'o') { const o: Offer = c.os[+k.slice(1)], moved = o.L.city !== S.loc.city; takeOffer(o); return `${moved ? `去了${o.L.city}，` : `在${o.L.city}，`}进了${orgName()}，${roleDo()}，${payW(o)}。`; }
      if (k === 'skilled') { const v = VOC_FIRST[vm] || VOC_FIRST.数控技术, L = S.loc.kind === 'rural' ? migrantCity() : null; hire(v.job, L); return v.t(S.loc.city); }
      // 专业在考上的时候就定下（原来开学以后另起一行「你的专业是……」）；职高学的是什么，大专多半接着学相近的
      if (k === 'zhuan') {
        const L = cityLoc(S.home.p, PBY[S.home.p].cities[0]), near = VOC_ZHUAN[vm];
        const mj = S.flags.major = near && chance(0.7) ? near : pickMajor(true);
        admit('大专', 3, L); return `考上了${L.city}的一所高职，学${mj}，九月开学。`;
      }
      const urban = S.home.kind !== 'rural', far = urban ? wpick(Object.entries({ 深圳: 3, 上海: 3, 北京: 3, 杭州: 2, 广州: 2, 成都: 1.5 }).filter(([c]) => c !== S.loc.city)) : null;
      const L = far ? cityLoc(BIG[far].p, far) : migrantCity();
      hire(pickJob({ L }), L); return `去了${S.loc.city}，${didJob()}。`;
    },
  },

  // 毕业去向：秋招拿到的 offer（content/offers.ts）一份一份列出来，只写单位类型 · 岗位 · 城市和年包；
  // 外加都不去等春招（差一档）、考研、考公、回家乡找。读得好、学校好、大学里刷题实习的多，offer 多、去大厂的多；冷门专业、大专的少。
  // 自动的人生按性格和家境打分挑一项（offers.ts 的 byScore），不抽签
  graduate: {
    fork: true,
    // 考研是两步（第一张「考研」，第二张考哪所、考什么）：k 是「kaoyan|学校|专业」，岔路口记在第一张那一项上
    base: k => k.split('|')[0],
    label: (k, d) => (k.startsWith('kaoyan|') && kyLabel(k, d.ctx)) || d.choices.find(x => x.k === k.split('|')[0])?.label || k,
    build: () => {
      const lv = { 大专: 5, 本科: 6, 硕士: 7 }[S.school], ch: Choice[] = [], sc: Record<string, number> = {}, top = ['top', '211'].includes(S.flags.tier);
      const r = pz('r'), c = pz('c'), n = pz('n');
      const os = gradOffers();
      os.forEach((o, i) => { ch.push(offerChoice(o, 'o' + i)); sc['o' + i] = offerScore(o, 'g' + i); });
      const best = os.length ? Math.max(...os.map((o, i) => sc['o' + i])) : -1;
      // 深造率：中上游 985 约 53%–75%，211 约 50%–64%，地方本科国内读研约 14%（各校就业质量报告、麦可思）
      // 考研分两步（界面上点了「考研」换成一张志愿表，ctx.next）：考哪所学校（kySheet）、考什么——接着读本专业，或者跨专业考：当年想学的那个
      // （content/major.ts 的 mjDream）、再加几个常有人跨考的。跨考的难一些，热门的更难；临床、护理跨不过去。只定了第一步的（自动的人生）：
      // 考本校，读着不喜欢的考想学的，别的接着读本专业
      const own = S.flags.major as string | undefined, dream0 = mjDream(), kyP = kaoyanP();
      const crossOK = (m: string | null | undefined): m is string => !!m && m !== own && m !== '临床医学' && m !== '护理';
      const dream = lv === 6 && crossOK(dream0) ? dream0 : null;
      const meh = !!dream && !!S.flags.mjMeh && S.flags.mjMeh === own;
      const next: Record<string, { title: string; body: string; pair: { a: { label: string; opts: { k: string; label: string; p: number }[] }; b: { label: string; opts: { k: string; label: string }[] }; p: Record<string, number>; d: string } }> = {};
      let ky: ReturnType<typeof kySheet> | null = null;
      if (lv === 6) {
        ky = kySheet(own, [dream, ...KY_CROSS].filter(crossOK).filter((m, i, a) => a.indexOf(m) === i).slice(0, 4), kyP);
        const first = top ? '读研（保研或考研）' : '考研';
        ch.push({ k: 'kaoyan', label: first, sub: '再读三年' + studyNote() });
        if (ky.us.length && ky.ms.length) next.kaoyan = { title: '考研', body: `你学的是${own}。`, pair: { a: { label: '学校', opts: ky.us.map((u, i) => ({ k: String(i), label: u.label, p: u.p })) }, b: { label: '专业', opts: ky.ms }, p: ky.p, d: `0|${(meh ? dream : own) || ky.ms[0].k}` } };
        const autoP = meh ? crossP(dream!, kyP) : kyP;
        sc.kaoyan = ({ top: 2.4, '211': 2.1, ben1: 1.3, ben: 1.0 }[S.flags.tier] ?? 1.0) + 0.5 * c + 1.2 * flog(autoP / 0.35) + (meh ? 0.5 : 0) + (os.length ? 0 : 0.8) + noise('ky');
      }
      // 不想干这一行的：毕业就转行，去做想学的那一行里进得去的
      const tj = turnJob();
      if (tj) { ch.push({ k: 'turn', label: `转行去做${JOBS[tj].n}`, sub: '在这一行从头做起' }); sc.turn = 0.3 + 0.4 * r + noise('turn'); }
      const ab = abroadChoice(lv); if (ab) { ch.push(ab.c); sc[ab.c.k] = 0.9 + (S.q >= 5 ? 0.6 : 0) + 0.3 * r + noise('ab'); } // 家里拿得出钱的：出国读研（content/backing.ts）
      // 学法学、中文、历史、哲学的，考公的多（这几个专业对口的岗位里，机关单位占一大块）
      const civW = ['法学', '汉语言文学', '历史', '哲学'].includes(S.flags.major) ? 0.6 : 0, cp = civilP();
      ch.push({ k: 'civil', label: '考公务员或事业编', sub: '全职备考', p: cp });
      sc.civil = 1.4 + civW - 0.5 * r + 0.3 * n + (S.q >= 4 ? 0.3 : 0) + 0.8 * flog(cp / 0.35) + (os.length ? 0 : 0.6) + noise('civ');
      ch.push({ k: 'spring', label: os.length ? '都不去，春招再找' : '春招再找', sub: '' }); sc.spring = (os.length ? -0.8 : 0.4) + 0.2 * c + noise('spr');
      // 一个 offer 都没有的：自己去大城市闯
      // 一个 offer 都没有的：自己去大城市闯，或者留在读书的那座城市接着找
      if (!os.length) {
        ch.push({ k: 'big', label: '去大城市找工作', sub: '' }); sc.big = 0.9 + 0.5 * r + (top ? 0.3 : 0) + noise('big');
        const U = S.flags.uni;
        if (U && U.prov !== S.home.p && !BIG[U.city]) { ch.push({ k: 'stay', label: `留在${U.city}接着找`, sub: '' }); sc.stay = 0.7 + noise('stay'); }
      }
      // 手里已经有老家那座城市的 offer 的，不再列「回家乡找份工作」（回家那条路就是那份 offer）
      if (!os.some(o => o.L.city === homeCity().city)) {
        ch.push({ k: 'home', label: awayFromHome() ? '回家乡找份工作' : '留在家乡找份工作', sub: '' });
        sc.home = 0.3 * pz('a') - 0.3 * r + (S.q >= 4 ? 0.3 : 0) + (os.length ? Math.min(0, -0.5 * best) : 0.9) + noise('home');
      }
      byScore(ch, sc);
      const head = abroadHead() || `${S.school}毕业了。`;
      const got = os.length ? `秋招投了一圈简历，拿到了${['', '一', '两', '三', '四'][os.length]}个offer。` : '秋招投了一圈简历，没有拿到offer。';
      return { title: '毕业去向', body: `${head}${S.flags.major ? `你学的是${S.flags.major}。` : ''}${got}`, fact: '2026届全国高校毕业生预计为1270万人', choices: ch, ctx: { lv, ab: ab?.a, kyP, own, auto: meh ? dream : own, next, ky, tj, sold: mjGradLine(), os } };
    },
    apply: (k, ctx) => {
      // 读着不喜欢的专业，毕业那天单写一句（content/major.ts 的 mjGradLine），不和去向写在一起（「另一个你」说那一步只说去向）
      if (ctx.sold) log(ctx.sold, 'ev');
      return gradApply(k, ctx);
    },
  },

  // 秋招都没去的、秋招没拿到 offer 的：第二年春天再投一轮，offer 少、差一档。不是岔路口（岔路口是毕业去向那一回）
  spring: {
    build: () => {
      if (S.job !== 'seeking' || S.school) return null;
      const os = gradOffers(true), ch: Choice[] = [], sc: Record<string, number> = {};
      os.forEach((o, i) => { ch.push(offerChoice(o, 'o' + i)); sc['o' + i] = offerScore(o, 's' + i); });
      ch.push({ k: 'any', label: '降低要求，有活先干着', sub: '' }); sc.any = -0.5 + noise('sany');
      ch.push({ k: 'home', label: awayFromHome() ? '回家乡找份工作' : '托亲戚朋友打听', sub: '' }); sc.home = -0.3 + 0.3 * pz('a') + noise('shome');
      byScore(ch, sc);
      return { title: '春招', body: os.length ? `春招又投了一轮简历，拿到了${['', '一', '两', '三', '四'][os.length]}个offer。` : '春招又投了一轮简历，还是没有拿到offer。', choices: ch, ctx: { os } };
    },
    apply: (k, c) => {
      S.flags.spring = undefined;
      if (k[0] === 'o') { const o: Offer = c.os[+k.slice(1)], moved = o.L.city !== S.loc.city; takeOffer(o); return `${moved ? `去了${o.L.city}，` : ''}进了${orgName()}，${roleDo()}，${payW(o).replace(' ', '')}。`; }
      if (k === 'any') { const job = pickJob({ L: S.loc.kind === 'rural' ? homeCity() : S.loc, grad: true, no: ['farmer'] }); S.flags.hunt = { at: nowM() + ri(1, 4), job }; return null; }
      const away = awayFromHome(); moveTo(homeCity()); const job = pickJob({ L: S.loc, grad: true }); S.flags.hunt = { at: nowM() + ri(...HUNT.home), job, home: 1 };
      return away ? `回到了${S.loc.city}，托亲戚朋友打听工作。` : null;
    },
  },

  // 考了三次还没考上的不再问：只剩「不考了」，不弹窗（lifecycle.ts 的 openDec），时间线上写放下了考公的书
  civilretry: {
    build: () => ({ title: '再考一次？', body: `你已经考了${S.flags.civilN || 1}次公务员，这一年都在家里备考。`, choices: [{ k: 'again', label: '再考一年', sub: '全职备考', w: 2, tilt: { r: -0.4, c: 0.3 }, off: (S.flags.civilN || 1) >= 3, p: civilP() }, { k: 'stop', label: '不考了，去找工作', sub: '', w: 3 }] }),
    apply: k => {
      // 再考一年考上了：端上铁饭碗是人生大事（civilretry 本身不是岔路口，原来考上了也不突出）
      if (k === 'again') { S.flags.civilN = (S.flags.civilN || 1) + 1; const r = civilTry(); return r.k === 'good' ? { ...r, x: 1 } : r; }
      S.flags.civilRetry = 0; workInCity({ grad: true });
      return `${(S.flags.civilN || 1) >= 3 ? `考了${S.flags.civilN}次，还是差一点。` : ''}放下了考公的书，${didJob()}。`;
    },
  },

  seek: {
    // 一生最多问两次、隔六年以上（askAgain）；别的时候顺其自然：降低要求，找份普通工作
    quiet: () => askAgain('seek', 2, 6) ? false : 'any',
    // 第二回接着第一回写：几岁了、上回是怎么过来的（原来两回的选项一字不差）
    build: () => {
      if (S.job !== 'seeking' || S.flags.disabled) return null;
      const n = asked('seek'), lk = S.flags.seekK, away = awayFromHome();
      const last = !n || !lk ? '' : lk === 'gig' ? '上回丢了工作，是先去跑外卖、网约车撑过来的。' : lk === 'home' ? (away ? '上回丢了工作，你回了一趟老家。' : '上回丢了工作，是托亲戚朋友找的。') : '上回丢了工作，找了好几个月才找着。';
      return {
        title: '还没有工作', body: n ? `${S.age}岁，你又没有工作了。${last}${cashLeft()}。` : `你现在没有工作。${cashLeft()}。`,
        // 人就在老家的，「回老家」换成在当地托亲戚朋友打听
        choices: [
          { k: 'gig', label: n ? (lk === 'gig' ? '还是先去跑外卖、网约车' : '这回先去跑外卖、网约车') : '先送外卖或跑网约车', sub: '马上有收入', w: 0.7 * gigW(), tilt: { r: 0.5 } },
          { k: 'any', label: n ? '再降一降要求，有活先干着' : '降低要求，找份普通工作', sub: n && S.age >= 40 ? `${S.age}岁了，能挑的不多` : '', w: 3.5 },
          { k: 'home', label: away ? (n && lk === 'home' ? '再回老家看看' : '回老家') : n ? '再托亲戚朋友打听打听' : '托亲戚朋友打听', sub: '', w: 1, tilt: { r: -0.4 } },
        ],
      };
    },
    // 送外卖、跑网约车马上能上岗，回家种地也是；其余要找一阵子（HUNT），找到以前仍是待业、没有工资，到时候由 huntMonth 上岗
    apply: k => {
      S.flags.seekK = k;
      if (k === 'gig') return gig();
      const lj = S.flags.lastJob;
      // 降低要求：按这里的行情找（做回老本行的最多）；人在村里的，找的是城里的工作（huntMonth 上岗时去城里）
      if (k === 'any') {
        const job = pickJob({ L: S.loc.kind === 'rural' ? homeCity() : S.loc, last: lj, no: ['farmer', 'rider', 'driver'] });
        S.flags.hunt = { at: nowM() + ri(...HUNT.any), job, same: job === lj ? 1 : 0 };
        return null;
      }
      const away = awayFromHome();
      moveTo(S.home);
      const job = pickJob({ L: S.home, last: lj });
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
      const L = cityLoc(BIG[ctx.city].p, ctx.city);
      const keep = ['clerk', 'tech', 'engineer', 'sales', 'rider', 'driver', 'nurse', 'teacher', 'skilled'].includes(S.job) ? S.job : pickJob({ L, last: S.job });
      hire(keep, L); eff({ so: -3 });
      return `拖着行李箱到了${ctx.city}，${didJob()}。`;
    },
  },

  // 回老家？人到中年，在外地，爸妈七十上下了。回去：工资少一截，离爸妈近（亲疏、爸妈病了谁照顾、最后那段日子在不在身边都跟着变）；
  // 把爸妈接来：老人离了老家谁也不认识；留下：一年回去一两趟。去大城市闯（bigcity）是二三十岁那一问，这是它的回声
  homeback: {
    fork: true,
    build: () => {
      if (!isWorking() || !awayFromHome() || S.flags.parWithMe || !oldParent()) return null;
      const f = S.fam, pw = parentsWord(), ps = [f.mom, f.dad].filter(p => p.alive), op = ps.slice().sort((x, y) => y.age - x.age)[0];
      const two = ps.length === 2, ta = two ? '他们' : f.mom.alive ? '她' : '他', ow = op === f.mom ? '妈妈' : '爸爸', rur = S.home.kind === 'rural';
      const r = placeInc(S.home) / placeInc(), ratio = r >= 0.95 ? '和这里差不多' : `大约只有这里的${Math.max(1, Math.round(r * 10))}成`;
      const pt = S.fam.married && f.partner?.alive ? f.partner : null, kids = kidsAlive().filter(k => withMe(k) && k.age >= 6 && k.age < 18);
      const far = kidsAlive().find(k => k.away === 'home' && k.age < 18); // 孩子在老家跟着爸妈（content/kids.ts）
      const ownHere = !!S.house && S.house.city === S.loc.city;
      const sign = pick([`走路比去年慢了`, `耳朵有点背了，电话里说话要喊`, `药盒里的药又多了几样`, `${rur ? '地里的活' : '楼上楼下'}，已经有点吃力了`]);
      const tie0 = [pt && pt.jk && !pt.retired ? `${pt.name}的工作在这边` : '', kids.length ? `孩子在这边上学` : '', ownHere ? '房子也在这边' : ''].filter(Boolean).join('，');
      const tie = tie0 + (far ? `${tie0 ? '。' : ''}${far.name}在老家，一直是${ta}带着` : '');
      return {
        title: '回老家？',
        body: `${ow}今年${op.age}岁了。过年回去，你发现${ow}${sign}。你在外面这些年，${ta}一直说「${two ? '我们' : '我'}好着呢，你忙你的」。${tie ? tie + '。' : ''}`,
        choices: [
          { k: 'home', label: `回${rur ? '老家' : S.home.city}去`, sub: `那边的工资${ratio}；离${pw}近了${far ? `，天天见得着${far.name}` : ''}${kids.length ? '，孩子跟着转学' : ''}${ownHere ? '，这边的房子先空着' : ''}`, w: far ? 2 : 1, tilt: { a: 0.4, r: -0.2 } },
          { k: 'bring', label: `把${pw}接来`, sub: `${ta}离了老家，在这边谁也不认识${!ownHere ? '；租的房子要换大一点的' : ''}`, w: 1, tilt: { a: 0.3, e: 0.2 } },
          { k: 'stay', label: '留在这里', sub: '一年回去一两趟', w: 3, tilt: { c: 0.2, a: -0.2 } },
        ],
        ctx: { pw, ta, rur },
      };
    },
    apply: (k, c) => {
      S.flags.homeBack = { k, at: S.age };
      if (k === 'stay') return { t: `你没走。那年过年回去，临走的时候，${c.pw}送到${c.rur ? '村口' : '楼下'}，站了很久才回去。`, small: 1 };
      if (k === 'bring') {
        S.flags.parWithMe = 1; eff({ h: -2, so: 1, money: -placeInc() * 0.1 });
        return { t: `把${c.pw}接到了${S.loc.city}。头几个月，${c.ta}${pick(['天天在小区里转，跟谁都说不上话', '嫌这边的菜没味道，买菜总是要跟人讲价', '早上五点就醒了，在客厅里坐着等天亮'])}。`, small: 1 };
      }
      // 回老家：能接着干的工作接着干，不然回去从头找；农村的回到村里，种地或者在镇上开个小店
      const was = S.loc.city, job = homeJob(S.home);
      hire(job, S.home); eff({ h: 3, so: 2 });
      return `辞了${was}的工作，回到了${placeName()}，${job === 'farmer' ? '帮家里种地' : `做了${JOBS[S.job].n}`}。${c.pw}嘴上说「回来干什么」，第二天一早就去菜市场买了一大兜菜。`;
    },
  },

  crisis: {
    fork: true,
    build: () => {
      if (!(JOBS[S.job] && JOBS[S.job].priv)) return null;
      const ch: Choice[] = [{ k: 'same', label: '找类似的工作，接受降薪', sub: '', w: 3, tilt: { c: 0.3 }, p: CRISIS_SAME }, { k: 'gig', label: '先去送外卖或开网约车', sub: '', w: 1.5 * gigW(), tilt: { r: 0.3 } }, { k: 'boss', label: '拿补偿金自己创业', sub: '风险很大', w: 1, tilt: { r: 0.8 } }];
      if (awayFromHome()) ch.push({ k: 'home', label: '回老家', sub: '', w: 1, tilt: { r: -0.4 } }); // 人就在老家的没有这一项
      const why = [loanBal() ? `房贷还欠${wan(loanBal())}` : '', kidsAlive().some(k => k.age < 18) ? '孩子还在上学' : ''].filter(x => x).join('，');
      return {
        // 标题就是这一年的岁数：四十八岁被裁的，弹窗上写「35岁」读着不对
        title: `${S.age}岁`, body: `公司“降本增效”，你所在的部门被裁撤了。你${S.age}岁了${why ? '，' + why : ''}。`,
        fact: '不少企业招聘时会写明“35岁以下”，这被称为“35岁门槛”；国考的年龄上限已在2025年度放宽到38岁',
        choices: ch,
      };
    },
    apply: k => {
      const comp = severance(); // 部门被裁撤：N+1 经济补偿
      eff({ h: -6, money: comp });
      logLater(`公司按工龄给了${wan(comp)}的经济补偿。`);
      if (k === 'same') { if (chance(CRISIS_SAME)) { hire(S.job); raise(0.8); return '投了上百份简历，几个月后找到了一份类似的工作，工资降了两成。'; } quitJob(); return { t: '投了上百份简历，大多数没有回音。', k: 'bad' }; }
      if (k === 'gig') return gig();
      if (k === 'boss') { eff({ money: -placeInc() * 1.5 }); hire(wpick({ boss: 1, shop: 2 })); return `拿出积蓄开了一家${pick(['奶茶店', '小饭馆', '便利店', '培训工作室', '网店'])}。`; }
      const H = homeCity(); hire(pickJob({ L: H, last: S.job }), H); const pw = parentsWord();
      return `回到了${S.loc.city}，${didJob()}。工资少了一大截，${pw ? `但离${pw}近了` : '但回到了熟悉的地方'}。`;
    },
  },

  // 外面来的 offer：按履历来一两个（content/offers.ts 的 hopOffers），和留下来比：钱多、累、稳、编制、离家远近。
  // 一生停下来问三回（隔五年以上）；别的几回按性格和处境自己定（byScore，不抽签），时间线上接着写「又」
  jobhop: {
    fork: true,
    quiet: () => !askAgain('jobhop', 3, 5),
    build: () => {
      if (!isWorking() || SELF_EMP.has(S.job)) return null;
      const os = hopOffers(); if (!os.length) return null;
      const cur = curPkg(), ey = Math.floor(S.empY || 0), on = orgName().replace(/^一家/, '现在这家').replace(/^一所/, '现在这所'), ch: Choice[] = [], sc: Record<string, number> = {};
      const r = pz('r'), here = S.loc.city, mate = S.fam.married && S.fam.partner?.alive, kids = kidsAlive().some(k => k.age < 18 && withMe(k));
      const own = !!S.house && S.house.city === here;
      os.forEach((o, i) => {
        ch.push(offerChoice(o, 'o' + i));
        // 钱看实际多了多少（换了城市的按当地的工资水平折一下）；换城市的，成了家、孩子在这边上学、房子在这边的不愿意动
        const gain = flog((o.pkg / wageBase(o.L)) / (Math.max(cur, 1) / wageBase(S.loc)));
        const move = o.L.city !== here ? 0.5 + (mate ? 0.5 : 0) + (kids ? 0.4 : 0) + (own ? 0.4 : 0) - 0.3 * r : 0;
        const home = o.L.p === S.home.p && awayFromHome() ? 0.4 + 0.3 * pz('a') + (S.age >= 35 ? 0.3 : 0) : 0;
        const aff = o.org === 'bigtech' ? 0.4 * r - 0.3 * pz('n') - (S.age >= 32 ? 0.3 : 0) : o.org === 'startup' ? 0.6 * r - 0.5 : o.org === 'foreign' ? 0.2 + 0.2 * pz('e')
          : ['csoe', 'soe', 'bank', 'cbank'].includes(o.org) ? 0.2 - 0.5 * r + 0.3 * pz('n') + (S.age >= 35 ? 0.4 : 0) : 0;
        sc['o' + i] = 2.5 * gain + aff + home - move + noise('h' + i);
      });
      ch.push({ k: 'ask', label: '拿着offer找领导谈', sub: '', p: HOP_ASK }); sc.ask = -0.3 + 0.3 * pz('e') - 0.2 * pz('a') + noise('hask');
      ch.push({ k: 'stay', label: `留在${on}`, sub: payW({ job: S.job, pkg: cur }) }); sc.stay = 0.15 + 0.2 * pz('a') + (ey >= 5 ? 0.2 : 0) + noise('hstay');
      byScore(ch, sc);
      const who = ({ tech: '以前的组长跳去了别处，拉你过去', sales: '同行约你喝茶，想挖你过去带团队', engineer: '猎头找到了你', factory: '老乡给你带话，别的厂在招熟手', migrant: '老乡给你带话，别的厂在招熟手', skilled: '别的厂托人来问，想请你过去带徒弟' } as Record<string, string>)[S.job] || '猎头打来电话';
      const n = os.length > 1 ? '，手上有两个机会' : '';
      return {
        title: '跳槽？', body: `${who}${n}。你在${on}${ey >= 1 ? `干了${ey}年` : '干了一年多'}，${payW({ job: S.job, pkg: cur }).replace(' ', '')}。`,
        choices: ch, ctx: { os, cur },
      };
    },
    // 第二回起常常没有弹窗：时间线上的那一句接着写「又」
    apply: (k, c) => {
      const n = nth('hopAsk');
      if (k === 'stay') return n > 1 ? { t: vary('hopStay', ['又有人来挖你，你没挪窝。', '猎头又打来电话。你听完，说再考虑考虑，就没了下文。']), small: 1 } : { t: '你想了几天，回绝了。', small: 1 };
      if (k === 'ask') {
        // 领导松不松口（选项上的几率）
        if (chance(HOP_ASK)) { raise(1.05); return { t: n > 1 ? '又有人来挖你。你拿着offer去找领导，领导给你涨了一点工资，你留了下来。' : '你拿着offer去找领导谈。领导沉默了一会儿，给你涨了一点工资。', small: 1 }; }
        return { t: n > 1 ? '又有人来挖你。你拿着offer去找领导，领导说「再看看」，就没了下文。你也没走。' : '你拿着offer去找领导谈。领导说「我理解，但今年真没有名额」。你没走。', small: 1 };
      }
      // 钱怎么变的：坐办公室的说年包，体力活、护士说月薪（offers.ts 的 payW）
      const o: Offer = c.os[+k.slice(1)], moved = o.L.city !== S.loc.city, pw = payW(o), mo = pw.startsWith('月薪'), amt = pw.replace(/^年薪 |^月薪/, '');
      const up = `${mo ? '月薪' : '年薪'}${o.pkg >= c.cur * 1.05 ? `涨到了${amt}` : o.pkg >= c.cur * 0.97 ? `差不多，${amt}` : `少了一截，${amt}`}`;
      const same = o.org === S.org; takeOffer(o); if (o.org === 'bigtech' || o.org === 'startup') eff({ hl: -2 });
      const to = `${moved ? `去了${o.L.city}，` : ''}进了${same ? orgName().replace(/^一家/, '另一家') : orgName()}，${roleDo()}`;
      const hn = nth('hop');
      return hn === 1 ? seedSay('hop', [`跳槽了：${to}，${up}。`, `交接完最后一摊事，${to}。${up}。`, `${to}。入职那天领了新工牌，${up}。`])
        : hn === 2 ? `又跳了一次槽，${to}。${up}。` : `这些年换了好几回工作，这回${to.replace(/^去了/, '去的是').replace(/^进了/, '进的是')}。${up}。`;
    },
  },

  // 遇见了一个人：要不要在一起（一两年才遇见一个，见 romance.ts 的 meetMonth）。相亲时一次介绍两个（S.cand2）：一个条件好、一个合得来。
  // 不是个个都停下来问：一见如故的、条件很扎眼的（有编制、有房、家境很好，占两样）、老同学重新联系上的；还聊得来的，在第一次心动、
  // 你自己把时间放在了恋爱上、说了想找个人、单身了好几年的时候也问；一次介绍两个的相亲一生问两次。
  // 别的就是认识了一个人、见过几面、没了下文（drift：不追，维持现状；不替你「主动追求」）
  romance: {
    quiet: () => {
      // 老伴走后说了「再找个老伴」（late.ts 的 widow → lateMeet）认识的那个人：玩家自己要找的，要问
      const p = S.cand; if (!p || p.how === 'reunion' || p.how === 'hobby' && S.age >= 55 && S.late?.alone?.k === 'love') return false;
      // 说了「想找个人」（抉择 single）的两年里，家里介绍来的都问
      const look = S.flags.look != null && nowM() < S.flags.look;
      if (S.cand2) return look || askAgain('blind2', 2, 3) ? false : 'drift';
      const n = S.flags.romAsk || 0, cond = Number(bianzhi(p.jk)) + Number(!!p.house) + Number(p.q >= 5);
      // 玩家自己把格子放在了「恋爱」上（没选的格子每年按处境自动分，不算）；二十四岁以后单身了四年以上
      const mine = (S.slots || []).some((k, i) => k === 'love' && S.slotPin?.[i]);
      const ends = (S.loves || []).filter(l => l.kind === 'love').map(l => l.end ?? l.div ?? l.died ?? S.age);
      const alone = S.age >= 24 && S.age - Math.max(18, ...ends) >= 4;
      // 青春里的第一段感情：还没谈过恋爱的，二十七岁以前遇见的人问三次（原来只问头一个，之后多半擦肩而过，
      // 不少人的大学、刚工作那几年一次心动都没有）；合得来一点的就问
      // 不问、维持现状（擦肩而过）的几种时候：在备考的（高三、复读、在家考公）一律不问；还在读书的、刚说了「只做朋友」「先顾好眼前」的三年里，
      // 只问真有取舍的那种人（一见如故、条件很扎眼）。原来没谈过恋爱的二十七岁以前一律问三次：职高、大学里聊不来的也问，
      // 刚说完「先顾好眼前」第二年又问，前三次都是「只做朋友」。玩家自己把时间放在恋爱上的、说了想找个人的，照样问
      const big = p.fit >= 0.75 || cond >= 2, rest = S.flags.romNo != null && S.age - S.flags.romNo < 3;
      if (examNow() && !mine) return 'drift';
      if ((S.school || rest) && !big && !mine && !look) return 'drift';
      // 第一次心动合得来一点就问；说过「只做朋友」以后，再遇见的得是真聊得来的
      const first = !ends.length && S.age <= 27 && n < 3 && p.fit >= (n ? 0.55 : 0.4);
      if (!first && !big && !((!n || mine || look || alone) && p.fit >= 0.5)) return 'drift';
      S.flags.romAsk = n + 1; return false;
    },
    build: () => {
      const p = S.cand, q = S.cand2;
      if (!p || S.fam.married || S.fam.dating) { S.cand = S.cand2 = null; return null; }
      const L = laterOf();
      const later: Choice = { k: 'later', label: L[0], sub: L[1], w: S.school ? 0.3 : 0.15, tilt: { c: 0.3, e: -0.3 } };
      if (q) {
        // 相亲：两个人并排放在一张表上。选项下面写清楚各自是什么样的取舍：一个条件好、一个合得来
        const A = partnerBrief(p), B = partnerBrief(q);
        const card: [string, string, string?][] = [['', p.name, q.name], ...A.map(([k, v], i): [string, string, string] => [k, v, B[i][1]]), ['见了一面', feelWord(p), feelWord(q)]];
        const fa = famView(p), fb = famView(q), why = v => v.bad || v.good || '人看着挺好'; // 两个人放在一起说，每人只说最要紧的一句
        const say = fa.who ? `${fa.who}说：“${p.name}${why(fa)}；${q.name}${why(fb)}。”` : '';
        const hi = p.q >= q.q ? p : q, tv = theirView(hi);
        return {
          title: '相亲', body: (p.city !== S.loc.city && q.city !== S.loc.city ? `${matchmaker()}在老家托人介绍了两个人，回家时各见了一面。` : `${matchmaker()}托人介绍了两个人，你各见了一面。`) + `${tv || ''}${say}`, card,
          choices: [
            { k: 'go', label: `和${p.name}接着处`, sub: pairSub(p), w: pickW(p), tilt: { e: 0.3 }, p: mutualP(p) },
            { k: 'go2', label: `和${q.name}接着处`, sub: pairSub(q), w: pickW(q), tilt: { e: 0.3 }, p: mutualP(q) },
            { k: 'pass', label: '两个都不合适', sub: '', w: 0.7, tilt: { n: 0.3 } },
            later,
          ], ctx: {},
        };
      }
      // 这个人身上最要紧的那一条取舍（romRub）：选项照着它写。Ta 答不答应是选项上的几率（mutualP）；正文里还有一句看得见的事（loveSign）
      const blind = p.how === 'blind', old = S.age >= 55, R = romRub(p);
      const away = p.city !== S.loc.city, ta = p.sex === 'M' ? '他' : '她';
      const body = (blind ? (away ? `${matchmaker()}在老家托人介绍了${p.name}。回家时见了一面，${feelWord(p)}。` : `${matchmaker()}托人介绍了${p.name}。见了一面，${feelWord(p)}。`)
        : `${meetLine(p)}${away ? `，${ta}在${p.city}` : ''}，${feelWord(p)}。`) + loveSign(p) + (theirView(p) || '') + (famSay(p) || '');
      const goL = R.go || (blind ? '继续接触' : old ? '多走动走动' : GO_HOW[p.how]?.(ta) || '主动追求');
      return {
        title: blind ? '相亲' : old ? '老来伴' : p.how === 'reunion' ? '重逢' : '心动', body, card: partnerRows(p),
        choices: [
          { k: 'go', label: goL, sub: R.sub, w: pickW(p), tilt: blind ? { e: 0.3 } : { e: 0.5, r: 0.3 }, p: mutualP(p) },
          { k: 'pass', label: R.pass || (blind ? '觉得不合适' : old ? '就做个伴，说说话' : '只做朋友'), sub: R.passSub || '', w: 0.7, tilt: { n: 0.3 } },
          // 现在不想谈：一段时间里不再遇见新的人（还在读书的到毕业，否则一年）；改选「恋爱」重心就是又想谈了
          later,
        ], ctx: { rub: R.k },
      };
    },
    apply: (k, c: { rub?: string } = {}) => {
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
      // 没选的人记下来（回响、感情线）：相亲时没选的那个；很投缘却没追的（又联系上的前任不算：Ta 已经在感情线上了）
      if (alt) noteLove(alt, 'missed', p.name);
      else if (k !== 'go' && first.fit >= 0.7 && first.how !== 'reunion') noteLove(first, 'missed');
      if (k === 'pass' || k === 'later') S.flags.romNo = S.age;
      if (k === 'pass') return null;
      if (k === 'later') {
        // 读书的到毕业那年的 7 月，至少一年；不读书的一年
        const grad = S.school && S.schoolEnd ? (S.schoolEnd - calYear()) * 12 + 7 - calMonth() : 0;
        S.flags.noLove = nowM() + Math.max(12, grad);
        return `你对${first.name}说，${laterOf()[2]}。`;
      }
      if (!chance(mutualP(p))) {
        eff({ h: -3 });
        // Ta 本人愿意、是家里拦着的，说清楚
        if (theirPar(p) < 0 && selfP(p) >= 0.6) return { t: `${p.name}挺喜欢你，可${p.sex === 'M' ? '他' : '她'}家里不同意。${theirView(p) || ''}`, k: 'bad' };
        return { t: p.how === 'blind' ? `又见了两次，${p.name}说觉得你们不太合适。` : `你鼓起勇气表白，${p.name}说只想做朋友。`, k: 'bad' };
      }
      // 刚分手不到一年的：心里还没腾干净，感情的起点低一些；备考、高考的那一年要分心（都写在选项下面）
      p.love = clamp(55 + 25 * (p.fit - 0.5) + gauss(0, 8) - (c.rub === 'fresh' ? 8 : 0), 20, 90);
      if (c.rub === 'exam') eff({ kn: -3 });
      S.fam.dating = p; noteLove(p); eff({ h: 6 });
      return { t: togetherLine(p), k: 'good' };
    },
  },

  // 感情淡了（romance.ts 的 loveStep）：苗头出现三个月还没缓过来。不再每个月掷骰子分手
  cold: {
    build: () => {
      const d = S.fam.dating; if (!d || d.love >= LOVE_COLD) return null;
      const ldr = d.city !== S.loc.city, yrs = togYrs(d), ta = d.sex === 'M' ? '他' : '她';
      return {
        title: '感情淡了',
        body: `你和${d.name}在一起${yrs ? yrs + '年' : '快一年'}了。${ldr ? `你在${S.loc.city}，${ta}在${d.city}，见一面要提前好几个星期安排。` : '这几个月话越来越少，一开口就吵。'}`,
        card: partnerRows(d, { love: true }),
        choices: [
          { k: 'talk', label: '好好谈一次', w: 1 + d.fit * 2, tilt: { a: 0.4, e: 0.2 }, p: coldTalkP(d) },
          { k: 'drag', label: '就这么拖着', sub: `${d.name}可能会先开口`, w: 1, tilt: { c: -0.3, n: 0.2 } },
          { k: 'split', label: '分手', sub: '', w: 0.8, tilt: { n: 0.3, a: -0.2 } },
        ],
      };
    },
    apply: k => {
      const d = S.fam.dating, ldr = d.city !== S.loc.city;
      if (k === 'split') { breakUp(d, '', -5, ldr ? 'ldr' : 'cold'); return null; }
      if (k === 'drag') { d.drag = nowM(); return null; }
      // 谈得开的几率见 coldTalkP。谈不拢就算拖着了
      if (chance(coldTalkP(d))) {
        d.love = clamp(d.love + 20, 0, 100); d.coldAt = undefined; eff({ h: 2 });
        return { t: ldr ? `你请了几天假去${d.city}找${d.name}，两个人把话都说开了。` : '你们找了个周末，把憋着的话都说开了。', k: 'good' };
      }
      d.drag = nowM(); d.love = clamp(d.love - 5, 0, 100); eff({ h: -2 });
      return { t: '谈到半夜，谁也说服不了谁。', k: 'bad' };
    },
  },

  // 见家长：有一边家里不同意（romance.ts 的 meetParents）。两家的态度后面落到彩礼、婚房上（marry）。
  // 缓一缓的，一年后再见一次：同一个人最多停下来问两次，再往后家里还是不松口，就接着缓着（维持现状，不替你选坚持还是分手）
  parents: {
    fork: true,
    // 缓了一年再去，两边还是原来的态度：不再问，接着缓着（时间线上写「又缓了一年」）；有一边松了口、只剩另一边的，才再问一回
    quiet: () => {
      const d = S.fam.dating, now = `${d?.par}/${d?.tpar}`;
      if (!d || (d.slowN || 0) >= 2 || (d.slowN || 0) >= 1 && d.parQ === now) return 'slow';
      d.parQ = now; return false;
    },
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
          { k: 'slow', label: '先缓一缓', sub: '过一阵再见', w: 1.2, tilt: { c: 0.3 }, p: slowP(d) },
          { k: 'split', label: '听家里的，分手', sub: '', w: 0.4 + (d.love < 50 ? 0.8 : 0), tilt: { a: 0.3, n: 0.2 } },
        ],
      };
    },
    apply: k => {
      const d = S.fam.dating, v = famView(d);
      if (k === 'split') { breakUp(d, '家里不同意，', -6, 'parents'); return null; }
      // 缓一缓是维持现状：不算岔路口，也不是大事（minor）。第二回接着第一回写，再往后不写
      if (k === 'slow') {
        d.slowed = nowM(); d.metParents = 0; d.love = clamp(d.love - 5, 0, 100);
        const n = d.slowN = (d.slowN || 0) + 1;
        if (n >= 3) return null;
        // 和上一个人也这样缓过的，这一回接着写「又」
        const t = n === 1 ? (nth('parSlow') === 1 ? '你们说好，过一阵再说。' : '又是家里这一关。这一回，你们也说好先缓一缓。') : d.tpar < 0 ? `又缓了一年。${d.name}说：「我爸妈就那样，你别往心里去。」` : `${v.who || '家里'}还是那句话。你们说好，再等等看。`;
        return { t, minor: 1 };
      }
      d.slowed = undefined; eff({ h: -3 });
      return { t: `你说：“我就认定${d.name}了。”` + (d.par < 0 && v.who ? `${v.who}叹了口气，没再说什么。` : ''), small: 1 };
    },
  },

  // 你搬去别的城市，Ta 在原来的城市有工作（romance.ts 的 loveMove）
  ldr: {
    fork: true,
    // 两年里又搬了一次家（毕业去向、找工作接连换城市）：不再问，接着异地
    // 刚搬过去、自己还没找到工作的：不是让 Ta 辞了工作跟过来的时候，先异地着（不算岔路口；找到工作以后再搬家时再问）
    quiet: () => { const d = S.fam.dating; if (!isWorking()) return 'ldr'; if (d.ldrAt != null && nowM() - d.ldrAt < 24) return 'keep'; d.ldrAt = nowM(); return false; },
    build: () => {
      const d = S.fam.dating; if (!d || d.city === S.loc.city || !d.jk) return null;
      const ta = d.sex === 'M' ? '他' : '她', T = wedTerms(d);
      // 要分开两座城市了：这也是谈婚论嫁的一个时候。在一起一年以上、到了婚龄、对方家里不卡着婚房的，可以先把婚结了，一起走
      // （五十岁以后不在这里谈；谈婚论嫁的那一张单子也就记下「谈过了」，见 wedOccs）
      const wed = wedAgeOK(d) && S.age - d.metAt >= 1 && S.age < 50 && !T.wantHouse && d.love >= 50;
      const ch: Choice[] = [
        { k: 'come', label: `让${d.name}跟你过来`, sub: bianzhi(d.jk) ? `${ta}有编制，过来就得辞掉` : `${ta}要辞掉那边的工作`, w: 2, tilt: { e: 0.3 }, p: ldrComeP(d) },
        { k: 'ldr', label: '先异地', sub: '见面少了，感情容易淡', w: 1.5, tilt: { c: 0.2 } },
        { k: 'split', label: '分手', sub: '', w: 0.4 + (d.love < 50 ? 1 : 0), tilt: { a: -0.3 } },
      ];
      if (wed) ch.splice(1, 0, { k: 'wed', label: `先把婚结了，让${d.name}跟你走`, sub: `${wedCost(d, T)}；${ta}${bianzhi(d.jk) ? '要辞掉编制' : '要辞掉那边的工作'}`, w: 1, tilt: { r: 0.2, e: 0.2 }, ...(ldrWedP(d) < 1 ? { p: ldrWedP(d) } : {}) }); // 感情满了、没编制的，一定肯：不画
      return { title: '异地', body: `你去了${S.loc.city}，${d.name}还在${d.city}做${ptJobName(d)}。`, card: partnerRows(d, { love: true }), choices: ch };
    },
    apply: k => {
      const d = S.fam.dating;
      if (k === 'keep') return null;
      if (k === 'wed') {
        // 结了婚肯不肯跟过来（ldrWedP）
        d.wo = { ...(d.wo || {}), first: 1 }; d.wn = (d.wn || 0) + 1;
        if (chance(ldrWedP(d))) { const T = wedTerms(d); d.wh = T.wh; return DEC.marry.apply('yes', T); }
        d.wq = { met: false, house: !!S.house, push: false, at: nowM() };
        return { t: `你跟${d.name}说，先把婚结了，一起走。${d.name}想了很久，说那边的${bianzhi(d.jk) ? '编制' : '工作'}放不下。你们开始异地恋。`, k: 'bad', small: 1 };
      }
      if (k === 'split') { breakUp(d, '', -5, 'ldr'); return null; }
      if (k === 'ldr') { const n = nth('ldr'); return { t: n === 1 ? '你们开始异地恋。' : n === 2 ? `你和${d.name}又分在了两座城市，接着异地。` : `又是两座城市。你和${d.name}在电话里算了算，下一回见面得等到过年。`, minor: 1 }; }
      // 愿不愿意过来（ldrComeP）
      if (chance(ldrComeP(d))) {
        d.city = S.loc.city; partnerJob(d); eff({ h: 3 });
        return { t: `${d.name}辞了工作，跟你来了${S.loc.city}，${becameJob(d)}。`, k: 'good', small: 1 };
      }
      return { t: `${d.name}说放不下那边的${bianzhi(d.jk) ? '编制' : '工作'}。你们开始异地恋。`, k: 'bad', small: 1 };
    },
  },

  // 两边老家不在一个省：结婚后头一个春节回谁家。定下来的就是以后的规矩（S.flags.nyHome，回响用）
  newyear: {
    build: () => {
      const p = S.fam.partner; if (!p || !p.alive) return null;
      const ta = p.sex === 'M' ? '他' : '她', mine = PBY[S.home.p].n, theirs = PBY[p.home].n;
      return {
        title: '回谁家过年', body: `结婚后的第一个春节。你老家在${mine}，${p.name}老家在${theirs}，两边${parentsWord() === '爸妈' ? '的爸妈' : '家里'}都在等。`,
        choices: [
          { k: 'mine', label: '回你家', sub: `${p.name}一年见不到自己爸妈`, w: 1, tilt: { a: -0.3 } },
          { k: 'theirs', label: `回${ta}家`, sub: `你一年见不到${parentsWord() || '家里人'}`, w: 1, tilt: { a: 0.3 } },
          { k: 'turn', label: '一年一家，轮着来', sub: '每年都得提前商量', w: 2, tilt: { c: 0.3 } },
          { k: 'apart', label: '各回各家', sub: '过年两个人不在一起', w: 0.4, tilt: { e: -0.2 } },
        ],
      };
    },
    apply: k => {
      const p = S.fam.partner, ta = p.sex === 'M' ? '他' : '她';
      S.flags.nyHome = k;
      if (k === 'mine') { p.love = clamp((p.love ?? 63) - 6, 0, 100); eff({ h: 2 }); return `回了你家过年。年夜饭桌上，${p.name}一直给${ta}妈妈发消息。`; }
      if (k === 'theirs') { p.love = clamp((p.love ?? 63) + 4, 0, 100); eff({ h: -3 }); return `去了${p.name}家过年。除夕夜你躲到阳台上，给${parentsWord() || '家里'}打了个视频电话。`; }
      if (k === 'apart') { p.love = clamp((p.love ?? 63) - 4, 0, 100); eff({ h: -1 }); return '各回各家过年。零点的时候，你们在电话里互相说了声新年快乐。'; }
      return '说好一年一家，轮着来。头一年，先回了你家。';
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
          { k: 'talk', label: '好好谈一次', w: 1 + p.fit * 2, tilt: { a: 0.4, c: 0.2 }, p: splitTalkP(p) },
          { k: 'stay', label: kids ? '为了孩子，先这么过着' : '就这么过着', sub: `${p.name}可能会先提离婚`, w: kids ? 2 : 1, tilt: { c: 0.3, n: 0.2 } },
          // 自动抉择里离婚的权重：感情还过得去的很低，只有感情坏透了才高；孩子还小的、五十五岁以后的再低一些
          // （原来不看感情至少 0.8，六十六岁、孩子都成了家的也会自动选「离婚」）
          { k: 'divorce', label: '离婚', sub: `存款分走一部分${S.house?.pt ? `，房子归${p.name}` : ''}`, w: ((p.love ?? 63) < 35 ? 1.8 : (p.love ?? 63) < 45 ? 0.6 : 0.15) * (kids ? 0.6 : 1) * (S.age >= 55 ? 0.4 : 1), tilt: { a: -0.3, r: 0.3 } },
        ],
      };
    },
    apply: k => {
      const p = S.fam.partner;
      if (k === 'divorce') return divorce(p);
      if (k === 'stay') { p.stay = nowM(); return null; }
      // 谈得开的几率见 splitTalkP。谈不拢就只能先这么过着
      if (chance(splitTalkP(p))) {
        p.crisis = undefined; p.love = clamp((p.love ?? 63) + 15, 0, 100); eff({ h: 4 });
        return { t: `你们找了个晚上，把这些年憋着的话都说了。${p.name}哭了，你也是。`, k: 'good', small: 1 };
      }
      p.stay = nowM(); p.love = clamp((p.love ?? 63) - 5, 0, 100); eff({ h: -3 });
      return { t: '谈到后来又吵了起来。日子还得过，只是两个人都没再提。', k: 'bad', small: 1 };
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
          // 自动抉择的权重：45 岁从没结过婚的大致对上普查（男约 4%、女约 1%）。三十岁头一回问就说不结的少（原来三成多的人三十岁就自动「不打算结婚了」）
          { k: 'solo', label: '不打算结婚了', sub: '不再相亲，家里慢慢也不催了；哪天想谈了，把时间放在恋爱上', w: (a >= 40 ? 3 : a >= 35 ? 1.5 : 0.5) * (S.sex === 'M' ? 1.5 : 1), tilt: { e: -0.4, r: 0.2 } },
        ],
      };
    },
    apply: k => {
      S.flags.singleAt = S.age;
      // 第二回起接着前一回写（原来三十、三十五岁两回都是同一句「你托朋友、托家里帮忙留意」）
      if (k === 'look') { S.flags.look = nowM() + 24; return { t: nthOf('singleLook', ['你托朋友、托家里帮忙留意。', '你又托了一圈朋友。这回你说，条件可以放宽一点。', '你说再试最后一回，把能托的人都托了一遍。']) || '你又托人帮忙留意。', small: 1 }; }
      if (k === 'easy') return null;
      S.flags.noWed = 1; S.flags.soloAt ??= S.age; eff({ h: 2 });
      // 恋爱那一格换成别的：不然下个月就算「又想谈了」（以后自己再选恋爱，才是又想谈了）
      (S.slots || []).forEach((x, i) => { if (x === 'love') { setSlot(i, autoFocus(S.slots.find((y, j) => j !== i) ?? null)); S.slotPin[i] = false; } });
      const mom = S.fam.mom.alive ? '妈妈' : S.fam.dad.alive ? '爸爸' : null;
      // 是岔路口（结局回顾里列、「另一个你」能换一条路），但说了一句「不结了」本身不是人生大事：后来还可能遇见人
      return { t: mom ? `你跟${mom}说，你不打算结婚了。${mom}没说话，过了好一会儿才说：“那你自己好好的。”` : '你想好了，以后就一个人过。', small: 1 };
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
      return { t: '这么多年，也就这么过来了。', k: 'good', small: 1 };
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
      const ta = p.sex === 'M' ? '他' : '她', bz = bianzhi(p.jk), kids = kidsAlive().some(k => k.age >= 6 && k.age < 18 && withMe(k));
      return {
        // 第二回：接着上一回写（原来两回一字不差）
        title: '一起走？', body: `${doneAge('wedMove') != null ? `这些年，你们已经为工作分开过一回。这回你又要去${S.loc.city}了` : `你要去${S.loc.city}了`}。${p.name}在${p.city}做${ptJobName(p)}${kids ? '，孩子也在那边上学' : ''}。`,
        card: [['结婚', `${S.age - p.marriedAt}年`], ['感情', loveWord(p.love ?? 63)]],
        choices: [
          // 有编制的一半不肯走（画成几率）；没有编制的一定跟过来，不画
          { k: 'come', label: `让${p.name}跟你过来`, sub: bz ? `${ta}有编制，过来就得辞掉` : `${ta}要辞掉那边的工作`, w: bz ? 1 : 3, tilt: { e: 0.3 }, ...(bz ? { p: MOVE_BZ } : {}) },
          { k: 'apart', label: '两地分居', sub: '周末夫妻，感情容易淡；过一两年也许能调到一起', w: bz ? 2 : 1, tilt: { c: 0.2 } },
        ],
      };
    },
    apply: k => {
      const p = S.fam.partner, ta = p.sex === 'M' ? '他' : '她';
      // 有编制的有一半不肯走（选项上的几率）
      if (k === 'come' && !(bianzhi(p.jk) && !chance(MOVE_BZ))) {
        const was = bianzhi(p.jk); p.city = S.loc.city; partnerJob(p); p.love = clamp((p.love ?? 63) - (was ? 4 : 1), 0, 100);
        // 一起走、两地分居都是岔路口，但不算人生大事（small）：大事是搬去哪座城市那一条
        return was ? { t: `${p.name}辞了编制，跟你来了${S.loc.city}。${ta}嘴上没说什么，收拾东西收拾了很久。`, k: 'bad', small: 1 } : { t: `${p.name}辞了工作，跟你来了${S.loc.city}，${becameJob(p)}。`, small: 1 };
      }
      p.apart = nowM();
      return { t: k === 'come' ? `${p.name}说舍不得那边的编制。你们开始两地分居，每个周末总有一个人在路上。` : `你们开始两地分居，每个周末总有一个人在路上。`, k: 'bad', small: 1 };
    },
  },

  marry: {
    fork: true,
    // 不替你定，也不限次数：时机不成熟就一直等，但要说清楚等什么（WAIT_SAID）。「行动」里随时可以求婚（plans/wed.ts），不用等它来问。
    // 每年谈一次（yearDecisions），只在处境变了的那一刻停下来问你（wedOccs：第一次谈婚论嫁、婚房有了、等的事到了、Ta 等不下去了……），
    // 每一回的单子都不一样（wedSheet）。别的年份维持现状（keep）：什么都不变，只是 Ta 等不下去了的时候，Ta 可能会走
    quiet: d => {
      const p = S.fam.dating, c = d?.ctx, occs: string[] = c?.occs || [];
      if (!p || !occs.length) return 'keep';
      // 这一回赶上的处境都记下：同一种处境不再为它问第二回
      p.wo = { ...(p.wo || {}), ...Object.fromEntries(occs.map(k => [k, 1])) };
      p.wn = (p.wn || 0) + 1;
      p.wq = { ...wedMark(p, c.restless), at: nowM() }; return false;
    },
    build: () => {
      // 年初排下以后，可能已经分手、换了人：弹出时再查一遍婚龄和在一起的年数
      if (!marryOK()) return null;
      const p = S.fam.dating;
      // 结婚的条件：男方家里出彩礼；不少女方家里希望有婚房（估计）；见家长时不太满意的，一定要房（romance.ts 的 wedTerms）
      const T = wedTerms(p); p.wh = T.wh;
      const occs = wedOccs(p, T), sh = (S.age >= 50 ? oldWedSheet : wedSheet)(p, T, occs);
      return { ...sh, card: partnerRows(p, { love: true }), ctx: { ...T, occs, occ: occs[0] } };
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
        // 说好的事到了（毕业了、工作稳了、婚房有了）又要等：Ta 失望（写在选项下面）
        const occ = ctx.occ, sorry = occ === 'met' || occ === 'house';
        if (sorry) p.love = clamp(p.love - 6, 0, 100);
        // 说了再等等：维持现状，不算人生大事，也不算岔路口
        if (sorry) return { t: `你跟${p.name}说，再等等。${p.sex === 'M' ? '他' : '她'}没说话，过了一会儿才说「好」。`, minor: 1 };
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
          return { t: `${p.name}的爸妈说，没有房子不能结婚。婚事先放下了。`, k: 'bad', small: 1 };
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
      // 异地恋的结了婚就住到了一起（婚后 Ta 的城市就是你的）：写一句，不然后面「你留了一盏灯」读着像还隔着两座城
      const far = p.city && p.city !== S.loc.city ? `婚后${p.name}搬来了${S.loc.city}，异地的日子到头了。` : '';
      S.fam.married = true; S.fam.partner = p; p.marriedAt = S.age; p.wedM = nowM(); S.fam.dating = null; p.city = S.loc.city;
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
      if (S.age >= 50) { p.wedHow = 'none'; eff({ h: 8, so: 6 }); return { t: `${pre}你和${p.name}去领了证。没办酒席，两家的孩子凑在一起吃了顿饭。${lateWedHome(p, home)}${far}`, k: 'good' }; }
      const w = wedding(p, against || p.tpar < 0);
      eff({ money: -placeInc() * (p.wedHow === 'trip' ? 0.05 : 0.1), h: 8, so: 6 });
      const lw = wedLocal(p); if (lw) logLater(lw); // 民族、地方的婚俗（content/origin.ts）
      const pl = palAtWed(); if (pl) logLater(pl); // 婚礼上的发小，紧接着婚礼写
      return { t: `${pre}${wedLine(p)}${bride}${w}${home}${far}`, k: 'good' };
    },
  },

  baby: {
    fork: true,
    // 每多一个孩子问一次；说了「暂时不要」的，头胎过两年、老二老三过四年再问。中间顺其自然（不要）。
    // 原来头胎也是四年：说了一次不要，四年里每次都替你定成不要，头胎多半在结婚五六年以后
    quiet: () => {
      const n = kidsAlive().length, b = S.flags.babyAsk;
      if (!b || b.n !== n || S.age - b.a >= (n ? 4 : 2)) { S.flags.babyAsk = { n, a: S.age }; return false; }
      return 'no';
    },
    build: () => {
      if (!S.fam.married || !S.fam.partner || !S.fam.partner.alive) return null;
      const n = kidsAlive().length, p = S.fam.partner;
      // 代价写清楚：生下来花多少、以后每年多花多少（孩子在家里算半个人，上了学 0.8 个，见 budget.ts 的 familySize）；不要的，年纪不等人
      const q = S.incQ ?? 1, live = placeLive(), size = mySize(), st = styleOf();
      const perY = (livingCost(q, live, size + 0.5, st) - livingCost(q, live, size, st)) * MONTHS;
      const wifeAge = S.sex === 'F' ? S.age : p.age, who = S.sex === 'F' ? '你' : p.name;
      const yesSub = `生下来约${wan(placeInc() * 0.3)} · 以后每年多花约${wan(perY)}，上了学更多 · 幸福↑`;
      // 上回说了「暂时不要」的，这一回接着写（原来隔两年再问，一字不差）
      const ba = S.flags.babyAsk, again = !!ba && ba.n === n && ba.a < S.age ? S.age - ba.a : 0;
      const noSub = `${n ? '一家人的日子照旧' : '两个人的日子轻松些'}，钱也宽裕${wifeAge >= 35 ? ` · ${who}已经${wifeAge}岁了，过了42岁就要不上了` : ''}`;
      return {
        title: n ? '再要一个孩子？' : '要孩子吗？',
        body: (again ? `${again}年前你们说了「暂时不要」。` : '') + (n ? `你们已经有${n}个孩子了。` : `${S.age - p.marriedAt ? `结婚${S.age - p.marriedAt}年了。` : '结婚还不到一年。'}${S.fam.mom.alive ? (again ? '家里老人又问起来了。' : '家里老人一直在催。') : ''}`),
        fact: '2025年全国出生人口为792万，比2024年少了162万',
        choices: [{ k: 'yes', label: again ? (n ? '这回再要一个' : '这回要了吧') : n ? '再要一个' : '要孩子', sub: yesSub, w: n ? 1.2 : 4 }, { k: 'no', label: again ? '还是再等等' : '暂时不要', sub: noSub, w: 2 }],
      };
    },
    apply: k => {
      if (k === 'no') return null;
      // 怀孕约十个月后出生（family.ts 的 conceive）；出生时的幸福、人际和开销在出生那个月记，这里不再加。
      // 怀上了不算人生大事：孩子出生那天才是（small）
      const r = conceive();
      return r && { ...r, small: 1 };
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
      // 结了婚是两个人一起买：存款、公积金都是家里的，两边的爸妈各出一份
      const help = houseHelp(), pt = mate(), inlaw = inlawHelp(), d = S.fam.dating;
      // 第一次够得着首付：记下来，一生只问这一次（只剩「继续租房」的那一次不算）；为了婚房问的，记下是哪一位对象
      if (ch.some(c => c.k !== 'rent' && !c.off)) { S.flags.houseAsk ??= S.age; if (d && (d.wh === 2 || d.wf === 'house')) S.flags.houseWed = d.name; }
      // 爸妈那一份（content/backing.ts）：拆迁款也说出来，拿不出的也写一句
      const who = pt ? '你们' : '你', helps = [houseHelpWord(help, !!pt), pt && inlaw ? `${pt.name}的爸妈说能拿出${wan(inlaw)}` : ''].filter(Boolean);
      const lead = (why === 'wed' || d?.wh === 2) && d ? `${d.name}的爸妈说，没有房子不能结婚。` : d?.wf === 'house' ? `你跟${d.name}说过，等买了房再结婚。` : pt ? `你和${pt.name}商量着买房。` : '';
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

  // 在打工的城市安家：卖了老家的房子在这里买（housing.ts 的 houseUp / upsize），还是接着租、老了回老家
  homehere: {
    fork: true,
    build: () => {
      const H = S.house, O = houseUp(90); if (!H || !O.plan) return null;
      S.flags.homeAsk = S.age;
      const pt = mate(), we = pt ? '你们' : '你', p = O.plan, ratio = p.pay / Math.max(1, hhIncome()), at = houseAt(H.city);
      const rent = rentY(placeHp(), true) / 12;
      return {
        title: `在${S.loc.city}安家？`,
        body: `${we}在${S.loc.city}租房住了好些年，${at}的房子一直空着，过年才回去住几天。${S.loc.city}一套90平米的房子大约${wan(O.price)}；${at}的房子卖了能到手约${wan(O.sold)}${loanBal() ? `，还完房贷剩${wan(O.net)}` : ''}。`,
        choices: [
          { k: 'buy', label: `卖了${at}的房子，在${S.loc.city}买`, sub: `首付${wan(p.down)}，月供约${wan(p.pay / 12)}，${p.parts[0].years}年还清`, w: 3 * clamp(2.2 - ratio * 5, 0.05, 1.5), tilt: { e: 0.2 } },
          { k: 'keep', label: '接着租，老家的房子留着', sub: `房租每月约${wan(rent)}，老了回去住`, w: 2, tilt: { a: 0.2 } },
        ],
      };
    },
    apply: k => {
      if (k === 'keep') return null;
      const O = houseUp(90); if (!O.plan) return null;
      const t = upsize(O); eff({ h: 5 });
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
      return S.loans.length ? `提前还了${wan(c.part)}，月供降到了${wan(loanPayY() / 12)}。` + seedSay('prepay', ['', '银行的柜员说，你这样的现在不多了。', '还完从银行出来，你算了算，少付的利息够全家出去玩一趟。']) : { t: `提前还了${wan(c.part)}，房贷还清了。`, k: 'good' };
    },
  },

  arrears: {
    build: () => {
      if (!S.house || !loanBal()) return null;
      return {
        title: '房贷还不上了', body: `手上现金${wan(S.money)}，房贷已逾期${wan(loanArrears())}，另外还有欠款${wan(S.debt || 0)}。房贷每月${wan(loanPayY() / 12)}，还剩${wan(loanBal())}没还。房子现在大约值${wan(S.house.v)}。`,
        fact: '2025年全国约11.3万套住宅法拍成交，成交价约为评估价的74%',
        // 第一次断供多半先借钱周转、找子女帮忙，卖房是借过以后又还不上的事（自动抉择的权重，估计）
        choices: [{ k: 'sell', label: '把房子卖了', sub: '按市价打折卖，先还清贷款', w: S.flags.heldOn ? 3 : 0.8, tilt: { r: -0.4 } },
          // 成年的子女帮着补上（和「手头紧了」里跟子女开口一样：先垫上，以后从每月给你的钱里扣回）
          ...(grownKids() && kidSupportY(placeCons()) > 0 && !S.kidAdv ? [{ k: 'kids', label: '跟子女开口', sub: `他们先垫上，以后从每月给你的钱里扣回`, w: 3, tilt: { a: 0.3 } }] : []),
          { k: 'hold', label: '找亲戚借钱周转', sub: (S.flags.heldOn || 0) >= 2 ? '已经借过两次，亲戚那边也借不动了' : '幸福↓', off: (S.flags.heldOn || 0) >= 2 || (S.debt || 0) >= placeInc() * 0.5, w: S.flags.heldOn ? 1 : 3, tilt: { e: 0.3 } }, { k: 'stop', label: '断供', sub: '房子被法拍，征信留下污点', w: 0.5, tilt: { r: 0.6, c: -0.3 } }],
      };
    },
    apply: k => {
      if (k === 'kids') { const x = askKids(placeCons(), loanArrears() + loanPayY() / 2); eff({ h: -3 }); return { t: `跟子女开了口。他们凑了${wan(x)}，帮你把欠着的月供补上了。电话那头停了一下，说：「以后有事早点说。」`, k: 'bad' }; }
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
      if (parentsCan()) ch.push({ k: 'parents', label: `找${parWord()}要钱`, sub: `${parWord()}最多能拿出约${wan(Math.min((S.debt || 0) + placeCons() / 4, S.famMoney * PAR_SHARE))}`, w: S.age < 30 ? 3 : 1.5, tilt: { a: 0.2, r: -0.2 } });
      const host = S.age >= 60 && kids && !S.flags.oldLive && !S.flags.grandHelp ? pickHost() : null; // 住进谁家（abode.ts）：在国外的、很少联系的不算
      if (host) ch.push({ k: 'kids', label: `搬去和${host.name}一起住`, sub: `不用再付房租，吃住在一起${kidCity(host) !== S.loc.city ? ` · 搬去${kidCity(host)}` : ''}`, w: 2.5, tilt: { a: 0.3 } });
      if (retired && kids && !(S.kidAdv > 0) && S.debt > 0) ch.push({ k: 'ask', label: '跟子女开口', sub: `子女先拿出约${wan(Math.min(S.debt, kidSupportY(placeCons()) * KID_ADV_Y))}帮你还债，以后每月给你的钱先扣回这笔`, w: S.flags.ill || S.flags.disabled ? 4 : 2, tilt: { a: 0.2, n: -0.2 } });
      // 回老家只给在这里没有房子的人：在这里有房的本来就不付房租，回老家反倒要租房（原来约 0.24% 的「手头紧了」里，当地有房的被安排回了老家）
      if (idle && !S.flags.oldLive && !S.flags.grandHelp && !here && (elsewhere || awayFromHome())) ch.push({ k: 'move', label: elsewhere ? `搬回${H.city}自己的房子住` : `回老家${S.home.city}`, sub: elsewhere ? '不用再付这边的房租' : S.home.kind === 'rural' ? '老家不用租房，开销也小' : '那边房租、开销都便宜些', w: elsewhere ? 2.5 : 1.2, tilt: { r: -0.2 } });
      if (retired && !S.flags.rehire && S.age < 70 && S.st.hl > 40 && !S.flags.disabled && lj !== 'farmer') ch.push({ k: 'work', label: '再出去找点活干', sub: work, w: 1.5, tilt: { c: 0.3 } });
      if (!S.flags.frugal) ch.push({ k: 'frugal', label: '节衣缩食', sub: '吃穿都省着，还清以前基本生活少花两成', w: 2.5, tilt: { c: 0.3 } });
      if (!S.flags.dibao && dibaoOK(incM, size)) ch.push({ k: 'dibao', label: '去社区申请低保', sub: `按家里人均收入补到每人每月${S.loc.kind === 'rural' ? DIBAO_M.rural : DIBAO_M.city}元`, w: 3 });
      // 先扛着：病着、老了、身边有成年子女可开口的，自动的人生不该自己硬扛（原来七十九岁中风、三个孩子都在，自动「先扛着」）
      const sick = !!S.flags.ill || !!S.flags.disabled || S.st.hl <= 40, lean = ch.some(c => c.k === 'ask' || c.k === 'kids');
      ch.push({ k: 'hold', label: '先扛着', sub: '欠的钱照样计息', w: lean && (sick || S.age >= 70) ? 0.3 : sick ? 1 : 2, tilt: { r: 0.2 } });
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
      if (k === 'parents') { const pw = parWord(), x = askParents(placeCons()); eff({ h: -2 }); return `硬着头皮给${pw}打了电话。${pw}没多问，转过来${wan(x)}，只说“别饿着自己”。`; }
      if (k === 'downsize') { const x = downsize(); eff({ h: -3 }); return `卖掉老房子，在附近换了一套小一点的。差价${wan(x)}，先把欠的钱还上了。`; }
      if (k === 'kids') { const was = S.loc.city, h = moveInKid(); eff({ so: 3, h: -1 }); return `${h ? `搬去${S.loc.city !== was ? S.loc.city : ''}和${h.name}一起住` : '搬去和子女一起住'}。房租省下了，就是凡事要看人脸色，说话也得掂量着。`; }
      if (k === 'ask') { const x = askKids(placeCons()); eff({ h: -3 }); return `跟子女开了口。他们凑了${wan(x)}帮你把账还了，嘴上没说什么。`; }
      if (k === 'move') {
        const H = S.house, elsewhere = !!H && H.city !== S.loc.city;
        moveTo(elsewhere ? cityLoc(H.p, H.city) : S.home); eff({ so: -2 });
        return elsewhere ? `搬回了${S.loc.city}自己的房子，不用再付房租了。` : `回到了老家${S.loc.city}，开销小了不少。`;
      }
      if (k === 'work') { startRehire(); eff({ hl: -1 }); return `又出去干活了：${c.work}。每年能挣${wan(S.flags.rehire.inc)}。`; }
      if (k === 'frugal') { S.flags.frugal = 1; eff({ h: -2 }); return '开始节衣缩食：菜挑便宜的买，衣服缝缝补补，能不出门就不出门。'; }
      if (k === 'dibao') { S.flags.dibao = 1; eff({ h: -2 }); return { t: '去社区申请了低保。填了好几张表，入户核查过了，名字在小区门口公示了一个星期。', f: '低保按家庭人均收入低于当地标准的差额发放，审批要入户调查、公示' }; }
      // 先扛着是最常选的一项，穷着老去的人一年一回（自动的人生里不弹窗）：第二回起接着前一回写，三回以后不再写
      eff({ h: -1 }); return nthOf('tightHold', ['咬着牙先扛着，想着过一阵就好了。', S.age >= 60 && grownKids() ? '又是先扛着。药照吃，饭照做，欠的那点钱，等孩子过年回来再说。' : '又是先扛着。这一回，你没跟谁说。',
        '还是扛着。日子就这么一个月一个月地往下过。']);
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
        ? [...(S.flags.disabled ? [] : [{ k: 'back', label: work ? '辞职回老家照顾' : '回老家照顾', sub: work ? '收入↓ 陪伴↑' : '陪伴↑', w: 1.5, tilt: { a: 0.5 } }]), { k: 'care', label: '花钱请护工', sub: `护工每月约${wan(nurseY() / 12)}，先从${wn}的积蓄里出`, w: 2, noWhy: true }, { k: 'take', label: `把${wn}接到身边`, sub: '', w: 1.5, tilt: { a: 0.4 } }]
        : [{ k: 'self', label: '自己照顾', sub: '健康↓ 陪伴↑', w: 2, tilt: { a: 0.5, c: 0.2 } }, { k: 'care', label: '花钱请护工', sub: `护工每月约${wan(nurseY() / 12)}，先从${wn}的积蓄里出`, w: 2, noWhy: true }];
      return { title: `${wn}病了`, body: `${wn}${p.age}岁了，${pick(['中风后行动不便', '查出了阿尔茨海默病，开始认不出人', '摔了一跤，髋骨骨折，卧床了'])}，需要人照顾。`, choices: ch, ctx: { who } };
    },
    apply: (k, c) => {
      S.fam[c.who].ill = 2;
      const wn = c.who === 'mom' ? '妈妈' : '爸爸', ow = c.who === 'mom' ? '爸爸' : '妈妈';
      // 爸妈先后病倒的，第二回接着第一回写；第一回是怎么照顾的记下来（pc1）：第一回请的护工，第二回自己照顾，就不是「那一套又从头来了一遍」
      const two = nth('parentcare') > 1, was = S.flags.pc1;
      if (!two) S.flags.pc1 = k;
      const again = (self: boolean) => !two ? '' : self === (was !== 'care') ? `照顾${ow}时的那一套，又从头来了一遍。` : self ? `上一回给${ow}请的是护工，这一回你自己来。` : `照顾${ow}那几年你自己熬过来的，这一回请了护工。`;
      if (k === 'back' || k === 'take') S.flags.parWithMe = 1;
      if (k === 'back') {
        // 在职、待业的回去找份工作；已经退休的只是搬回去
        const was = S.loc.city, work = isWorking();
        if (S.job === 'retired') moveTo(S.home);
        else hire(homeJob(S.home), S.home);
        eff({ so: 4, h: -3 });
        return `${work ? `辞了在${was}的工作，` : `离开${was}，`}回到${placeName()}照顾${wn}。`;
      }
      // 请护工、接来同住、自己照顾：岔路口，但不算人生大事（small）；辞职回老家是（换了工作和城市）
      // 护工按月付，从父母的账上出（household.ts 的 nurseY），花完了由子女分摊；原来只扣你一次
      if (k === 'care') { S.fam[c.who].nurse = 1; eff({ h: -2 }); const m = wan(nurseY() / 12); return { t: two && was === 'care' ? `给${wn}也请了护工，每月又是${m}。家里的开销，又多了一大块。` : two ? `给${wn}请了护工，每月${m}。${again(false)}` : seedSay('nurse', [`给${wn}请了护工，每月${m}，每个月的开销多了一大块。`, `给${wn}请了护工，每月${m}。护工是${S.home.kind === 'rural' ? '邻村' : '外地'}来的，五十多岁，说话嗓门大，你走的时候特意多嘱咐了几句。`,
        `给${wn}请了护工，每月${m}。你在家里装了一个摄像头，上班的时候时不时打开手机看一眼。`]), small: 1 }; }
      if (k === 'take') { eff({ h: -3, so: 3, money: -placeInc() * 0.3 }); return { t: two ? `把${wn}也接了过来。家里的药盒摆了一排，早晚各分一回。` : `把${wn}接来同住。房子小了，日子挤了，但心里踏实些。`, small: 1 }; }
      eff({ hl: -3, h: -3, so: 3 });
      if (S.flags.parWithMe) return { t: `${isWorking() ? '每天下班回到家' : '每天在家'}，给${wn}喂饭、擦身、陪着说话。${again(true)}`, small: 1 };
      return { t: `${isWorking() ? '每天下班先去' : '每天一早就去'}${bothParents() && !S.flags.parDiv ? '爸妈' : wn}家，喂饭、擦身、陪着说话。${again(true)}`, small: 1 };
    },
  },

  illness: {
    fork: true, // 陪床的人见下面的 careBy
    // 去大医院、在本地治的几率是挺过这五年（health.ts 的 illSurviveP）；保守治疗不是在「治」，不画几率。
    // 中风留下残疾（下面 apply 里那一下）是治好了也可能有的后果，不算成没成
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
      // 家里兜不兜得住（content/backing.ts）：爸妈出得起的，去大医院的钱由家里出；手上不够的写清楚要借多少
      const B = illBack(oop(k, 'big'));
      // 自动抉择（勾了自动、超时、无界面的人生）按处境：钱够、家里出得起的多去大医院，孩子还小的更是砸锅卖铁也要治；
      // 「不折腾了」只在八十岁上下、或者七十五岁以后连本地医院的钱都凑不齐的时候才多（原来三十六岁、孩子十岁、爸妈说钱家里出，也有一成选了它）
      const can = S.money > oop(k, 'big') || B.fam, kid = kidsAlive().some(x => x.age < 18 && !x.ex), poor = liquidBalance() < oop(k, 'local');
      const noneW = S.age >= 82 ? 2.5 : S.age > 75 ? (poor ? 2 : 0.8) : S.age >= 65 ? (poor ? 0.5 : 0.15) : 0.03;
      // 第二回大病：接着第一回写
      const again = S.flags.survivor ? '这不是你头一回躺在病床上了：上一回，你挺了过来。' : '';
      return {
        title: '治疗', body: `${CAUSE[k]}。${again}医生说要尽快决定治疗方案。你参加的是${ins}。`, fact: facts[k], ctx: { fam: B.fam },
        choices: [
          { k: 'big', label: S.loc.kind === 'big' ? '去最好的三甲医院' : '去大城市的三甲医院', sub: sub('big') + (S.loc.kind === 'big' || S.loc.kind === 'capital' ? '' : '（异地就医，报销少一些）') + B.note, w: (can ? 3 : 1) * (kid ? 1.6 : 1) * (S.age >= 80 ? 0.5 : 1), p: illSurviveP(k, 'big') },
          { k: 'local', label: '在本地医院治', sub: sub('local'), w: can && kid ? 2 : 3, p: illSurviveP(k, 'local') },
          { k: 'none', label: '保守治疗，不折腾了', sub: `自付约${wan(oop(k, 'none'))}`, w: noneW * (kid ? 0.3 : 1) },
        ],
      };
    },
    apply: (k, c) => {
      const il = S.flags.ill; il.treat = k;
      const fam = k === 'big' && !!c?.fam && !!parentsWord(), paid = fam ? famPays(oop(il.k, k)) : '', d0 = S.debt || 0;
      eff({ money: fam ? 0 : -oop(il.k, k), h: k === 'none' ? -2 : -4 });
      if (il.k === 'stroke' && chance(ILL.stroke.disable * (k === 'big' ? 0.7 : 1))) {
        S.flags.disabled = 1; eff({ hl: -15, h: -6 }); log('命保住了，但半边身子不太灵活，生活需要人照顾。', 'bad');
        // 干不了活了：到了能退休的年纪就退（见 sickRetireAge），否则辞职在家养病，到了那个年纪再退（huntMonth）。之后不再找工作（见 monthDecisions）
        if (isWorking()) {
          if (S.age >= sickRetireAge(S.job)) { log(RESID_PENSION_JOBS.has(S.job) ? '原来的活干不了了，不再干了。' : '干不了原来的工作了，单位给办了病退。', 'ev'); retire(); }
          else { quitJob('病退'); log('原来的活干不了了，辞了工作，在家养病。', 'ev'); }
        }
        S.flags.hunt = null;
      }
      // 原来只看「有没有欠款」：欠款是早就有的（或者只差了几百块），也写「为了治病，家里欠下了一笔债」。现在看这一回新欠了多少，写出数来
      const nd = (S.debt || 0) - d0;
      if (nd >= 1e3 && !S.flags.illDebt) {
        S.flags.illDebt = 1;
        const rur = S.loc.kind === 'rural' || S.home.kind === 'rural';
        log(nd >= 2e4 ? `为了治病，家里欠下了${wan(nd)}的债。` : `治病的钱差了一截，先借了${wan(nd)}。`, 'bad', rur && nd >= 2e4 ? '大病医疗费用曾是农村家庭致贫的主要原因：2016年建档立卡贫困户中约42%因病致贫' : null);
      }
      // 治的是什么病、在哪里治，写成具体的一段（原来本地治疗只有一句「在本地医院开始治疗」）
      // 八十五岁以后查出癌症：医生不建议手术、化疗（原来九十岁的人也「做了手术，接着化疗」）
      const T = il.k === 'cancer' && S.age >= 85 ? OLD_CANCER : TREAT[il.k] || TREAT.cancer;
      const tip = il.k === 'heart' ? heartTip() : '';
      if (k === 'big') return `${paid}在大医院排了一个月队，住进了病房。${T[0]}${tip}${careBy()}`;
      if (k === 'local') return T[1] + tip + careBy();
      return S.flags.oldLive === 'home' ? '决定不做大的治疗，回养老院好好过剩下的日子。' : '决定不做大的治疗，回家好好过剩下的日子。';
    },
  },

  oldcare: {
    fork: true,
    build: () => {
      const has = kidsAlive().length > 0;
      // 付不付得起：养老院的费用减去养老金、子女给的、老伴的收入，差的部分要靠积蓄撑。撑不到两年的不能选；
      // 撑得越久越愿意去，撑满 CARE_YEARS 年（80 岁左右的余寿，估计）和收入够付的一样。原来不看钱，权重固定，付不起的也住进去，欠款一直累积到去世
      const fee = careFeeY(), short = Math.max(0, fee - oldIncomeY()), years = short ? Math.max(0, liquidBalance()) / short : Infinity;
      const careSub = `每年约${wan(fee)}${short ? `，${has ? '养老金和子女给的钱' : '养老金'}每年差${wan(short)}${years < 2 ? '，积蓄撑不了两年' : ''}` : '，养老金够付'}`;
      const pt = S.fam.married && S.fam.partner && S.fam.partner.alive;
      // 已经和子女住在一起的（退休后搬去帮忙、手头紧时搬过去）：问的是接着住，还是去养老院、搬回自己的房子。原来照样问「搬去和子女一起住」「还是自己住」
      // 孩子走了、留下来帮着带孙辈的（family.ts 的 kidGone），也还住在那个家里
      if (S.flags.oldLive === 'kid') {
        const h = hostKid();
        const ch: Choice[] = [{ k: 'kid', label: h ? `接着住在${h.name}家` : has ? '接着和子女住' : '接着住下去', sub: '', w: 3, tilt: { a: 0.3 } }, { k: 'home', label: '去养老院', sub: careSub, off: years < 2, w: 1 * clamp(years / CARE_YEARS, 0.1, 1), tilt: { a: -0.3 } }];
        if (S.house) ch.push({ k: 'self', label: '搬回自己的房子住', sub: S.house.city === S.loc.city ? '' : `在${S.house.city}`, w: 0.8, tilt: { a: -0.4 } });
        return { title: '晚年', body: h ? `你${pt ? '们' : ''}住在${h.name}家。年纪大了，要人照顾的地方越来越多，${h.name}${h.age >= 60 ? '自己也老了' : '两口子白天上班'}，顾不过来。` : has ? `你${pt ? '们' : ''}和子女住在一起。年纪大了，要人照顾的地方越来越多，${kidsW(kidsAlive())}白天上班，顾不过来。` : `孙辈都大了，你${pt ? '们' : ''}还住在那个家里。年纪大了，要人照顾的地方越来越多。`, choices: ch, ctx: { with: 1 } };
      }
      const ch: Choice[] = [{ k: 'home', label: '去养老院', sub: careSub, off: years < 2, w: 1.5 * clamp(years / CARE_YEARS, 0.1, 1) }];
      // 一般的养老院住不起的：便宜一点的（乡镇敬老院、公办的多人间）；没有子女、积蓄也撑不住的，村里、街道给办特困供养，住敬老院不要钱。
      // 原来住不起就只剩「自己住」「搬去和子女住」，穷着老去的人读不到自己的那一种去处
      if (years < 2) {
        const fee1 = careFeeY(1), short1 = Math.max(0, fee1 - oldIncomeY()), y1 = short1 ? Math.max(0, liquidBalance()) / short1 : Infinity;
        const rural = S.loc.kind === 'rural';
        if (!has && y1 < 2) ch.push({ k: 'free', label: rural ? '去乡里的敬老院' : '去街道办的福利院', sub: '没有子女、没有进项，办了特困供养，吃住不要钱', w: 2.5 });
        else ch.push({ k: 'cheap', label: '住便宜一点的养老院', sub: `${rural ? '镇上的敬老院' : '公办的'}多人间，每年约${wan(fee1)}${short1 ? `，每年差${wan(short1)}` : '，养老金够付'}${y1 < 2 ? '，积蓄撑不了两年' : ''}`, off: y1 < 2, w: 1.5 * clamp(y1 / CARE_YEARS, 0.1, 1) });
      }
      // 在家请个保姆：钱从积蓄里出（养老金、子女给的先付日常开销），积蓄撑得越久越愿意请
      const maid = maidFeeY(), my = Math.max(0, liquidBalance()) / maid;
      ch.push({ k: 'maid', label: '请个保姆，还住在自己家', sub: `每月约${wan(maid / 12)}${my < 2 ? '，积蓄撑不了两年' : ''}`, off: my < 2, w: 1.2 * clamp(my / CARE_YEARS, 0.1, 1), tilt: { a: -0.2 } });
      ch.push({ k: 'self', label: '还是自己住', sub: '', w: 2, tilt: { a: -0.4 } });
      // 能不能搬去和子女住，看亲疏（actions.ts）：孩子们很少联系的，没人提这件事
      // 住进谁家看 abode.ts 的 pickHost（同城的优先，再看亲疏）：都在国外的没有这一项
      const kc = grownClose(), host = pickHost(), hostAway = !!host && kidCity(host) !== S.loc.city, few = kidsAlive().filter(x => x.age >= 18 && !x.ex).length < 2;
      if (has && (host || kc != null && kc < 35)) ch.unshift({ k: 'kid', label: host ? (hostAway ? `去${kidCity(host)}和${host.name}住` : `搬去和${host.name}一起住`) : '搬去和子女一起住', sub: !host ? `${few ? '孩子' : '孩子们'}很少联系，没人提过这件事` : kc != null && kc >= 75 ? `${few ? host.name : '孩子们'}一直在催你过去` : hostAway ? '离开住了多年的地方' : '', off: !host, w: 3 * clamp((kc ?? 70) / 70, 0.3, 1.5), tilt: { a: 0.3 } });
      return { title: '晚年', body: pt ? '年纪大了，老两口互相照应，也越来越吃力。' : '年纪大了，一个人生活越来越吃力。', choices: ch, ctx: {} };
    },
    apply: (k, c) => {
      const F = S.flags, pt = S.fam.married && S.fam.partner && S.fam.partner.alive ? S.fam.partner : null, gk = (F.grandkids || 0) > 0;
      if (c?.with) {
        // 接着住、还是自己住：维持现状，是岔路口但不是人生大事（small）；住进养老院、搬去和子女住才是
        const h = hostKid(), hn = h ? h.name : '孩子';
        if (k === 'kid') { eff({ so: 3, h: 2 }); return { t: !kidsAlive().length ? '还是住在那个家里。孙辈每天回来，先到你屋里看一眼。' : gk ? `还是住在${hn}家。孙辈放了学就往你屋里钻，你的药盒是他们帮着分的。` : `还是住在${hn}家。${hn}把朝南的那间屋腾给了你，说晒得到太阳。`, small: 1 }; }
        moveOutKid(); F.oldLive = k === 'home' ? 'home' : undefined;
        // 养老院就在孩子住的这座城市；孩子们在哪，就隔多久来一回
        if (k === 'home') { eff({ so: 1, h: -3 }); return kidsAlive().length ? `你说不想再拖累${hn}，自己去养老院登了记。${kidsW(kidsAlive())}拦不住，每个周末都来看你。` : '你说不想再拖累孙辈，自己去养老院登了记。孙辈每个周末都来看你。'; }
        // 自己的房子在别的城市：搬回那座城市（原来人还留在孩子那边，写的却是「搬回了自己的房子」）
        const was = S.loc.city; if (S.house && S.house.city !== S.loc.city) moveTo(cityLoc(S.house.p, S.house.city));
        const ks = kidsAlive(), w = ks.length ? kidsW(ks) : '孙辈';
        eff({ so: -2, h: 1 }); return { t: `搬回了${S.loc.city !== was ? `${S.loc.city}` : ''}自己的房子。${w}不放心，在客厅装了个摄像头，每天晚上打来视频。`, k: 'ev' };
      }
      if (k === 'kid') { const was = S.loc.city, h = moveInKid(), to = h ? `搬去${S.loc.city !== was ? S.loc.city : ''}和${h.name}同住` : '搬去和子女同住'; eff({ so: 5, h: 2 }); return gk ? `${to}，每天看着孙辈进进出出。` : `${to}，每天等着${h ? `${h.name}下班` : '他们下班'}回来一起吃饭。`; }
      if (k === 'home') { F.oldLive = 'home'; F.careLv = 0; eff({ so: 2, h: -2 }); return pt ? `你和${pt.name}一起住进了养老院，要了一间双人房，两张床中间隔着一个床头柜。每年的费用从养老金和积蓄里出。` : '住进了养老院，和几个老人一间屋。每年的费用从养老金和积蓄里出。'; }
      const rural = S.loc.kind === 'rural';
      if (k === 'cheap') { F.oldLive = 'home'; F.careLv = 1; eff({ so: 1, h: -3 }); return `${pt ? `你和${pt.name}` : '你'}住进了${rural ? '镇上的敬老院' : '一家公办的养老院'}，${pt ? '六个人' : '四个人'}一间屋，吃饭在食堂，每顿两个菜。费用便宜，养老金和积蓄撑得住。`; }
      if (k === 'free') { F.oldLive = 'home'; F.careLv = 2; eff({ so: 1, h: -2 }); return rural ? '村里给你办了特困供养，住进了乡里的敬老院。吃住不要钱，每个月还发几十块零花。院子里种着菜，几个老人轮流浇水。' : '街道给你办了特困供养，住进了区里的福利院。吃住不要钱，屋里有暖气，楼下有个小花园。'; }
      if (k === 'maid') { F.maid = 1; eff({ so: 1, h: 1 }); const m = wan(maidFeeY() / 12); return { t: pt ? `请了个保姆，白天来家里买菜、做饭、打扫，陪你们去医院。每月${m}，从积蓄里出。` : seedSay('maid', [`请了个保姆，住在家里，买菜、做饭，陪你去医院。每月${m}，从积蓄里出。`, `托人找了个保姆，五十多岁，是${rural ? '邻村' : '外地'}来的。每月${m}，你把存折上的数又算了一遍。`]), small: 1 }; }
      eff({ so: -3 });
      // 还是自己住：住的是自己的房子还是租的，有没有老伴
      const own = S.loc.kind === 'rural' || (S.house && S.house.city === S.loc.city) || !!S.inheritedHomes?.some(h => h.city === S.loc.city);
      if (own) return { t: pt ? `老两口还是住在自己家，互相照应着：${pt.name}记着你吃药，你记着关煤气。` : '还是住在自己家，邻居偶尔过来看看。', small: 1 };
      return { t: pt ? '老两口还是租房住。房东知道你们年纪大了，房租一直没涨。' : '还是一个人租房住。房东知道你年纪大了，房租一直没涨，逢年过节还上来看看。', small: 1 };
    },
  },

  // ---------- 家里的大事（规则在 kin.ts） ----------
  demolish: {
    fork: true,
    // 规则、补偿的数字、不签以后怎么样都在 demol.ts；爸妈都走了的，问的是继承到你名下的那套老房子
    build: demolBuild,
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
      // 自己还背着房贷的，先留出一年的月供再看够不够（不然掏空了存款给孩子付首付，自己的房贷接着就断了）
      const spare = Math.max(0, have - loanPayY());
      const fit = (x: number) => { const r = Math.min(1, spare / Math.max(1, x + c.feast)); return r * r; };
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
      marryKid(kd, spend, k === 'all' ? KID_HELP.all : k === 'part' ? KID_HELP.part : c.son ? KID_HELP.noneSon : KID_HELP.noneDau,
        k === 'none' ? undefined : c.son || k === 'all' ? 'house' : 'car'); // 女儿只陪嫁了车的，房子没出钱
      eff({ h: k === 'none' ? (c.son ? -2 : 1) : 4 });
      const owe = `${c.son && c.bride >= 1000 ? '连彩礼、酒席在内' : '连酒席在内'}，一共花了约${wan(spend)}。` + (S.debt > 0 ? `目前还欠着${wan(S.debt)}。` : '');
      // 婚礼那天的一个画面（seedSay，按种子挑）：原来只有钱的事
      const day = seedSay('kidWed' + kd.name, ['', `婚礼那天，你上台讲了几句话，准备了一晚上的稿子，一句也没想起来。`, `婚礼在${S.loc.city}的一家酒店办的。敬酒的时候，${kd.name}叫了亲家一声「爸」「妈」，你在旁边举着杯子，笑得有点僵。`,
        `婚礼的前一晚，你翻出了${kd.name}小时候的照片，一张一张看到半夜。`]);
      if (c.son) return { t: `${kd.name}结婚了。${k === 'none' ? '婚房没买成，小两口先租房住，亲家那边有些不高兴。' : `你出了${k === 'all' ? '全部' : '一半'}首付，婚房写的是他们的名字。`}${owe}${day}`, k: 'good' };
      return { t: `${kd.name}出嫁了。${k === 'none' ? '男方给的彩礼，你们原样让她带了过去。' : k === 'all' ? '你陪嫁了一辆车，还帮小两口出了一半首付。' : '你陪嫁了一辆车。'}${owe}${day}`, k: 'good' };
    },
  },

  // 兄弟姐妹来借钱：一生最多停下来问两回（再往后按性格自己定）。第二回接着第一回写：上回借了没还、上回按时还了、上回你没借；
  // 借钱的事由换一个，金额按这一回的事由、Ta 的年纪和你手上的钱（原来两回一字不差，都是「先借3.7万元」）
  sibloan: {
    card: 'hit', cardM: 4, ignore: () => 'no', // 「今年」的一张牌：几个月没回话，就是没借
    // 借出去的钱还不还得回来（kin.ts 的 lendSib 判定用的 SIB_REPAY.p）不画成几率：画在「借」上看不出是什么
    quiet: d => askAgain('sibloan', 2, 0) ? false : autoPick(d),
    build: () => {
      const adults = sibsAlive().filter(s => s.age >= 22); if (!adults.length || S.money <= 0) return null;
      const H = S.flags.sibAsk || [], last = H[H.length - 1];
      // 借过的人才会再开口：第二回多半还是上回那一位
      const s = (last && adults.find(x => x.rel === last.rel)) || pick(adults);
      const inc = placeInc(), ws = SIB_WHY.filter(w => w.ok(s.age) && w.k !== last?.why), W = ws.length ? pick(ws) : SIB_WHY[3];
      const amt = Math.max(5e3, Math.round(Math.min(S.money * 0.5, inc * W.x) / 1e3) * 1e3), half = Math.round(amt / 2 / 1e3) * 1e3;
      const same = !!last && last.rel === s.rel, yrs = last ? S.age - last.at : 0;
      // 上回怎么样了：没借 / 借了、按时还了 / 借了、一直没还
      const was = !last ? '' : last.k === 'no' ? 'no' : last.back != null && last.back <= S.age ? 'paid' : 'owed';
      const past = !last ? '' : !same ? `${yrs}年前，${last.rel}也来借过一回钱。`
        : was === 'no' ? `${yrs}年前${s.rel}来借钱，你没借。这些年过年见面，话一直不多。`
        : was === 'paid' ? `${yrs}年前借给${s.rel}的${wan(last.amt)}，${last.back - last.at}年就还上了。`
        : `${yrs}年前借给${s.rel}的${wan(last.amt)}，到现在也没提过。`;
      const ask = same ? (was === 'no' ? `这回${s.rel}又打来电话，说${W.t}，想借${wan(amt)}。` : `这回${s.rel}又开口了：${W.t}，想借${wan(amt)}。`)
        : `${s.rel}打来电话，${parentsWord() ? `先问了问${parentsWord()}的身体` : '先说了说家里的近况'}，又绕了半天，最后说${W.t}，想借${wan(amt)}。`;
      const owed = same && was === 'owed', cold = same && was === 'no';
      return {
        title: `${s.rel}来借钱`,
        body: `${past}${ask}你手上有${wan(S.money)}。`,
        fact: last ? undefined : '向父母、兄弟姐妹、朋友借钱是中国家庭借钱的主要渠道之一，越穷的家庭越依赖这类借款（基于中国家庭金融调查的研究）',
        choices: [
          { k: 'all', label: owed ? `再借${wan(amt)}` : cold ? `这回借吧，${wan(amt)}` : `借${wan(amt)}`, sub: owed ? `上回的${wan(last.amt)}还没还` : cold ? '把上回的疙瘩解开' : same && was === 'paid' ? `上回${s.rel}说话算话` : '亲兄弟姐妹，不打借条', w: owed ? 0.8 : same && was === 'paid' ? 3 : 2.5, tilt: { a: 0.5 } },
          { k: 'half', label: owed ? `借${wan(half)}，让${s.rel}打个借条` : `先借${wan(half)}`, sub: owed ? '亲兄弟，明算账' : '说手头只有这么多', w: 2 },
          { k: 'no', label: owed ? '这回不借了' : cold ? '还是不借' : '不借', sub: owed ? '上回的钱也不提了，就当两清' : cold ? '以后怕是不怎么来往了' : '可能伤感情', w: owed || cold ? 2 : 1.2, tilt: { a: -0.4, c: 0.2 } },
        ],
        ctx: { rel: s.rel, amt, half, why: W.k, was: same ? was : '', iou: owed },
      };
    },
    apply: (k, c) => {
      const H = (S.flags.sibAsk ||= []), rec = { rel: c.rel, k, amt: 0, at: S.age, why: c.why, back: null as number | null };
      H.push(rec);
      if (k === 'no') {
        eff({ so: c.was === 'no' ? -6 : -4, h: -2 });
        // 第二回不借，接着第一回写
        const t = c.was === 'owed' ? `你说，上回的钱就不提了，这回实在拿不出。${c.rel}在电话那头沉默了一会儿，说「知道了」。`
          : c.was === 'no' ? `你还是说手头紧。${c.rel}这回没再多说，挂电话前只说了一句「行，我知道了」。那年过年，${c.rel}没回来。`
          : nth('sibNo') === 1 ? `你说最近手头也紧。${c.rel}说“那算了”。之后过年见面，话少了很多。` : `你又说手头紧。${c.rel}这回没再多说，挂电话前只说了一句“知道了”。`;
        return { t, k: 'bad' };
      }
      const x = k === 'all' ? c.amt : c.half;
      lendSib(c.rel, x); eff({ so: 2 });
      rec.amt = x; rec.back = S.flags.sibLoan?.back ?? null;
      if (c.was === 'owed') return k === 'half' ? `借给了${c.rel}${wan(x)}。这回${c.rel}写了张借条，按了手印，你收进了抽屉。` : `又借给了${c.rel}${wan(x)}。上回的那笔，谁也没提。`;
      if (c.was === 'no') return `借给了${c.rel}${wan(x)}。${c.rel}在电话那头说了好几遍「谢谢」，那年过年，提了两瓶酒上门。`;
      if (c.was === 'paid') return `又借给了${c.rel}${wan(x)}。上回${c.rel}还得痛快，这回你连问都没问什么时候还。`;
      return nth('sibLend') === 1 ? `借给了${c.rel}${wan(x)}，没打借条。` : `又借给了${c.rel}${wan(x)}。和上回一样，没打借条。`;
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
        body: `七七过了，你回${where}收拾爸妈的房子。${rur ? '院子里的草长到了膝盖，灶台上还放着妈妈用惯的那口锅。' : '屋里的摆设和你小时候差不多，墙上的挂历还停在爸妈走的那个月。'}${rur ? roofLine() : ''}房子估价约${wan(home.v)}。`,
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
      return { t: '房子留了下来。走之前，你把家具都盖上了旧床单，锁门的时候，在门口站了一会儿。', small: 1 };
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
      // 打官司：自动抉择里几乎不选，只在处境很糟的时候才多（兄弟姐妹借了你的钱一直没还、你没借钱给 Ta 闹僵了、你自己背着债急着用钱、
      // 老规矩要你让出房子而你又分不到钱）。原来不看处境一律 0.12，三十五岁好好的人家也有人自动「去法院」
      const sa = S.flags.sibAsk || [], sore = sa.some(x => x.k === 'no' || x.amt > 0 && x.back == null);
      const bad = (sore ? 1 : 0) + (liquidBalance() < 0 ? 1 : 0) + (daughter && cashOnly.share < 100 ? 1 : 0);
      ch.push({ k: 'court', label: '谈不拢，去法院', sub: '按法律平分，但要打官司', w: [0.01, 0.15, 0.5, 1][bad], tilt: { a: -0.6, r: 0.3 } });
      return {
        title: '老房子怎么分',
        body: `爸妈都走了，留下${H.where}的${rural ? '老宅' : '老房子'}（约${wan(eq.house)}）${eq.cash >= 100 ? `和存款约${wan(eq.cash)}` : '，存款没剩下什么'}。${rural ? roofLine(true) : ''}${sibsWord()}坐在一起，商量怎么分。${daughter && rural ? '村里的老规矩是，房子和宅基地留给儿子。' : ''}`,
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
      if (k === 'court') { const fee = Math.round(x * 0.05 / 1e2) * 1e2, one = sibs.length === 1 ? sibs[0].s.rel : null; eff({ money: -fee, so: -8, h: -5 }); return { t: `父母都走了，${one ? `你和${one}` : '兄弟姐妹'}为老房子打了一年多官司。按法律平分，你分到约${wan(x)}，律师费花了${wan(fee)}。${one ? `你和${one}` : '兄弟姐妹之间'}，从此不再来往。`, k: 'bad' }; }
      eff({ so: -1 }); return `父母都走了。老房子卖了，所有东西${sibsWord()}平分，你分到约${wan(x)}。` + seedSay('heirSplit', ['', `签字那天，${sibsWord()}在中介的小屋里挨着坐，谁也没多说话。`, `交房之前，你们${c.n === 2 ? '俩' : '几个'}回去最后看了一眼，每人带走了一样东西。`, `买房的是一对年轻夫妻，看房的时候问了一句：「这家的老人是做什么的？」你说了，说着说着，嗓子就哑了。`]);
    },
  },

  // ---------- 工作和晚年的关口（规则在 turns.ts） ----------
  // 一生最多问两次、隔六年以上；别的年份没人来问你，名单上有没有你听天由命（fate：留下来的和拼命加班的一样多）
  layofflist: {
    fork: true,
    // 一生只停下来问一回（第一回听到风声）；以后再上名单，按性格自己定（加班、托关系、找下家、拿钱走人），时间线上接着写「又」
    quiet: () => askAgain('layofflist', 1, 0) ? false : true,
    build: () => {
      // 这一年已经因为「35岁」被裁过的，不再有裁员名单
      if (!(JOBS[S.job] && JOBS[S.job].priv) || doneAge('crisis') === S.age || S.done.promo === S.age) return null; // 这一年刚升过职的也不上名单
      // 失业保险金能领几个月按缴费年数算（finance.ts 的 uiMonths）；S.jobY 是这一行干了几年（跳槽了也接着算），所以写「这一行」
      const pct = ri(1, 3) * 10, n = severance(), ui = uiMonths(), again = (S.nth?.layList || 0) > 0;
      // 每一条路的代价写在下面，几率画在选项上：托关系看人缘和在这家干了多久（看得见的依据），找下家看本事和年纪
      const so = S.st.so, ey = Math.floor(S.empY || 0);
      const ties = [so >= 65 ? '你人缘好' : so < 45 ? '你在公司里没什么人脉' : '你人缘一般', ey >= 5 ? `在这家干了${ey}年，给领导办过不少事` : ey < 2 ? '来了才一两年，领导和你不熟' : ''].filter(Boolean).join('，');
      return {
        title: '裁员名单',
        body: `${again ? `公司又要裁员了，这一轮大约裁掉${pct}%的人。HR又开始一个个约谈，这回有人提前给你透了风：名单上可能有你。` : `公司说要“优化组织结构”，这一轮大约要裁掉${pct}%的人。HR开始一个个约谈，有人悄悄告诉你，名单上可能有你。`}${S.jobY ? `你干这一行${S.jobY}年了` : '你干这一行还不到一年'}${S.age >= 35 ? `，今年${S.age}岁` : ''}。`,
        card: [['如果被裁', `在这家公司干了${(S.empY || 0) >= 1 ? `${Math.floor(S.empY)}年` : '不到一年'}，按N+1补偿约${wan(n)}`], ['失业保险金', !S.flags.empIns ? '没交过失业保险' : ui ? `最长可以领${ui}个月` : '失业保险交了不满一年，领不了']],
        fact: '《劳动合同法》第47条：经济补偿按在本单位的工作年限，每满一年支付一个月工资；第40条：没有提前30天通知的，再额外支付一个月工资。2025年全国城镇调查失业率平均5.2%（国家统计局）',
        choices: [
          { k: 'stay', label: '拼命加班，表现给领导看', sub: '连着几个月加班（健康↓）', w: 3, tilt: { c: 0.5 }, p: KEEP.stay },
          { k: 'connect', label: '找领导吃饭，托托关系', sub: `${ties}；请客送礼约${wan(placeInc() * 0.05)}`, w: 1.5, tilt: { e: 0.5 }, p: KEEP.connect() },
          // 几率是找到下家；找不到的，名单上也不一定有你（KEEP.nextStay），写成一句
          { k: 'next', label: '悄悄投简历，先找好下家', sub: `${S.age >= 35 ? `${S.age}岁，不好找` : '年轻，好找一些'}；找不到也不一定被裁`, w: 2, tilt: { r: 0.4 }, p: KEEP.next() },
          { k: 'take', label: '主动去谈，拿N+1走人', sub: `稳拿约${wan(n)}，马上走人`, w: 1, tilt: { n: -0.3, a: 0.2 } },
        ],
      };
    },
    // 第二回起没有弹窗，时间线上的那一句要把你怎么做的、结果怎样一起说清楚，接着上一回写「又」
    apply: k => {
      // 第二回起写上是哪家公司（劳动合同上的单位名，docs.ts 的 unitName），读起来是这一生的那家公司
      // 第三回起（同一家公司又裁了一轮）再换一套说法：原来第二回、第三回都是「又托了一回关系……名单下来，上面没有你」一字不差
      const nl = nth('layList'), again = nl > 1, third = nl > 2, job = JOBS[S.job].n, co = unitName() || '公司';
      const cut = () => { const n = layOff(); eff({ h: -6 }); return n; };
      if (k === 'take') { const n = layOff(); eff({ h: -2 }); return third ? `你主动找HR谈了。${co}这些年裁了一轮又一轮，这回你签完字，把工位上的东西装进一个纸箱，拿了${wan(n)}补偿。` : again ? `你主动找HR谈了。又一轮裁员，这回你没等名单，签字、交工牌，前后不到半个小时，拿了${wan(n)}补偿。` : `你主动找HR谈了，签了协议，拿了${wan(n)}补偿。收拾东西那天，工位上的绿萝送给了隔壁同事。`; } // story.ts 认的是「你主动找HR谈了」开头
      if (k === 'next') {
        // 没被裁的（找好了下家、留了下来）还是岔路口，但不是人生大事：大事是失业（small，见 lifecycle.ts 的 resolveDec）
        if (chance(KEEP.next())) { jumpShip(); eff({ h: 3 }); return { t: third ? `${co}又裁了一轮。这些年简历一直挂在网上，这回你没等风声传开就走了，还是做${job}。` : again ? `${co}又要裁人。你没等名单，先找好了下家，还是做${job}。走的那天，HR说你倒是比名单快一步。` : `名单公布之前，你拿到了另一家公司的offer，还是做${job}，工资涨了一点。`, k: 'good', small: 1 }; }
        if (chance(KEEP.nextStay)) { eff({ h: -2 }); return { t: third ? `${co}又裁了一轮。你连简历都懒得投了，每天照常上下班。名单下来，又没有你。` : again ? `${co}又要裁人。你又偷偷投了一轮简历，石沉大海。名单下来，还是没有你，你把招聘软件卸了。` : '简历投了几十份，只有两个面试，都没下文。好在这一轮名单上最后没有你。', small: 1 }; }
        const n = cut(); return { t: third ? `${co}又裁了一轮。简历投出去都没回音，名单上有你。拿了${wan(n)}补偿，你在楼下的长椅上坐到天黑。` : again ? `${co}又要裁人。下家还没找着，名单先下来了，这回上面有你。拿了${wan(n)}补偿。` : `简历投了几十份，都没下文。名单下来，上面有你。拿了${wan(n)}补偿。`, k: 'bad' };
      }
      if (k === 'connect') {
        eff({ money: -placeInc() * 0.05 });
        if (chance(KEEP.connect())) { eff({ so: 2 }); return { t: third ? `${co}又裁了一轮。这回你没再请客，领导在走廊里拍了拍你的肩膀：「你放心。」名单下来，还是没有你。` : again ? `${co}又要裁人。你又托了一回关系，这回连领导的孩子在哪儿上学都打听好了。名单下来，上面没有你。` : '请领导吃了两顿饭，过年还送了礼。名单下来，上面没有你。', small: 1 }; }
        const n = cut(); eff({ so: -2 }); return { t: third ? `${co}又裁了一轮。这回请客也不管用了，名单上有你。拿了${wan(n)}补偿。` : again ? `${co}又要裁人。你又请领导吃了饭，可领导换了人，上一回那点交情不管用了。名单上有你，拿了${wan(n)}补偿。` : `饭也请了，礼也送了。名单下来，上面还是有你。领导说“我也没办法”。拿了${wan(n)}补偿。`, k: 'bad' };
      }
      eff({ hl: -4, h: -3 });
      if (chance(KEEP.stay)) return { t: third ? `${co}又裁了一轮。你已经是组里最老的几个人之一，名单下来，你还在。食堂里认识的面孔，一年比一年少。` : again ? `${co}又要裁人。你照旧埋头加班，三个月没在十点前下过班。名单下来，你留下了，当年带你的那个老同事走了。` : '连着三个月最后一个走。名单下来，上面没有你，旁边的工位空了好几个。', small: 1 };
      const n = cut(); return { t: third ? `${co}又裁了一轮。加班加到最后，名单上还是有你。收拾东西的时候你才发现，工位上的东西装不满一个纸箱。拿了${wan(n)}补偿。` : again ? `${co}又要裁人。你又白熬了三个月，名单上还是有你。这回你连问都没问一句，签了字，拿了${wan(n)}补偿。` : `连着三个月加班到深夜，名单下来，上面还是有你。拿了${wan(n)}补偿。`, k: 'bad' };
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
      // 看身体、看家里：中风以后半边身子不灵便的、正在治大病的，不去海南过冬、不上老年大学跳广场舞，是在家养着；
      // 孩子还没成年的（病退时孩子才十几岁），走不开，不去海南过冬（原来这几项照样有，自动的人生常选海南）
      const sick = dis || !!S.flags.ill || S.st.hl <= 40, minor = kidsAlive().find(k => k.age < 18 && !k.ex);
      // 只有城乡居民养老金、手上也没攒下什么的（种了一辈子地的、打了一辈子零工的）：歇不起，接着找点活干是最常见的（估计）。
      // 种地的原来没有这一项：七十二岁交了地，就只剩带孙辈、老年大学、在家养着
      const poor = S.pension / 12 < RESID_LOW && S.money < placeInc() * 3;
      if ((j !== 'farmer' || poor) && S.st.hl > 40 && !dis) ch.push({ k: 'rehire', label: poor ? '再找点活干' : '再干几年', sub: work, w: poor ? 4 : S.pension < placeInc() * 0.6 || minor ? 3 : 1.5, tilt: { c: 0.4 } });
      // 住进谁家（abode.ts）：有孙辈的那一家优先，再按同城、亲疏；孩子都在国外、很少联系的没有这一项
      const host = kidsGrown && !dis ? kidsAlive().filter(k => (k.gk || 0) > 0 && !k.ex && !k.abroad && kidClose(k) >= 25).sort((a, b) => Number(kidCity(b) === S.loc.city) - Number(kidCity(a) === S.loc.city))[0] || pickHost() : null;
      const hostAt = host && kidCity(host) !== S.loc.city ? `搬去${kidCity(host)}` : '';
      if (host) ch.push({ k: 'grand', label: gk && (host.gk || 0) > 0 ? `去帮${host.name}带孩子` : `搬去${host.name}那边住`, sub: gk && (host.gk || 0) > 0 ? hostAt || `住到${host.name}家` : `帮${host.name}做做饭、看看家${hostAt ? ` · ${hostAt}` : ''}`, w: gk ? 3.5 : 1.5, tilt: { a: 0.4 } });
      if (away) ch.push({ k: 'home', label: '回老家养老', sub: `回${S.home.city}，老邻居、老同学都在`, w: 2, tilt: { r: -0.3 } });
      if (!rural && !sick && !minor && S.money > placeInc() * 3 && S.st.hl > 45) ch.push({ k: 'snow', label: '冬天去海南，夏天回来', sub: '每年花一笔房租和路费', w: 1, tilt: { r: 0.4 } });
      if (sick) ch.push({ k: 'rest', label: '在家养着', sub: dis ? '每天做做康复，扶着墙走几步' : '按时吃药、复查，少操心', w: 3 });
      else if (rural) ch.push({ k: 'idle', label: '在村里串串门、晒晒太阳', sub: '打牌、看戏、帮邻居看看孩子', w: 2, tilt: { e: -0.2 } });
      else ch.push({ k: 'school', label: '上老年大学，跳跳广场舞', sub: '书法、合唱、摄影……', w: poor ? 1 : 2, tilt: { e: 0.5 } });
      const pen = S.pension ? `每月养老金约${wan(S.pension / 12)}。` : '';
      return {
        title: '退休以后',
        body: `${j === 'farmer' ? '地种不动了，交给了亲戚。' : `${S.age}岁，退休了。`}${pen}${minor ? `${minor.name}才${minor.age}岁，还在上学。` : ''}${gk && !dis ? '子女那边的孙辈还小，' + (f.married && f.partner && f.partner.alive ? '老伴总念叨着' : '你总惦记着') + '想去帮忙。' : ''}往后的日子，打算怎么过？`,
        fact: '2010年人口普查：60岁及以上老人的主要生活来源，城市66%是离退休金，农村41%靠自己劳动、48%靠家人供养',
        choices: ch.slice(0, 4), ctx: { work, kid: minor?.name, poor, host: host?.name },
      };
    },
    apply: (k, c) => {
      if (k === 'rest') { eff({ h: 1, hl: 1 }); return { t: `在家养着。${S.flags.disabled ? '每天扶着墙在屋里走几圈，' : '按时吃药、复查，'}${c.kid ? `下午等${c.kid}放学回来，问问今天学了什么。` : '下午坐在阳台上晒太阳。'}`, small: 1 }; }
      // 再干几年、去海南过冬、上老年大学：退休以后怎么过日子，是岔路口但不是人生大事（small，大事是退休本身）；搬去子女那边、回老家是
      if (k === 'rehire') { startRehire(); eff({ so: 1, h: 1 }); return { t: c.poor ? `歇不起，${c.work}。一个月${wan(S.flags.rehire.inc / 12)}，够买米买油。` : `闲不住，${c.work}。每年多挣${wan(S.flags.rehire.inc)}。`, small: 1 }; }
      if (k === 'idle') { eff({ so: 3, h: 2 }); return { t: seedSay('oldIdle', ['不下地以后，你每天吃了早饭就去村口的小卖部门口坐着，和几个老伙计打牌、晒太阳。', '村里唱戏，你搬个板凳去得最早。没戏的日子，就在谁家门口坐一下午，说说谁家的孩子在哪儿打工。']), small: 1 }; }
      if (k === 'grand') {
        const was = S.loc.city, h = moveInKid(kidsAlive().find(x => x.name === c.host)); S.flags.grandHelp = 1; eff({ so: 3, h: 2, hl: -1, money: -placeInc() * 0.1 });
        const to = `搬去${S.loc.city !== was ? S.loc.city : ''}${h ? `${h.name}家` : '子女家'}，住进了次卧。`;
        return { t: (S.flags.grandkids || 0) > 0 ? `${to}每天买菜、做饭、接送孙辈，比上班还忙。` : `${to}每天买菜、做饭，等${h ? h.name : '他们'}下班回来。`, f: '约41%的60岁及以上老人和成年子女住在一起（中国健康与养老追踪调查 CHARLS 基线）' }; }
      if (k === 'home') { goHomeOld(); eff({ so: 3, h: 3 }); return `回到了${S.loc.city}。早上去公园打拳，下午和老同学喝茶、打牌。`; }
      if (k === 'snow') { startSnowbird(); eff({ h: 4 }); return { t: '入冬以后，和一群老乡在海南租了间房，住到开春再回来。', f: '2017年10月到2018年4月，在海南过冬的“候鸟”约165万人，多是北方来的老人（海南省数据）', small: 1 }; }
      S.done.dance ??= S.age; // 这里已经写了加入广场舞队：随机事件 dance 不再来一遍
      eff({ so: 4, kn: 2, h: 3 }); return { t: `报了老年大学的${pick(['书法班', '合唱团', '摄影班', '国画班', '太极班'])}，每周去两次。晚上还加入了小区的广场舞队。`, f: '全国有7.6万多所老年大学和老年学校，在校学员1000多万人（中国老年大学协会，2024年）', small: 1 };
    },
  },
  // 回响引出的岔路口（发小拉你创业、找你借钱）
  ...ECHO_DEC,
  // 晚年的岔路口（带孙辈、老伴走后、房子留给谁、趁还走得动、身后事）
  ...LATE_DEC,
  ...KIDS_DEC,
  ...MID_DEC,
  // 「今年」的八张牌：同桌、暑假打工、发小结婚、老家来人、学琴、带爸妈出去玩、老屋、去孩子那儿过冬（content/yearcards.ts）
  ...YC_DEC,
};
