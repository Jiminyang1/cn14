// 恋爱与婚姻：认识人、在一起、分手、结婚。
// 对象和你本人、父母用同一套「学历 → 职业 → 工资」逻辑生成（parents.ts），只是学历、年龄、家乡和你相关。

import { EDU_LV, SCHOOL_EDU } from './education';
import { JOBS, RESID_PENSION_JOBS, isWorking, luckK } from './career';
import { HPF_JOB } from './housing';
import { PBY, PROVS } from './data';
import { S } from './state';
import { MONTHS, approachPerMonth, calYear, perMonth, posIn, sdPerMonth } from './monthly';
import { chance, clamp, gauss, pick, rnd, wpick } from './rng';
import { awayFromHome, cityLoc, homeCity, placeInc } from './place';
import { eff } from './stats';
import { log, nth, seedSay, vary, varyOk } from './journal';
import { makeName } from './names';
import { pickParentJob, wageOf } from './parents';
import { rural } from './content/events';
import { wan, wanM } from './format';
import { partnerPay } from './finance';
import { PERS, partnerPz, partnerTrait, pz, tiltW } from './personality';
import type { PZ } from './types';
import { loveNow, slotW } from './focus';
import { nowM } from './calendar';
import { liquidBalance } from './accounts';

declare module './types' {
  interface Flags { noLove?: number } // 说了「现在不想谈恋爱」：到出生后第几个月（nowM）以前不再认识新的人（抉择 romance 的 later）
}

export const single = () => !S.fam.married && !S.fam.dating && !S.cand;
export const myEdu = () => Math.max(S.edu || 0, S.school && SCHOOL_EDU[S.school] ? SCHOOL_EDU[S.school] : 0, 2);
export const TRAITS = ['温和', '直爽', '内向', '爱玩', '顾家', '上进', '慢热', '幽默', '细心', '要强'];
export const MEET_HOW = { friends: '朋友聚会上', work: '公司', wedding: '同学婚礼上', hobby: '一个兴趣小组里', app: '社交软件上', school: '学校里', blind: '亲戚介绍', reunion: '同学聚会上' };
// 遇见的人：一两年一个，每个都问你（原来单身的人每个月都可能冒出一个，一年认识一个半人，一个都记不住，
// 还要靠自动抉择替玩家挡掉大半，结果替玩家「主动追求」了一个 Ta 从没见过的人）。
// MEET_K、MEET_KF 是校准系数：无界面的人生 32 岁未婚、初婚年龄大致不离谱就行。间隔拉到两年以后它影响不大（2.2 → 2.8 几乎不变）：
// 32 岁未婚 男 25% / 女 11%，初婚 27.9 / 25.8
export const MEET_K = 2.2, MEET_KF = 0.95, MUTUAL0 = 0.4, READY0 = 0.6, READY_K = 0.8;
// 单身时一年里遇见一个人的可能（按年龄，估计）：大学、刚工作、家里催的那几年最多
export const MEET_P = a => a < 18 ? 0 : a < 22 ? 0.5 : a < 27 ? 0.6 : a < 34 ? 0.7 : a < 45 ? 0.45 : 0.2;
// 上一个人以后（认识、分手、离婚、丧偶）至少隔这么多个月才遇见下一个；时间放在恋爱上的短一些
// 一年只有四十秒，单身的人原来一年被问 0.8 次「心动」，太勤：遇见一个人以后两年内不再遇见下一个，刚分开的隔一年；时间放在恋爱上的减半
export const MEET_GAP = 24, MEET_GAP_SPLIT = 12;
// 每个人心里「该结婚的年纪」不一样（标准差约 3 岁，估计）；农村出身的一般早一些
export const mShift = () => S.flags.mShift != null ? S.flags.mShift : (S.flags.mShift = gauss(0, 4) - (S.home.kind === 'rural' ? 1.5 : 0));
// 编制：公务员、教师、医生、护士（职业表里的 stable）。相亲市场上最吃香的一条
export const bianzhi = (jk: string | null | undefined) => !!(jk && JOBS[jk] && JOBS[jk].stable);
// 你拿得出手的条件：有编制、有房（介绍人会主动上门）
const myCondOK = () => S.age >= 25 && (bianzhi(S.job) || !!S.house);
// 说了「想找个人」（抉择 single）的两年里，家里和朋友多介绍
const looking = () => S.flags.look != null && nowM() < S.flags.look;
// 怎么认识的：读书时多在学校；二十六七以后相亲越来越多，有编制、有房的更多
export function meetHow() {
  if (S.school && S.age < 25 && chance(0.7)) return 'school';
  if (S.age >= 26 && chance(Math.min(0.8, (S.age - 24) * 0.1 + (myCondOK() ? 0.15 : 0) + (looking() ? 0.3 : 0)))) return 'blind';
  return wpick({ friends: 3, work: isWorking() ? 3 : 0, wedding: S.age >= 24 ? 1.5 : 0.3, hobby: 1, app: 2 });
}
// 单身的人这个月会不会遇见一个人：MEET_P 是一年的，换算成每月。外向的人遇见的多一些（每个标准差约 ×1.28）。
// 「恋爱」每占一格，机会多 LOVE_FOCUS_K 倍那么多（一格 ×1.8，两格都放 ×2.3）；「朋友」每格 ×1.2（朋友多了，介绍的人也多）；
// 有编制、有房的 ×1.25（介绍人主动上门）
export const LOVE_FOCUS_K = 0.8, FRIEND_MEET_K = 0.2;
const MEET_T = { e: 0.25 };
declare module './types' {
  interface Flags { lastMeet?: number; meetGap?: number; coupled?: number; look?: number; noWed?: number; soloAt?: number } // look：说了想找个人，到哪个月为止多介绍；noWed：不打算结婚了；soloAt：几岁时决定的 // 上一个人是出生后第几个月遇见的（或者那段感情是哪个月结束的）；上个月还有没有对象
}
function meetMonth(m: number) {
  if (S.age < 18 || S.age > 60 || !single()) return;
  const love = loveNow();
  // 说过「现在不想谈恋爱」的，这段时间里不再认识新的人；改回「恋爱」重心就是又想谈了
  if (S.flags.noLove != null) { if (love || nowM() >= S.flags.noLove) S.flags.noLove = undefined; else return; }
  // 不打算结婚的不再遇见人；改回「恋爱」重心就是又想谈了
  if (S.flags.noWed) { if (love) S.flags.noWed = undefined; else return; }
  if (S.flags.lastMeet != null && nowM() - S.flags.lastMeet < (S.flags.meetGap ?? MEET_GAP) / (love ? 2 : 1)) return;
  const p = MEET_P(S.age) * MEET_K * (S.sex === 'F' ? MEET_KF : 1) * (1 + LOVE_FOCUS_K * slotW('love') + FRIEND_MEET_K * slotW('friends')) * (myCondOK() ? 1.25 : 1) * (looking() ? 1.6 : 1) * tiltW(MEET_T);
  if (!chance(perMonth(Math.min(0.95, p)))) return;
  S.flags.lastMeet = nowM(); S.flags.meetGap = MEET_GAP;
  const how = meetHow();
  if (how === 'blind') blindPair(); else S.cand = makePartner(how);
  queueRomance(m);
}
// 认识了，就在下个月排一个「要不要在一起」的抉择（队列按时间排序）。
// 第 12 个月认识的排在 posIn(12, …)，也就是 at > 1：新一年开始时 planYearSchedule 会把 at > 1 的条目挪到下一年的第 0 个月（at − 1）。
// 这个位置不能正好是 1（那会被当成这一年已经过去的事丢掉），所以月内的位置至少取 0.01
function queueRomance(m: number) {
  const f = rnd();
  const e = { at: posIn(m + 1, m >= MONTHS - 1 ? Math.max(0.01, f) : f), type: 'dec' as const, id: 'romance' };
  let i = S.queue.length; while (i > 0 && S.queue[i - 1].at > e.at) i--;
  S.queue.splice(i, 0, e);
}
export function partnerEdu() {
  const me = myEdu(), r = rnd();
  let d = r < 0.55 ? 0 : r < 0.9 ? 1 : 2;
  if (d && !chance(S.sex === 'F' ? 0.6 : 0.4)) d = -d;
  return clamp(me + d, 1, 7);
}
export function makePartner(how) {
  const sex = S.sex === 'M' ? 'F' : 'M';
  let age = Math.max(18, Math.round(S.age + (sex === 'M' ? 2 : -2) + gauss(0, 2.8)));
  const nm = makeName(sex, chance(0.9) ? '汉族' : S.eth, undefined, calYear() - age);
  if (how === 'school') age = Math.min(age, S.age + 1); // 学校里认识的也还在读书
  let home = chance(0.55) ? S.loc.p : chance(0.45) ? S.home.p : wpick(PROVS.map(x => [x.id, x.b]));
  // Ta 在哪个城市：一般和你在同一个城市。网上认识的有四成在外地（Ta 老家的省会）；
  // 你在外地工作时，家里托人介绍的有一半在你老家（妈妈在老家给你介绍对象）
  let city = S.loc.city;
  if (how === 'app' && home !== S.loc.p && chance(0.4)) city = PBY[home].cities[0];
  if (how === 'blind' && awayFromHome() && chance(0.5)) { home = S.home.p; city = homeCity().city; }
  const rural = S.loc.kind === 'rural' ? true : !chance(PBY[home].u / 100) && chance(0.6);
  const edu = how === 'school' ? Math.max(myEdu(), 5) : partnerEdu();
  const startAge = edu >= 7 ? 25 : edu >= 6 ? 22 : edu >= 5 ? 21 : edu >= 3 ? 18 : 16;
  // 单位里认识的是同事：已经毕业、在上班了（原来可能还在读书，「在公司里装作不熟」的人第二年才毕业）
  if (how === 'work') age = Math.max(age, startAge);
  const p: any = {
    name: nm.full, sur: nm.sur, sex, age, edu, home, rural, alive: true, metAt: S.age, how, city, startAge,
    k: luckK(PARTNER_SD), // 个人差异（均值为 1）；学历溢价按对方做的那一行算（parents.ts 的 personK）
    q: clamp(Math.round(3 + (edu - 4.5) * 0.45 + gauss(0, 1.1)), 1, 5), // 对方家境（估计）
    trait: PERS.on && S.pers ? '' : pick(TRAITS), // 有性格时由对方的性格派生（partnerTrait），下面那一次 rnd() 代替这里的 pick
  };
  if (!p.trait) p.pz = partnerPz(rnd());
  // 彩礼按女方老家的行情，认识时就定下（行动单上的「求婚」要写出来，界面上不能抽随机数）
  p.bride = brideAmt(sex === 'F' ? home : S.home.p);
  partnerJob(p);
  // 是不是独生子女（城里的多，估计）；工作了几年的，家境越好越可能已经有自己的房（估计）
  p.only = chance(p.rural ? 0.25 : 0.55);
  p.house = !!p.jk && p.age >= 24 && chance(clamp(0.05 + 0.1 * (p.q - 1) + 0.03 * (p.age - 24), 0.05, 0.8));
  // 合不合得来：学历、年龄差得越多越难；两个人里敏感的越多越容易磕碰，随和的跟谁都处得来（估计）；再加一点说不清的缘分
  p.fit = clamp(0.62 - 0.1 * Math.abs(edu - myEdu()) - 0.03 * Math.abs(age - S.age) + persFit(p) + gauss(0, 0.17), 0.05, 0.95);
  return p;
}
// 对方的工作：还在读书的没有工作；其余按学历抽职业（和父母同一张表）
export function partnerJob(p) {
  if (p.age < p.startAge) { p.jk = null; p.job = null; p.inc = 0; p.hpf = false; return; }
  let jk = pickParentJob(p.edu, p.rural && S.loc.kind === 'rural', p.sex === 'F');
  if (jk === 'home' || jk === 'farmer' && S.loc.kind !== 'rural') jk = p.edu >= 5 ? 'clerk' : 'factory';
  p.jk = p.job = jk;
  p.hpf = !!HPF_JOB[jk] && chance(HPF_JOB[jk][0]);
  p.inc = partnerInc(p);
}
// 对方所在的城市属于哪个省（找不到就算在对方老家的省会）。确定的，不消耗随机数：界面上也会调用
const PROV_OF = new Map<string, string>();
for (const x of PROVS) for (const c of x.cities) if (!PROV_OF.has(c)) PROV_OF.set(c, x.id);
export const partnerLoc = p => {
  if (p.city === S.loc.city) return S.loc;
  const pid = PBY[S.loc.p].cities.includes(p.city) ? S.loc.p : PROV_OF.get(p.city);
  return pid ? cityLoc(pid, p.city) : cityLoc(p.home, PBY[p.home].cities[0]);
};
// 对方的个人差异（对数正态的 σ，均值为 1；估计）
export const PARTNER_SD = 0.35;
export const partnerInc = p => Math.round(wageOf(p, partnerLoc(p))); // 税前；到手见 finance.ts 的 partnerPay
export const ptJobName = p => p.jk ? JOBS[p.jk].n : `${EDU_LV[p.edu]}在读`;
/** 「成了一名……」：务农、进城务工、个体户不是「一名」（原来写成「成了一名进城务工」） */
export const becameJob = p => ({ farmer: '在家种地', migrant: '在城里打工', shop: '开了一家小店', build: '去了工地' } as Record<string, string>)[p.jk] || `成了一名${ptJobName(p)}`;
export const loveWord = v => v >= 75 ? '很好' : v >= 58 ? '不错' : v >= 42 ? '一般' : '有点冷淡';
// 「收入高」：税前年收入超过当地人均可支配收入的 RICH_K 倍。原来是 1.3 倍（24–34 岁未婚在职男性约 68% 满足）；
// 工资对齐统计局以后同样 1.3 倍只有 44%，改成 1.0 倍（69%），保持原来的比例
export const RICH_K = 1.0;
// 对方愿不愿意 = Ta 本人（selfP）+ Ta 家里（famPts，见下面的条件表）。抉择单上只写合起来的可能（约几成）
// Ta 本人：合不合得来（含两个人的性格），加上你会不会来事（人际、外向）
export const persFit = p => -0.05 * (pz('n') + ptz(p, 'n')) + 0.04 * (pz('a') + ptz(p, 'a'));
export const selfP = p => MUTUAL0 + 0.5 * p.fit + (S.st.so - 55) / 100 + 0.04 * pz('e') + (p.how === 'blind' ? 0.05 : 0);
// Ta 家里每一分（famPts）约 6 个百分点（估计）
const FAM_K = 0.06;
export const mutualP = p => clamp(selfP(p) + FAM_K * clamp(famPts(p), -3, 3), 0.05, 0.92);
/** Ta 在哪个城市，和你是不是同城 */
export const whereOf = p => p.city === S.loc.city ? `${p.city}，和你同一个城市` : `${p.city}，你在${S.loc.city}`;
export function partnerRows(p, opts: { love?: boolean } = {}): [string, string][] {
  const r: [string, string][] = [['年龄', `${p.age}岁`], ['学历', p.jk ? EDU_LV[p.edu] : `${EDU_LV[p.edu]}在读`], ['职业', p.jk ? JOBS[p.jk].n + (bianzhi(p.jk) ? '（有编制）' : '') : '还在读书'],
    ['月收入', p.inc ? (p.jk && !p.retired ? `到手${wanM(partnerPay(p).net)}` : wanM(p.inc)) : '没有收入']];
  r.push(['在哪儿', whereOf(p)]);
  if (p.jk && p.house != null) r.push(['房子', p.house ? '有自己的房' : '还没有']);
  r.push(['家乡', `${PBY[p.home].n}${p.rural ? '农村' : '城里'}`], ['家境', '●'.repeat(p.q) + '○'.repeat(5 - p.q)]);
  if (p.only != null) r.push(['家里', p.only ? '独生子女' : '有兄弟姐妹']);
  r.push(['性格', partnerTrait(p)]);
  if (opts.love) r.push(['在一起', `${togYrs(p)}年`], ['感情', loveWord(p.love)]);
  return r;
}
/** 相亲时两个人并排比：每项压成一行，表短一些 */
export function partnerBrief(p): [string, string][] {
  return [['年龄', `${p.age}岁 · ${EDU_LV[p.edu]}`], ['工作', p.jk ? JOBS[p.jk].n + (bianzhi(p.jk) ? '（有编制）' : '') : '还在读书'],
    ['月收入', p.jk && p.inc ? `到手${wanM(partnerPay(p).net)}` : '没有收入'], ['在哪儿', p.city === S.loc.city ? `${p.city}（同城）` : p.city],
    ['家里', `${PBY[p.home].n}${p.rural ? '农村' : '城里'} · ${p.only ? '独生子女' : '有兄弟姐妹'}`],
    ['家境', '●'.repeat(p.q) + '○'.repeat(5 - p.q) + (p.jk ? (p.house ? ' · 有房' : ' · 没房') : '')], ['性格', partnerTrait(p)]];
}
export const feelWord = p => p.fit >= 0.7 ? '聊得很投缘' : p.fit >= 0.5 ? '感觉还可以' : '好像不太聊得来';

// ===== 两家的看法 =====
// 中国人谈对象，看的不只是两个人。两家用同一张条件表互相看：工作（编制、有没有工作）、房子、收入、家境、城乡、是不是外地的、
// 兄弟姐妹、爸妈以后要不要养、年龄差。对方家里看你（theirWhys）、你家里看对方（myWhys）都是这张表，只是说法不同。
// 每一条一个分数：总分 ≥ 1 是满意、≤ −1 是不太满意（见家长时用）；对方家里的总分也算进 Ta 愿不愿意（mutualP）。
// 见家长时还有硬伤：没工作、家境差两档以上，一条就不同意，别的条件再好也抵不过（原来只看总分，一局约 0.15 次见家长的抉择，太少）
// 确定的，不消耗随机数（界面上也会算）。二十二岁以前、还在读书的，家里还不过问
type Prof = { male: boolean; age: number; bz: boolean; noJob: boolean; house: boolean; rich: boolean; q: number; rural: boolean; home: string; only: boolean; burden: string };
const meProf = (): Prof => {
  const par = [S.fam.mom, S.fam.dad].filter(x => x.alive);
  return { male: S.sex === 'M', age: S.age, bz: bianzhi(S.job), noJob: S.job === 'seeking', house: !!S.house, rich: S.income > placeInc() * RICH_K, q: S.q, rural: S.home.kind === 'rural', home: S.home.p,
    only: !S.fam.sibs.some(b => b.alive), burden: par.some(x => x.ill) ? 'ill' : par.length && par.every(x => RESID_PENSION_JOBS.has(x.jk)) ? 'pension' : '' };
};
const taProf = (p): Prof => ({ male: p.sex === 'M', age: p.age, bz: bianzhi(p.jk), noJob: !p.jk && p.age >= 24, house: !!p.house, rich: p.inc > placeInc() * RICH_K, q: p.q, rural: p.rural, home: p.home, only: !!p.only, burden: '' });
/** a 在 b 家眼里的每一条：[哪一条, 分数] */
function score(a: Prof, b: Prof): [string, number][] {
  const r: [string, number][] = [];
  if (a.bz) r.push(['bz', 1]);
  if (a.noJob) r.push(['seek', a.male ? -1.5 : -1]);
  if (a.house) r.push(['house', a.male ? 1 : 0.5]);
  else if (a.male && a.age >= 25) r.push(['nohouse', b.q >= 4 ? -1 : -0.5]);
  if (a.rich) r.push(['rich', 0.5]);
  const gap = a.q - b.q;
  if (gap <= -2) r.push(['poor', 0.5 * (gap + 1)]); else if (gap >= 1) r.push(['wealth', 0.3 * gap]);
  if (a.rural && !b.rural) r.push(['rural', -0.5]);
  if (a.home !== b.home) r.push(['far', -0.5]);
  if (a.only) r.push(['only', 0.3]);
  if (a.burden) r.push([a.burden, -0.5]);
  if (Math.abs(a.age - b.age) >= 6) r.push(['age', -0.5]);
  return r;
}
const involved = () => !S.school && S.age >= 22;
const HARD = new Set(['seek', 'poor']);
const hardOf = (ws: { k: string; v: number }[]) => ws.find(w => HARD.has(w.k) && w.v <= -0.5);
/** 一张表的结论：1 满意、0 没意见、-1 不太满意（有硬伤，或者总分 ≤ −1） */
const verdict = (ws: { k: string; v: number }[]) => { const f = ws.reduce((a, w) => a + w.v, 0); return hardOf(ws) || f <= -1 ? -1 : f >= 1 ? 1 : 0; };
/** 最在意的那一条：有硬伤先说硬伤 */
export const worstOf = <T extends { k: string; v: number }>(ws: T[]): T | undefined => hardOf(ws) as T || ws.filter(w => w.v < 0).sort((a, b) => a.v - b.v)[0];
type Why = { k: string; v: number; t: (subj: string) => string };
/** 对方家里看你：每一条配一句话（subj 是「张三家里」） */
export function theirWhys(p): Why[] {
  if (!involved()) return [];
  const jn = S.job && JOBS[S.job] ? JOBS[S.job].n : '', ag = Math.abs(p.age - S.age);
  const alt = <T,>(a: T[]) => a[(S.age + p.age) % a.length]; // 同样的条件换着说，不用随机数
  const T: Record<string, (x: string) => string> = {
    bz: alt([x => `${x}听说你是${jn}，有编制，挺满意。`, x => `${x}一听是${jn}，有编制，脸上就有了笑。`]),
    seek: x => `${x}问你在哪儿上班，你说还在找。`,
    house: alt([x => `${x}听说你在${S.house?.city}有房，挺满意。`, x => `${x}知道你在${S.house?.city}有自己的房子，放心了不少。`]),
    nohouse: alt([x => `${x}托人问了两次：你有没有房。`, x => `${x}第一句就问：在${S.loc.city}买房了没有？`]),
    rich: x => `听说你收入不错，${x}没什么好挑的。`,
    poor: x => `${x}条件好，话里话外嫌你家底薄。`,
    wealth: x => `${x}听说你家里条件不错，挺满意。`,
    rural: alt([x => `${x}听说你是农村出来的，有点犹豫。`, x => `${x}打听了你老家在哪儿，听说是村里的，没再往下问。`]),
    far: x => `${x}听说你老家在${PBY[S.home.p].n}，嫌远。`,
    only: x => `${x}听说你是独生子女，家里的心思都在你身上，挺放心。`,
    ill: x => `${x}听说你家里老人身体不好，有点犹豫。`,
    pension: alt([x => `${x}问起你爸妈有没有退休金，你说没有。`, x => `${x}算了算：你爸妈没有退休金，以后得靠你养。`]),
    age: x => `${x}嫌你们差了${ag}岁。`,
  };
  return score(meProf(), taProf(p)).map(([k, v]) => ({ k, v, t: T[k] }));
}
export const famPts = p => theirWhys(p).reduce((a, w) => a + w.v, 0);
/** 对方家里怎么看你（subj：「张三家里」）：最满意的一条和最在意的一条各说一句 */
export function theirView(p, subj = `${p.name}家里`): string | null {
  const ws = theirWhys(p).filter(w => Math.abs(w.v) >= 0.3); if (!ws.length) return null;
  const best = ws.reduce((a, b) => b.v > a.v ? b : a), worst = worstOf(ws) || best;
  const ta = p.sex === 'M' ? '他' : '她';
  if (best.v > 0 && worst.v < 0) return best.t(subj) + worst.t(`不过${ta}家里`);
  return (best.v > 0 ? best : worst).t(subj);
}
/** 你家里看对方：同一张表，你爸妈的口气 */
export function myWhys(p): { k: string; v: number; t: string }[] {
  if (!involved() || !(S.fam.mom.alive || S.fam.dad.alive)) return [];
  const ta = p.sex === 'M' ? '他' : '她', ag = Math.abs(p.age - S.age);
  const T: Record<string, string> = {
    bz: '有编制，稳当', seek: '还没工作', house: '自己有房，省心', nohouse: '还没买房', rich: '收入不错',
    poor: '家里条件差了点', wealth: '家里条件不错',
    rural: S.sex === 'M' ? '农村的，彩礼怕是不少' : `农村的，以后过年回${ta}家，你待得惯吗`,
    far: S.sex === 'F' ? `${PBY[p.home].n}的？嫁那么远，以后想回趟家都难` : '外地的？以后过年回谁家',
    only: '独生子女，家里的心思都在一个人身上', age: `${p.age > S.age ? '大' : '小'}了${ag}岁`,
  };
  return score(taProf(p), meProf()).map(([k, v]) => ({ k, v, t: T[k] }));
}
/** 你家里怎么看对方：好的、担心的各取最要紧的一条。par：1 满意、0 没意见、-1 不太满意 */
export function famView(p): { who: string | null; good: string | null; bad: string | null; par: number } {
  const who = S.fam.mom.alive ? '妈妈' : S.fam.dad.alive ? '爸爸' : null, ws = myWhys(p);
  if (!ws.length) return { who: involved() ? who : null, good: null, bad: null, par: 0 };
  const best = ws.reduce((a, b) => b.v > a.v ? b : a), worst = worstOf(ws);
  return { who, good: best.v > 0 ? best.t : null, bad: worst ? worst.t : null, par: verdict(ws) };
}
/** 「妈妈说：“……”」 */
export function famSay(p): string | null {
  const v = famView(p); if (!v.who) return null;
  const t = v.good && v.bad ? `${v.good}。就是${v.bad}。` : v.good ? `${v.good}。` : v.bad ? `${v.bad}。` : `人看着挺好。`;
  return `${v.who}说：“${t}”`;
}

// ===== 相亲：一次介绍两个 =====
// 一个条件好、聊不太来，一个合得来、条件一般：见哪一个，是真正的取舍
const condScore = p => p.q + (bianzhi(p.jk) ? 1.5 : 0) + (p.house ? 1 : 0);
function blindPair() {
  const a = makePartner('blind');
  S.cand = a; // 先放进来，第二个起名时避开（下面会重新排先后）
  const b = makePartner('blind');
  const [hi, lo] = condScore(a) + (a.inc > b.inc ? 0.5 : 0) >= condScore(b) + (b.inc > a.inc ? 0.5 : 0) ? [a, b] : [b, a];
  if (hi.q - lo.q < 2) { hi.q = Math.min(5, hi.q + 1); lo.q = Math.max(1, lo.q - 1); }
  const f = (hi.fit + lo.fit) / 2;
  hi.fit = clamp(f - 0.12, 0.05, 0.95); lo.fit = clamp(f + 0.12, 0.05, 0.95);
  // 先后随机，免得条件好的总排在前面
  [S.cand, S.cand2] = chance(0.5) ? [hi, lo] : [lo, hi];
}
/** 谁介绍的：爸妈在的是爸妈托人，不在了是亲戚或者同事 */
export const matchmaker = () => S.fam.mom.alive ? '妈妈' : S.fam.dad.alive ? '爸爸' : isWorking() ? '同事' : '亲戚';
/** 自动抉择（无界面的人生、你勾了自动抉择）时，条件好、家里满意的更容易选上 */
export const pickW = p => Math.max(0.1, (0.6 + p.fit * 2 + 0.25 * (p.q - 3) + (bianzhi(p.jk) ? 0.3 : 0) + (p.house ? 0.2 : 0)) * (1 + 0.2 * famView(p).par));

// 恋爱中的每一年：对象长一岁、毕业了找工作、收入更新（在第 12 个月月底，紧接着你自己长一岁）
function partnerYear(d) {
  d.age++;
  // 已经退休的（晚年认识的老伴，late.ts 的黄昏恋）没有工作，也不是还在读书：不写「毕业了，成了一名工厂工人」
  if (!d.jk && !d.retired && d.age >= d.startAge) {
    // 说好毕业后来找你的：到你现在的城市找工作
    const come = d.follow && d.city !== S.loc.city;
    if (come) d.city = S.loc.city;
    d.follow = 0; partnerJob(d);
    log(come ? `${d.name}毕业了，来${S.loc.city}找你，${becameJob(d)}。` : `${d.name}毕业了，${becameJob(d)}。`, 'ev');
  } else if (d.jk) d.inc = partnerInc(d);
}
// 双方的性格：敏感的人感情差一些、随和的人好一些（各算一次；性格相似度本身几乎不起作用，Dyrenforth 2010，所以不算「合不合」）
const ptz = (d: { pz?: PZ }, x: keyof PZ) => d.pz ? d.pz[x] : 0;
const loveP = d => -2 * (pz('n') + ptz(d, 'n')) + 1.5 * (pz('a') + ptz(d, 'a'));
// 每年靠拢 0.35、波动 7（估计），换算成每月；在一起满一年后，每年有一半的机会去见家长
const LOVE_K = approachPerMonth(0.35), LOVE_SD = sdPerMonth(7), PARENTS_P = perMonth(0.5);
// 感情淡了：感情掉到 LOVE_COLD 以下，先有苗头（时间线上写一句），过三个月还没好，停下来问你（抉择 cold）；
// 回到 LOVE_COLD + 5 以上算缓过来了。原来每个月掷骰子分手，人说没就没，现在分开要么是你选的，要么是苗头出来、你选了拖着以后 Ta 选的
export const LOVE_COLD = 40;
declare module './types' {
  interface Partner {
    coldAt?: number;  // 感情淡下来的苗头是哪个月出现的
    coldAsk?: number; // 上一次问你「感情淡了」是哪个月（两年内不再问）
    drag?: number;    // 你选了「就这么拖着」是哪个月：半年后还没缓过来，Ta 会先开口
    tpar?: number;    // 对方家里的态度：1 满意、0 没意见、-1 不太满意（见家长时定下）
    slowed?: number;  // 见家长时选了「先缓一缓」是哪个月（一年以后再见）
    slowN?: number;   // 和这个人缓过几回（抉择 parents：问两回以后接着缓着，不再问）
    parQ?: string;    // 上一次为见家长停下来问你时，两家的态度（「你家/Ta 家」）：没变的不再问
    wf?: string;      // 结婚的事，你说要等什么：grad 毕业、job 工作稳定、house 买了房、think 还没想好
    wAt?: number;     // 说「再等等」是哪个月
    w0?: number;      // 第一次说「再等等」是哪个月（Ta 等了多久）
    apart?: number;   // 婚后两地分居是哪个月开始的（抉择 wedMove）
    wedHow?: string;  // 婚礼怎么办的：farm 老家流水席、hotel 酒店、trip 旅行结婚、none 没办（五十岁以后再婚）
    bride?: number;   // 彩礼的行情（按女方老家，认识时定下）
    wq?: WedMark;     // 上一次停下来问你结婚的事时的处境（抉择 marry 的 quiet）
    wo?: Record<string, number>; // 为哪几种处境停下来问过结婚的事（content/decisions.ts 的 wedOccs：同一种处境只问一回）
    wn?: number;      // 和这个人停下来谈过几回结婚（问满三回以后，只有大的变化才再问）
    ldrAt?: number;   // 上一次问你「异地」是哪个月
    wedM?: number;    // 结婚是出生后第几个月（family.ts 的 babyP：头胎从结婚半年以后问）
  }
}
// ===== 谈婚论嫁的条件 =====
// 抉择 marry 和「行动」里的求婚（plans/wed.ts）共用。确定的，不消耗随机数、不改状态：界面上也会算
/** 法定婚龄（《民法典》第1047条，男不早于22周岁、女不早于20周岁），双方都要到 */
export const wedAgeOK = p => (S.sex === 'M' ? S.age : p.age) >= 22 && (S.sex === 'M' ? p.age : S.age) >= 20;
/** 彩礼、对方家里要不要婚房、Ta 等了几年、等不等得下去。
 *  要不要婚房看两家的条件表：你是男方、Ta 家里条件好（「没房」那一条扣满一分），或者见家长时就不太满意的，坚持要房；
 *  Ta 自己有房的不用再买（婚后住 Ta 那套）。被拒过一次的（wh = 2）还是要；同一个对象只定一次，调用的人把 wh 记回去 */
export function wedTerms(p) {
  const amt = S.age >= 50 ? 0 : p.bride ?? 38600; // 五十岁以后再婚：不讲彩礼
  const wh = p.wh === 2 ? 2 : S.sex === 'M' && !p.house && (p.tpar < 0 || theirWhys(p).some(w => w.k === 'nohouse' && w.v <= -1)) ? 1 : 0;
  const wantHouse = !!wh && !S.house;
  // 被拒过一次、这次还是没房：感情不错的松口，不然就散了
  const relent = p.love >= 58;
  const waited = p.w0 != null ? Math.floor((nowM() - p.w0) / 12) : 0;
  // Ta 等不下去了：到了年纪（女方 28、男方 30），又等了两年以上。五十岁以后的黄昏恋不算：搭伙过日子、不领证，本来就是一种过法
  const restless = S.age < 50 && p.age >= (p.sex === 'F' ? 28 : 30) && waited >= 2;
  return { amt, wh, wantHouse, relent, waited, restless };
}
/** 停下来问你结婚的事时的处境：met 你说要等的那件事到了（毕业了、工作满一年、买了房）；house 有房了；
 *  push Ta 等不下去了；late 等的那件事一直没等到（「还没想好」过了一年半，别的三年）。这些从无到有，才再问（抉择 marry 的 quiet）。
 *  late 是给不知道「行动」里能求婚的玩家的：说了「等买了房再说」却一直没买，原来就再也不问了，Ta 在一旁等着等着就走了 */
export type WedMark = { met: boolean; house: boolean; push: boolean; late?: boolean; at?: number }; // at：问你的那个月
export const WAIT_LATE_M = { think: 18, grad: 36, job: 36, house: 36 };
export function wedMark(p, restless: boolean): WedMark {
  const m = p.wAt != null ? nowM() - p.wAt : 0;
  const met = p.wf === 'grad' ? !S.school && !!p.jk : p.wf === 'job' ? isWorking() && m >= 12 : p.wf === 'house' ? !!S.house : false;
  return { met, house: !!S.house, push: restless, late: !!p.wf && !met && m >= (WAIT_LATE_M[p.wf] ?? 36) };
}
// ===== 感情线 =====
// 每一段感情、每一个没选的人都记下来（S.loves）：回响事件（echoes.ts）接着用，结局页列成一条感情线。
// kind：love 在一起过、missed 没选的（相亲时选了另一个，或者很投缘却没追）。why：怎么分开的（WHY_N）
// mar：分开以后听说 Ta 结了婚是几岁（回响 exWed 记，后面「Ta 也是一个人」要接着写「离了婚」）
export interface Love { name: string; sex: 'M' | 'F'; at: number; how: string; kind: 'love' | 'missed'; end?: number; why?: string; wed?: number; div?: number; died?: number; with?: string; mar?: number }
declare module './types' { interface Life { loves?: Love[] } }
export const WHY_N = { parents: '家里不同意', ldr: '异地', cold: '感情淡了', wait: '等不下去了', house: '没有婚房', no: '没走到结婚' };
export function noteLove(p, kind: 'love' | 'missed' = 'love', withName?: string) {
  const l = (S.loves ||= []);
  if (l.length < 16) l.push({ name: p.name, sex: p.sex, at: S.age, how: p.how, kind, ...(withName ? { with: withName } : {}) });
}
/** 和这个人的那一段（还没结束的那段） */
export const loveOf = (p): Love | undefined => (S.loves || []).slice().reverse().find(x => x.kind === 'love' && x.name === p.name);
/** 在一起几年了：从说「在一起」那年算（loveOf 的 at）。metAt 是认识的那一年，常常早一年：
 *  原来 25 岁在一起、33 岁分手写「在一起9年」。婚恋的规则（满一年才谈婚论嫁）照旧看 metAt */
export const togYrs = (p): number => S.age - (loveOf(p)?.at ?? p.metAt);
// ===== 在一起、结婚、分手：换着说 =====
// 一辈子会碰上好几次，按怎么认识的（同学、同事、相亲、重新联系上）各备几种说法，用 vary 轮着用（见 AGENTS.md「不重复」）
const howK = p => ['school', 'work', 'blind', 'reunion'].includes(p.how) ? p.how : 'etc';
/** 在一起了（抉择 romance） */
export function togetherLine(p) {
  const n = p.name, ta = p.sex === 'M' ? '他' : '她', k = howK(p);
  const T = {
    school: [`你和${n}在一起了。晚上下了课，你们绕着操场走了一圈又一圈。`, `${n}答应了。从那以后，食堂里你们总坐同一张桌子。`, `你和${n}在一起了。图书馆里，${ta}总给你占着旁边的座位。`],
    work: [`你和${n}在一起了。在公司里还装作不熟，下了班才一起走。`, `下班后约着吃了几次饭，你和${n}在一起了。没过多久，同事们都知道了。`, `你和${n}在一起了。午休的时候，两个人总是“碰巧”去同一家店。`],
    blind: [`又见了几次，两个人都觉得合适，你和${n}正式处起了对象。`, `你和${n}处起了对象。${matchmaker()}打电话来问，你说“还行”，声音里带着笑。`, `见到第三面，${n}说：“那我们就先处着？”你说好。`],
    reunion: [`兜兜转转这么多年，你和${n}还是走到了一起。`, `那么多年没见，再见面却像从没分开过。你和${n}在一起了。`],
    etc: [`你和${n}在一起了。`, `${n}答应了。那天晚上你翻来覆去，很久都没睡着。`, `第三次约会的时候，你们牵了手。你和${n}在一起了。`, `你和${n}在一起了。手机里置顶的聊天，从此只有一个。`,
      `你和${n}在一起了。第一次正式约会是在${S.loc.city}的一家火锅店，你紧张得把蘸料碗碰翻了。`, `看完电影出来下雨了，${n}把伞往你这边偏了偏。那天晚上，你们在一起了。`],
  };
  T.school.push(`你和${n}在一起了。期末考试那几天，你们每天在${S.loc.city}最便宜的那家奶茶店里复习到关门。`);
  T.work.push(`你和${n}在一起了。年会上抽奖，你们俩一个抽了个保温杯，一个抽了个电饭煲，同事起哄说正好凑一个家。`);
  T.blind.push(`你和${n}处起了对象。第二回见面，${ta}带了自己做的点心，说是第一次做，不好吃别勉强。你吃完了。`);
  const t = vary('together.' + k, T[k]);
  if (k === 'work' && t.includes('同事')) p.open = 1;
  return t;
}
/** 结婚了（抉择 marry）：婚礼、彩礼在后面接着写 */
export function wedLine(p) {
  const n = p.name, k = howK(p), yrs = togYrs(p), yt = yrs ? `${yrs}年` : '不到一年';
  const T = {
    school: [`从学校里一路走过来，你和${n}结婚了。`, `在一起${yt}，从学生时代走到了今天：你和${n}结婚了。`],
    work: [`你和${n}结婚了。请帖发到公司那天，同事们说早就在等这杯喜酒了。`, `你和${n}结婚了。两个人的婚假是一起请的，领导签字的时候笑了半天。`],
    blind: [`相亲认识的${n}，成了你的${p.sex === 'M' ? '丈夫' : '妻子'}。`, `从相亲那天算起${yt}，你和${n}结婚了。`],
    reunion: [`兜了一大圈，你和${n}还是结婚了。`, `当年没能在一起的人，这次成了一家人：你和${n}结婚了。`],
    etc: [`你和${n}结婚了。`, `你和${n}领了证。红本本上的照片，两个人都笑得有点僵。`, `你和${n}结婚了。领证那天，民政局门口排了一上午的队。`, `你和${n}结婚了。领证那天是在${S.loc.city}，出了民政局，你们在门口的台阶上坐了一会儿，谁也没说话，就是笑。`],
  };
  T.school.push(`你和${n}结婚了。婚礼上，大学室友念了一段你们当年的聊天记录，全场都笑了。`);
  T.blind.push(`你和${n}结婚了。当年的介绍人坐在主桌，逢人就说：「我就知道他们俩能成。」`);
  // 「保密工作做得最好」只给在公司里一直瞒着的：在一起那年同事们就都知道了的（p.open），婚礼上不这么说
  if (k === 'work') return varyOk('wed.work', [...T.work, [!p.open, `你和${n}结婚了。领导当了证婚人，说你们俩是全公司保密工作做得最好的。`]]) as string;
  return vary('wed.' + k, T[k]);
}
/** 分开：时间线上写一句。why：前因（可以是空的）；k：怎么分开的（WHY_N） */
export function breakUp(d, why: string, h = -5, k = '') {
  const e = loveOf(d); if (e) { e.end = S.age; e.why = k; }
  const yrs = togYrs(d), near = d.city === S.loc.city, w = why.includes(d.name) ? '你们' : `你和${d.name}`; // 前因里已经提到名字的，不再重复
  // 家里拦着分的（parents），介绍人心里有数，不再来问
  // 分开以后的那一句：用到哪个才算哪个（同事、相亲分开过不止一回的，第二回换个说法）
  const tail = ({ school: () => '一起上过的课、一起排过的食堂窗口，后来想起来都隔得很远。',
    work: () => near && isWorking() && d.jk ? vary('breakWork', ['第二天在公司碰见，两个人都低头看手机。', '之后在公司碰见，你们都绕着走。', '没过多久，有一个人调了部门，在食堂也很少碰见了。']) : '',
    blind: () => k === 'parents' ? '' : nth('breakBlind') === 1 ? `${matchmaker()}打电话来问怎么回事，你没多说。` : `${matchmaker()}又打电话来，叹了口气说：「下回我再帮你留意。」`,
    reunion: () => '兜兜转转又走到一起，最后还是没成。', etc: () => '' } as Record<string, () => string>)[howK(d)]();
  S.fam.dating = null; eff({ h });
  log(`${why}${vary('breakUp', [`${w}分手了。`, `${w}还是分开了。`, `${w}走到了头。`])}在一起${yrs ? yrs + '年' : '不到一年'}。${tail}`, 'bad');
}
/** 把一个抉择排在稍后（同一个月里）。快到年底的就排在当下：不能排到现在之前，不然真实游玩时马上弹出、重放时却停在它前面（content/echoes.ts 的 soon 同样） */
export function soon(id: string) {
  if (S.queue.some(e => e.type === 'dec' && e.id === id)) return;
  const at = S.t + 0.005 <= 0.999 ? S.t + 0.005 : S.t;
  let i = S.queue.length; while (i > 0 && S.queue[i - 1].at > at) i--;
  S.queue.splice(i, 0, { at, type: 'dec', id });
}
const COLD_SIGN = {
  ldr: ['异地以后，一周打不了两次电话，打了也不知道说什么。', '你们约好的视频，又有一次谁都没想起来。', '对方发来的消息，你隔了半天才回。回完了，对话框里就再没有动静。', '说好的那张回程票，退了又买，买了又退，最后还是没去成。'],
  near: ['最近总是吵架，吵完谁也不先低头。', '一起吃饭的时候，两个人各看各的手机。', '周末各过各的，好几天没说上话。'],
};
// 恋爱中的每个月：感情向一个目标值靠拢（合不合得来、花多少时间、是不是异地）；满一年去见家长；感情淡了先有苗头，再问你
export function loveStep(d) {
  const ldr = d.city !== S.loc.city;
  const T = 48 + 32 * d.fit + 10 * slotW('love') - 5 * slotW('work') + (ldr ? -12 : 0) + (S.st.h - 55) * 0.2 + loveP(d);
  d.love = clamp(d.love + (T - d.love) * LOVE_K + gauss(0, LOVE_SD), 0, 100);
  const yrs = S.age - d.metAt, m = nowM();
  if (yrs >= 1 && !d.metParents && (d.slowed == null || m - d.slowed >= 12) && chance(PARENTS_P)) { meetParents(d); return; }
  if (d.love >= LOVE_COLD + 5) { d.coldAt = d.drag = undefined; return; }
  if (d.love >= LOVE_COLD) return;
  if (d.coldAt == null) { d.coldAt = m; log(vary(ldr ? 'coldLdr' : 'coldNear', COLD_SIGN[ldr ? 'ldr' : 'near']), 'ev'); return; }
  // 选了拖着，半年还没缓过来：Ta 先开口
  if (d.drag != null && m - d.drag >= 6) { breakUp(d, ldr ? `${d.name}在电话里说，这样下去没意思。` : `${d.name}说，这样拖着对谁都不好。`, -6, ldr ? 'ldr' : 'cold'); return; }
  if (d.drag == null && m - d.coldAt >= 3 && (d.coldAsk == null || m - d.coldAsk >= 24)) { d.coldAsk = m; soon('cold'); }
}
// 见家长：两家都没意见的，写一句就过去了；有一边不同意的，停下来问你（抉择 parents）。
// 对方家里满不满意就是上面那张条件表的结论（verdict）
export const theirPar = p => verdict(theirWhys(p));
// 先缓过一阵的，不同意的那一边每一边各有一半松口（估计）；抉择 parents 的「先缓一缓」上画成几率
export const SLOW_RELENT = 0.5;
function meetParents(d) {
  if (d.slowed != null) { if (d.par < 0 && chance(SLOW_RELENT)) d.par = 0; if (d.tpar < 0 && chance(SLOW_RELENT)) d.tpar = 0; }
  else { d.par = famView(d).par; d.tpar = theirPar(d); }
  d.metParents = 1;
  if (d.par < 0 || d.tpar < 0) { soon('parents'); return; }
  // 谈过不止一个的：第二回上门起换个说法
  const again = nth('meetParents') > 1;
  // 还在读书的，人家问的是学什么、以后去哪儿，还问不到工作和房子
  const asks = S.school ? '问了问你学的什么、毕业以后打算去哪儿' : '问了问你的工作和房子';
  log(S.sex === 'M' ? (again ? vary('meetAgain', [`又一次上门见家长。这回你知道该提什么了：两瓶酒、一箱水果。${d.name}的爸妈${d.q >= 4 ? '客客气气，' + asks : '张罗了一桌菜'}。`,
      `跟着${d.name}回家见父母。你在楼下转了两圈才敢上去，进门以后才发现，他们比你还紧张。`, `去${d.name}家吃饭。${d.name}的妈妈一直给你夹菜，${d.name}的爸爸一直在问你家里的情况。`])
    : `第一次去${d.name}家见家长，${seedSay('meetGift', ['提了两大袋礼物', '提了两瓶酒、一箱水果', `提了一盒${S.home.city}的特产`, '在楼下的超市里转了三圈，最后买了一个果篮'])}。${d.q >= 4 ? `对方爸妈话不多，${asks}。` : seedSay('meetMeal', ['对方爸妈留你吃了顿饭，一直往你碗里夹菜。', '对方爸妈做了一大桌菜，你吃撑了，还是又添了一碗饭。', `${d.name}的爸爸非要跟你喝两杯，你喝到第三杯，脸红到了脖子根。`])}`) : meetMyParents(d, again), 'ev');
}
// 女方带男朋友回家见父母：父母不在了的，带他去看看父母；还有一方在世的，见那一位
function meetMyParents(d, again = false) {
  const { mom, dad } = S.fam;
  if (!mom.alive && !dad.alive) return `你带${d.name}回了一趟老家，去给爸妈上了坟。回来的路上，他一直握着你的手。`;
  const who = mom.alive && dad.alive ? '你爸妈' : mom.alive ? '你妈妈' : '你爸爸';
  const ask = mom.alive ? '妈妈' : '爸爸';
  if (again) return vary('meetMineAgain', [`又带了一个人回家。${ask}这回没多问，只是做了一桌子菜，饭桌上一直给${d.name}夹菜。`, `${d.name}第一次来家里。${ask}把你拉进厨房，小声说：「这个看着比上一个靠谱。」`]);
  return `${d.name}第一次来家里见${who}。${S.q <= 2 ? `${ask}私下问你：“他家里条件怎么样？”` : `${mom.alive && dad.alive ? '爸妈' : ask}挺满意，说小伙子看着踏实。`}`;
}
// 你搬去别的城市时：还在读书的走不开，说好毕业后过来（毕业时见 partnerYear）；已经工作的，问你怎么办（抉择 ldr）
export function loveMove() {
  const d = S.fam.dating; if (!d || d.city === S.loc.city) return;
  if (!d.jk) { const again = d.follow === 1; d.follow = 1; log(again ? `你又搬去了${S.loc.city}。${d.name}还没毕业，说好的还作数：毕业了就过来。` : `你去了${S.loc.city}。${d.name}还在读书，说好毕业以后就过来找你。`, 'ev'); return; }
  d.follow = 0; soon('ldr');
}
// 彩礼：各省调查/报道的区间（见 DATA.md，可信度多为中低）；没有数据的省份用农村调查均值 3.86 万
export const brideAmt = pid => { const b = PBY[pid].bride; return b ? Math.round((b[0] + (b[1] - b[0]) * rnd()) / 1e3) * 1e3 : 38600; };

// ===== 婚后 =====
// 婚后的感情也会变：向一个目标值慢慢靠拢（比谈恋爱时慢）。合得来、时间放在家人上的好；工作占得多、孩子不满一岁、手头紧的差（估计）。
// 淡了先有苗头（时间线上一句），半年还没缓过来，婚姻就出了问题（p.crisis：三个月后问你，抉择 split）。
// 另外还有说不清的变故（events.ts 的 marCrisis，按 divorceRisk）：感情越差越容易碰上
// WED_T0 和 events.ts 的 DIV_BASE 一起校准：婚后任何时候约 1% 的夫妻感情淡了，活到 60 岁离过婚的约 10%
const WED_T0 = 45, WED_K = approachPerMonth(0.2), WED_SD = sdPerMonth(6), APART_END = perMonth(0.25);
/** 婚姻出问题时时间线上的那一句（marCrisis 也用） */
// 「说加班」只说给还在上班的那一位（原来 73 岁退休了的老伴也「越来越晚回家，说加班」）
export const crisisLine = p => vary('crisis', [`你和${p.name}已经分房睡了大半年，谁也没提。`, `吵架的时候，${p.name}第一次说出了“离婚”两个字。`, '一家人吃饭，只听得见碗筷的声音。', p.jk && !p.retired ? `${p.name}越来越晚回家，问起来就说加班。` : `${p.name}整天往外跑，问去哪儿了，就说「出去转转」。`]);
export function marriedStep(p) {
  const baby = S.fam.kids.some(k => k.alive && k.age < 1), broke = liquidBalance() < 0 || (S.debt || 0) > 0;
  const apart = p.city !== S.loc.city;
  const T = WED_T0 + 30 * p.fit + 6 * slotW('family') - 4 * slotW('work') - (baby ? 6 : 0) - (broke ? 5 : 0) - (apart ? 10 : 0) + (S.st.h - 75) * 0.2 + loveP(p);
  const v = p.love ?? 63;
  p.love = clamp(v + (T - v) * WED_K + gauss(0, WED_SD), 0, 100);
  // 两地分居：退休了就过来；分居两年以后，每年约四分之一的可能 Ta 调到你这边（估计）
  // 回老家陪着孩子的（content/kids.ts 的 Partner.care）：说好陪到孩子中考、高考，这期间不过来
  if (apart && !(p.care != null && nowM() < p.care) && (p.retired || p.apart != null && nowM() - p.apart >= 24 && chance(APART_END))) {
    p.city = S.loc.city; p.apart = undefined;
    if (p.jk && !p.retired) partnerJob(p);
    log(p.retired ? `${p.name}退休了，搬来${S.loc.city}和你一起住。两地分居的日子总算到头了。` : `${p.name}在${S.loc.city}找到了工作，搬了过来。两地分居的日子总算到头了。`, 'good');
  }
  if (p.crisis != null) return;
  const m = nowM();
  if (p.love >= LOVE_COLD + 5) { p.coldAt = undefined; return; }
  if (p.love >= LOVE_COLD) return;
  if (p.coldAt == null) {
    p.coldAt = m;
    log(vary('coldWed', [`结婚这些年，你和${p.name}的话越来越少，饭桌上各看各的手机。`, `${p.name}说你心里只有${S.job && isWorking() ? '工作' : '自己'}。你没接话。`, '为了一点小事吵起来，翻出了好几年前的旧账。', `${p.name}的生日，你到了晚上才想起来。${p.sex === 'M' ? '他' : '她'}什么也没说，第二天也没说。`, '两个人很久没有一起出过门了，周末一个在客厅，一个在卧室。']), 'ev');
    return;
  }
  if (m - p.coldAt >= 6) { p.crisis = m; p.coldAt = undefined; eff({ h: -4 }); log(crisisLine(p), 'bad'); }
}

// ===== 每个月月底 =====
/** 单身的：这个月会不会认识人；恋爱中的：感情变化、见家长、分手（第 12 个月月底对象还长一岁）；结了婚的：婚后的感情 */
export function loveMonth(m: number) {
  // 刚分开（分手、离婚、丧偶）：从这个月算起，隔一段时间才会遇见下一个人
  const has = S.fam.dating || S.fam.married ? 1 : 0;
  if (S.flags.coupled && !has) { S.flags.lastMeet = nowM(); S.flags.meetGap = MEET_GAP_SPLIT; }
  S.flags.coupled = has || undefined;
  if (S.cand) {
    // 认识了还没决定（抉择排在下个月）。万一抉择不在队列里了（比如这个月被清掉），补排进下个月，免得一直卡在「还没决定」
    if (!S.queue.some(e => e.type === 'dec' && e.id === 'romance')) queueRomance(m);
  } else meetMonth(m);
  const pt = S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
  if (pt) marriedStep(pt);
  const d = S.fam.dating; if (!d) return;
  if (m === MONTHS - 1) partnerYear(d);
  loveStep(d);
}
