// 回看这一生（结局页用）：一段小传、几个人生标签、人生大事、走过的岔路口。只读，不碰随机数。
import type { Fork, Life, LogEntry } from './types';
import { EDU_LV } from './education';
import { CAUSE } from './mortality';
import { BIG, PBY } from './data';
import { JOBS, RESID_LOW, mainJob, mainWork } from './career';
import { orgName } from './org';
import { mjStuck } from './content/major';
import { wan } from './format';
import { FOCUS } from './focus';
import { FY, PAL_KEPT, PAL_LIFE } from './content/echoes';
import { MEET_HOW } from './romance';
import { demolMoment } from './demol';

// ===== 人生标签 =====
// r：有多少见。按无界面人生里的出现率定（npm run calib -- tags）：不到 3% 是罕见（3），3%–12% 少见（2），其余常见（1）。
// 太常见的稀有标签改条件让它名副其实（黄昏恋要六十岁以后），不只是改 r。千万家财原来要两千万才压到少见：钱攒得太容易了，
// 生活开销跟着收入涨以后（budget.ts）回到一千万，是罕见的
// 标签收集在浏览器里（game/storage.ts 的 PastLife.tags），首页和结局页显示收集了几种
// fill：补位的；x：出身和后来的反差（全是常见标签的一生补的那一个从这里挑）；sup：有了它，就不再给那一个（「两代留守」不再另给「留守儿童」）
export interface Tag { k: string; n: string; d: string; r: 1 | 2 | 3; fill?: 1; x?: 1; sup?: string }
const kidsOf = (L: Life) => L.fam.kids.filter(k => k.alive || k.age >= 18);
const hasJob = (L: Life, j: string) => L.jobs.some(x => x.job === j);
const bigCityLife = (L: Life) => L.places.some(c => BIG[c]);
const loveName = (L: Life) => L.fam.partner?.name;
/** 在大城市工作了几年（一线和新一线，data.ts 的 BIG）：从这份工作到下一份、到退休或者现在 */
const bigYears = (L: Life) => L.jobs.reduce((t, j, i) => t + (BIG[j.city] && JOBS[j.job]?.m > 0 ? Math.max(0, Math.min(L.jobs[i + 1]?.age ?? 99, L.death?.age ?? L.age, 65) - j.age) : 0), 0);
const MANUAL_JOB = new Set(['factory', 'migrant', 'build', 'rider']);
export const TAGS: [Tag, (L: Life) => boolean][] = [
  [{ k: 'lb', n: '留守儿童', d: '小时候爸妈在外打工', r: 2 }, L => !!L.flags.lb],
  [{ k: 'mig', n: '随迁子女', d: '跟着打工的爸妈在城里长大', r: 2 }, L => !!L.flags.mig],
  [{ k: 'home', n: '没离开过家乡', d: '一辈子生活在出生的地方', r: 1 }, L => L.places.length === 1 && !L.flags.mig && !L.flags.abroad],
  [{ k: 'drift', n: '漂泊', d: '在四座以上的城市生活过', r: 1 }, L => L.places.length >= 4],
  [{ k: 'bigcity', n: '大城市的异乡人', d: '从农村走到了一线城市', r: 1 }, L => L.rural && bigCityLife(L)],
  [{ k: 'tiku', n: '小镇做题家', d: '从农村或县城考进了 985、211', r: 2 }, L => (L.rural || L.home.kind === 'city') && (L.flags.tier === 'top' || L.flags.tier === '211')],
  [{ k: 'top', n: '名校生', d: '读了 985', r: 3 }, L => L.flags.tier === 'top'],
  [{ k: 'redo', n: '复读过', d: '又考了一次', r: 2 }, L => !!L.flags.zkRedo || L.done.dec_slip != null],
  [{ k: 'early-work', n: '早早出来打工', d: '初中毕业就去工作了', r: 2 }, L => L.edu <= 2 && L.jobs.length > 0],
  [{ k: 'civil', n: '铁饭碗', d: '考上了公务员', r: 2 }, L => hasJob(L, 'civil')],
  [{ k: 'boss', n: '当过老板', d: '自己干过一番事', r: 2 }, L => hasJob(L, 'boss')],
  [{ k: 'boom', n: '赌赢了', d: '跟着发小创业，做成了', r: 3 }, L => L.ppl?.pal?.venture === 'boom' && L.done.dec_venture != null && L.flags.ventureNo == null],
  [{ k: 'bust', n: '赌输了', d: '跟着发小创业，赔光了', r: 3 }, L => L.ppl?.pal?.venture === 'bust' && L.done.dec_venture != null && L.flags.ventureNo == null],
  [{ k: 'missed', n: '错过的那班车', d: '没跟发小去，后来那家公司做成了', r: 3 }, L => L.ppl?.pal?.venture === 'boom' && L.flags.ventureNo != null],
  [{ k: 'demol', n: '拆二代', d: '家里的老房子拆迁了', r: 2 }, L => L.flags.demol != null],
  [{ k: 'rich', n: '千万家财', d: '存款最多时超过一千万', r: 3 }, L => L.stats.maxMoney >= 1e7],
  [{ k: 'debt', n: '带着债走', d: '离开时还欠着钱', r: 3 }, L => (L.debt || 0) > L.money + 1e4],
  [{ k: 'firstlove', n: '和初恋走到了一起', d: '少年时喜欢的那个人，后来成了伴侣', r: 2 }, L => !!L.ppl?.crush && loveName(L) === L.ppl.crush.name],
  // 早早没了的、闹翻过的发小不算（echoes.ts 的 palFate）
  [{ k: 'pal', n: '一辈子的朋友', d: '和发小的交情一直没断', r: 1 }, L => !!L.ppl?.pal && L.ppl.pal.close >= PAL_LIFE && L.ppl.pal.fate !== 'early' && L.ppl.pal.fell == null],
  [{ k: 'nowed', n: '自己选的路', d: '决定不结婚，一个人过了这一辈子', r: 2 }, L => !L.fam.partner && L.flags.divorced == null && L.flags.soloAt != null && L.age >= 40],
  [{ k: 'solo', n: '一个人过', d: '一辈子没有结婚', r: 3 }, L => !L.fam.partner && L.flags.divorced == null && L.flags.soloAt == null && L.age >= 40],
  [{ k: 'divorce', n: '离过婚', d: '', r: 2 }, L => L.flags.divorced != null],
  [{ k: 'late', n: '黄昏恋', d: '六十岁以后又结了婚', r: 2 }, L => (L.fam.partner?.marriedAt ?? 0) >= 60],
  [{ k: 'widow', n: '送走了老伴', d: '', r: 1 }, L => !!L.fam.partner && !L.fam.partner.alive],
  [{ k: 'nokid', n: '没有孩子', d: '结了婚，没有孩子', r: 2 }, L => (L.fam.partner != null || L.flags.divorced != null) && L.fam.kids.length === 0 && L.age >= 45],
  [{ k: 'manykid', n: '儿孙满堂', d: '有三个以上的孩子', r: 3 }, L => kidsOf(L).length >= 3],
  [{ k: 'survivor', n: '挺过了大病', d: '', r: 1 }, L => !!L.flags.survivor],
  [{ k: 'work', n: '工作狂', d: '一辈子的时间大多给了工作', r: 3 }, L => (L.fy?.work || 0) >= FY.work],
  [{ k: 'family', n: '顾家', d: '一辈子的时间大多给了家人', r: 3 }, L => (L.fy?.family || 0) >= FY.family],
  [{ k: 'hobby', n: '活出了自己', d: '几十年没放下自己的爱好', r: 3 }, L => (L.fy?.hobby || 0) >= FY.hobby],
  [{ k: 'health', n: '养生达人', d: '几十年早睡早起、跑步散步', r: 3 }, L => (L.fy?.sport || 0) + (L.fy?.rest || 0) >= FY.health],
  [{ k: 'friends', n: '朋友遍天下', d: '一辈子的时间大多给了朋友', r: 3 }, L => (L.fy?.friends || 0) >= FY.friends],
  [{ k: 'long', n: '长寿', d: '活过了九十岁', r: 1 }, L => !!L.death && L.death.age >= 90],
  [{ k: 'cent', n: '百岁老人', d: '活过了一百岁', r: 3 }, L => !!L.death && L.death.age >= 100],
  [{ k: 'short', n: '走得太早', d: '没活到四十五岁', r: 2 }, L => !!L.death && L.death.age < 45],
  // 补位的标签（fill）：上面的标签凑不够三个的一生，从出身和后来的反差里找一两个具体的（富家子弟进了厂、穷人家的孩子攒下了几百万）。
  // 只在不够三个（或者凑够了、可全是常见的）时才给，所以出现率比条件本身低
  [{ k: 'richfac', n: '富家子弟进了厂', d: '家境优渥，后来进厂、上工地打工', r: 2, fill: 1, x: 1 }, L => L.q >= 4 && ['factory', 'migrant', 'build', 'skilled'].includes(mainWork(L).job)],
  [{ k: 'selfmade', n: '白手起家', d: '家里穷，后来攒下了几百万', r: 3, fill: 1, x: 1 }, L => L.q <= 2 && L.stats.maxMoney >= 3e6],
  [{ k: 'fallen', n: '家道中落', d: '家境优渥，自己却一直没攒下钱', r: 3, fill: 1, x: 1 }, L => L.q >= 4 && L.stats.maxMoney < 3e5 && L.age >= 40],
  [{ k: 'villuni', n: '村里的大学生', d: '从农村考出来，读了本科', r: 2, fill: 1, x: 1 }, L => L.rural && L.edu >= 6],
  // 出身和后来的反差（原来十局里四局都是「一辈子的朋友」，读不出这一生和别的一生有什么不一样）
  [{ k: 'nohouse', n: '没在大城市买上房', d: '从农村出来，在大城市干了十年以上，房子一直没买上', r: 3, fill: 1, x: 1 }, L => L.rural && bigYears(L) >= 10 && !(L.house && BIG[L.house.city])],
  [{ k: 'twolb', n: '两代留守', d: '小时候是留守儿童，后来自己的孩子也在老家长大', r: 3, sup: 'lb' }, L => !!L.flags.lb && L.fam.kids.some(k => (k.awayY || 0) >= 3)],
  [{ k: 'migroot', n: '在城里扎了根', d: '跟着打工的爸妈进城长大，后来在城里买了房', r: 3, sup: 'mig' }, L => !!L.flags.mig && !!L.house && L.house.city !== L.home.city],
  [{ k: 'unifac', n: '大学生进了厂', d: '读了大学，做得最久的是进厂、上工地、送外卖', r: 3, fill: 1, x: 1 }, L => L.edu >= 5 && MANUAL_JOB.has(mainWork(L).job)],
  [{ k: 'poortop', n: '穷人家的名校生', d: '家里穷，考进了 985、211', r: 3, sup: 'tiku' }, L => L.q <= 2 && (L.flags.tier === 'top' || L.flags.tier === '211')],
  [{ k: 'careback', n: '回到了爸妈身边', d: '在外面多年，辞了工作回老家照顾爸妈', r: 2, fill: 1, x: 1 }, L => !!careBack(L)],
  [{ k: 'back', n: '落叶归根', d: '在外面漂了多年，最后回到了家乡', r: 1, fill: 1 }, L => !!L.death && L.places.length >= 2 && L.loc?.city === L.home.city],
  // 真的没换过单位：一辈子只有一段有工资的工作（同一行换了三家公司、被裁了两回的，原来也算「一辈子一份工作」）
  [{ k: 'onejob', n: '一辈子一份工作', d: '一个单位干到了退休，二十五年以上', r: 2, fill: 1 }, L => { const js = L.jobs.filter(j => JOBS[j.job]?.m > 0); return js.length === 1 && L.age >= 50 && (L.docs || []).some(d => d.k === 'retire' && d.a - js[0].age >= 25); }],
  [{ k: 'earlywed', n: '早早成了家', d: '二十二岁以前就结了婚', r: 2, fill: 1 }, L => (firstWedAt(L) ?? 99) <= 22],
  [{ k: 'latewed', n: '四十岁才成家', d: '四十岁以后才结婚', r: 3, fill: 1 }, L => { const a = firstWedAt(L); return a != null && a >= 40 && a < 60; }],
  [{ k: 'latekid', n: '四十岁才有孩子', d: '四十岁以后才有了第一个孩子', r: 3, fill: 1 }, L => L.fam.kids.length > 0 && Math.min(...L.fam.kids.map(k => k.bornAt)) >= 40],
  // 按这一生的那条线（小传里的 storyThreads、时刻）：原来十局里有一局只拿到一个「没离开过家乡」，九年感情分手又重逢、救过人、两回被裁都没有标签
  [{ k: 'reunion', n: '破镜重圆', d: '分了手的那个人，多年以后又走到了一起', r: 3 }, L => (L.loves || []).some(l => l.kind === 'love' && l.how === 'reunion' && l.end == null && l.div == null && L.loves.some(x => x !== l && x.kind === 'love' && x.name === l.name && x.at < l.at))],
  [{ k: 'lbdad', n: '留守的爸爸', d: '孩子送回了老家，在老家长大', r: 2 }, L => L.sex === 'M' && !L.flags.lb && kidsAway(L)],
  [{ k: 'lbmom', n: '留守的妈妈', d: '孩子送回了老家，在老家长大', r: 2 }, L => L.sex === 'F' && !L.flags.lb && kidsAway(L)],
  [{ k: 'palfell', n: '没和好的发小', d: '小时候最好的朋友，闹翻以后到最后也没和好', r: 2 }, L => L.ppl?.pal?.fell != null && L.ppl.pal.made == null],
  [{ k: 'hero', n: '救过人', d: '跳进河里，救起了一个落水的孩子', r: 2 }, L => !!entry(L, 'hero')],
  [{ k: 'lowpen', n: '养老金只有几百块', d: '退休以后，每月的养老金不到一千块', r: 2 }, L => (L.pension || 0) > 0 && L.pension / 12 < RESID_LOW],
  // 头发白了以后送走的、还没老的孩子（出生没多久就没了的是时刻 kidGone；九十岁送走六十多岁的孩子，读着不是这一句）
  [{ k: 'kidgone', n: '白发人送黑发人', d: '孩子走在了自己前面', r: 3 }, L => L.fam.kids.some(k => !k.alive && k.age >= 15 && k.age <= 45 && k.bornAt + k.age >= 45)],
  [{ k: 'laid', n: '被裁过两回', d: '两回以上上了公司的裁员名单', r: 1 }, L => cutAges(L).length >= 2],
];
const kidsAway = (L: Life) => L.fam.kids.some(k => !k.ex && (k.awayY || 0) >= 3);
export const TAG_N = TAGS.length;
const firstWedAt = (L: Life) => { const ws = (L.loves || []).filter(l => l.kind === 'love' && l.wed != null).map(l => l.wed); return ws.length ? Math.min(...ws) : null; };
/** 补位的标签最多补几个、补到几个为止；凑够了三个、可全是常见的（一辈子的朋友、送走了老伴、没离开过家乡），也补一个反差 */
export const FILL_TAGS = { upTo: 3, max: 2, plain: 1 };
/** 这一生的标签，少见的在前（结局页、分享卡片都按这个顺序；太常见的排在后面）。补位的排在同一档的后面 */
export const lifeTags = (L: Life): Tag[] => {
  const got = TAGS.filter(([, ok]) => { try { return ok(L); } catch { return false; } }).map(([t]) => t);
  const has = got.filter(t => !got.some(x => x.sup === t.k));
  const base = has.filter(t => !t.fill), fill = has.filter(t => t.fill);
  // 补哪几个按 TAGS 里的先后：出身和后来的反差排在前面（富家子弟进了厂、没在大城市买上房），落叶归根、一辈子一份工作在后。
  // 全是常见标签的一生补的那一个，只要不常见的反差（补一个「落叶归根」还是读不出这一生有什么不一样）
  const add = base.length < FILL_TAGS.upTo ? fill.slice(0, Math.min(FILL_TAGS.max, FILL_TAGS.upTo - base.length))
    : base.every(t => t.r === 1) ? fill.filter(t => t.x).slice(0, FILL_TAGS.plain) : [];
  return [...base, ...add].map((t, i) => ({ t, i })).sort((x, y) => y.t.r - x.t.r || x.i - y.i).map(x => x.t);
};
// 只有走完才算数的标签（这时候还没离开过家乡、还欠着钱，都不能先下结论）
const END_ONLY = new Set(['home', 'debt']);
/** 活着的时候已经拿到的标签（主界面「岔路口」上面那一行） */
export const liveTags = (L: Life): Tag[] => L.death ? lifeTags(L) : lifeTags(L).filter(t => !END_ONLY.has(t.k));

// ===== 人生大事、岔路口 =====
/** 时间线上的人生大事，按时间先后 */
export const lifeMajors = (L: Life): LogEntry[] => L.log.filter(e => e.x).slice().reverse();
// 每种岔路口有多改变一生的走向（0–5，估计）：读书、去不去大城市、跟不跟发小走、结不结婚这些最重；
// 为钱、为病做的应对（手头紧了、怎么治）、回谁家过年这种不算岔路口（0：不列）。没写的按 2 算
export const FORK_W: Record<string, number> = {
  zhongkao: 5, gaokao: 5, slip: 4, switchmj: 3, vocgrad: 3, graduate: 5, bigcity: 4, homeback: 3, venture: 5, crisis: 3, marry: 4, single: 4,
  split: 3, nest: 3, ldr: 3, parents: 2, wedMove: 3, baby: 3, custody: 2, house: 2, jobhop: 1, layofflist: 2,
  demolish: 2, parentcare: 2, palloan: 1, sibloan: 1, kidhome: 1, heritage: 1, oldhome: 1, retireplan: 1, oldcare: 1,
  tight: 0, illness: 0, newyear: 0,
  romance: 4, // 心动那一问不是岔路口，只有分了手多年的人又联系上的那一次（重逢）算（game/altlife.ts 的 reunions）
};
// 同一个抉择，选了某一条才真正转了向的（离婚）：按这一条的分量算
const FORK_K: Record<string, Record<string, number>> = { split: { divorce: 4 }, nest: { part: 4 } };
/** 这个岔路口的分量（结局页挑岔路口、分享卡片挑一个都按它） */
export const forkW = (f: Fork) => (f.k != null ? FORK_K[f.id]?.[f.k] : undefined) ?? FORK_W[f.id] ?? 2;
/** 求婚那一问选了「再等等」，Ta 那一年就走了（等不起了）：选项本身没有结果，结果是时间线上紧跟着的分手那一条。
 *  原来这一问「没有下文」不算岔路口，九年的感情就在这一下散了，结局页上却没有它 */
function forkRes(L: Life, f: Fork): string | null {
  if (f.res || f.id !== 'marry') return f.res;
  const l = (L.loves || []).find(x => x.kind === 'love' && x.wed == null && x.end === f.a && x.at < f.a);
  return l ? L.log.find(e => e.a === f.a && e.k === 'bad' && e.t.includes(l.name) && /分手了|分开了|走到了头/.test(e.t))?.t ?? null : null;
}
/** 走过的岔路口：有结果的（「再处处看」「暂时不要」这种没有下文的不算）、算得上岔路口的（FORK_W 不是 0）。
 *  同一个抉择、同一种问法只留第一次（裁员名单遇到几次都只列第一次）；求婚那一问换了说法的（等不起了、有了房子）是另一个关口 */
export function forksOf(L: Life): Fork[] {
  const out: Fork[] = [];
  for (const f of L.forks || []) {
    const res = forkRes(L, f);
    if (!res || !f.alt.length || !forkW(f)) continue;
    if (out.some(x => x.id === f.id && x.title === f.title)) continue;
    out.push(res === f.res ? f : { ...f, res });
  }
  return out;
}
/** 没有局日志、算不了另一个你的时候（结局页挑岔路口按另一个你差得多不多，game/altlife.ts 的 forkPlan）：按分量挑最改变走向的 3–5 个，按时间先后。
 *  越重（FORK_W）、越早（后面的日子越长）、没选的路越多越靠前；分量够的（3 以上）最多列 5 个，不够 3 个时用轻一些的补上；同一个抉择只列一个 */
export const KEY_FORKS = { min: 3, max: 5, heavy: 3 };
export function keyForks(L: Life): Fork[] {
  const end = L.death?.age ?? L.age;
  const score = (f: Fork) => forkW(f) * 10 + Math.max(0, end - f.a) / 10 + Math.min(2, f.alt.length - 1);
  const all = forksOf(L).filter((f, i, xs) => xs.findIndex(x => x.id === f.id) === i).map(f => ({ f, s: score(f) })).sort((x, y) => y.s - x.s);
  const heavy = all.filter(x => forkW(x.f) >= KEY_FORKS.heavy).slice(0, KEY_FORKS.max);
  const pick = heavy.length >= KEY_FORKS.min ? heavy : all.slice(0, KEY_FORKS.min);
  return pick.map(x => x.f).sort((x, y) => x.a - y.a || (x.t ?? 0) - (y.t ?? 0));
}

/** 结局页「岔路口」那一栏的表头：走过几个、列出来的是改变走向最多的几个（原来写「5 / 走过 15」，读不懂） */
const CNT = ['零', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];
const cnd = (n: number) => n === 2 ? '二' : CNT[n];
const cnt = (n: number) => n <= 10 ? CNT[n] : n < 20 ? '十' + (n % 10 ? cnd(n % 10) : '') : n < 100 ? cnd(Math.floor(n / 10)) + '十' + (n % 10 ? cnd(n % 10) : '') : String(n);
export const forkCount = (walked: number, shown: number) => walked > shown ? `走过${cnt(walked)}个，改变走向最多的${cnt(shown)}个` : `走过${cnt(walked)}个`;

// ===== 感情线 =====
// 少年时喜欢过的人、在一起过的每一个人、没选的人，按时间排成一条（romance.ts 的 S.loves）
export interface LoveRow { a: number; name: string; t: string; k: 'crush' | 'love' | 'wed' | 'missed' }
export function loveLine(L: Life): LoveRow[] {
  const out: LoveRow[] = [], c = L.ppl?.crush;
  if (c) out.push({ a: c.at, name: c.name, t: '少年时喜欢过的人', k: 'crush' });
  for (const l of L.loves || []) {
    const ta = l.sex === 'M' ? '他' : '她';
    // 相亲时选了另一个、那个人却没答应的：选的那个不在线上，要说清楚
    const chose = (n: string) => (L.loves || []).some(x => x.kind === 'love' && x.name === n);
    if (l.kind === 'missed') { out.push({ a: l.at, name: l.name, t: l.with ? `相亲时没选的那个（选了${l.with}${chose(l.with) ? '' : `，${l.with}没答应`}）` : '很聊得来，没有追', k: 'missed' }); continue; }
    const how = l.how === 'blind' ? '相亲认识' : l.how === 'reunion' ? '又联系上' : `在${MEET_HOW[l.how] || '外面'}认识`;
    const yrs = (b: number) => b - l.at ? `${b - l.at}年` : '不到一年';
    const END = { parents: '家里不同意，分了', ldr: '异地以后分了', cold: '感情淡了，分了', wait: `${ta}等不下去了`, house: '没有婚房，散了', no: '没走到结婚' };
    const t = l.wed != null ? `${l.wed}岁结婚` + (l.div != null ? `，${l.div}岁离婚` : l.died != null ? `，${l.died}岁时${ta}走了` : '，一起走到了最后')
      : l.end != null ? `在一起${yrs(l.end)}，${END[l.why] || '分了手'}` : '到最后还在一起';
    out.push({ a: l.at, name: l.name, t: `${how}。${t}`, k: l.wed != null ? 'wed' : 'love' });
  }
  return out.sort((x, y) => x.a - y.a);
}

// ===== 这一生的时间 =====
/** 一辈子在每一项上放了多少格·年，从多到少（结局页画成一条） */
export const lifeTime = (L: Life) => Object.entries(L.fy || {}).filter(([, y]) => y >= 0.5).sort((a, b) => b[1] - a[1]).map(([k, y]) => ({ k, n: FOCUS[k]?.n || k, y }));

// ===== 小传 =====
export const Q_WORD = ['', '家里很穷', '家里不宽裕', '家境普通', '家里过得不错', '家境优渥'];

// ===== 少见的时刻 =====
// 小传要写出这一生最特别的那两三件事，不能只是出身、学历、工作、婚姻的模板。
// 每一种时刻：w 是对一生的冲击有多大（1–10，估计）；p 是大约多少人生遇到（无界面人生的出现率，npm run calib -- tags 的「时刻」，
// 和 p 差得多的会标出来）；at 从这一生的状态里找出它发生在几岁（没发生是 null），t 写成小传里的一句话（第三人称）。
// 事件、抉择写进时间线的那一条带着 id（journal.ts 的 LogEntry.id），从那里找；家人去世、拆迁这些从状态里找
// 挑哪几件按 w 再按出现率打折（rarity）：一半人都遇到的裁员、去大城市写进小传，读起来就不是「这一生特有的」
export interface Moment { k: string; w: number; p: number; a: number; t: string }
// w 可以看这一生的处境（同样是去大城市，从农村去的分量更重）
type MomentDef = { k: string; w: number | ((L: Life) => number); p: number; at: (L: Life) => number | null | undefined; t: (L: Life, he: string, a: number) => string };
/** 出现率的折扣：5% 以下的不打折，越常见折得越多（10% 约七折，三成约四折，一半人遇到的约三折） */
export const rarity = (p: number) => Math.min(1, Math.sqrt(0.05 / Math.max(p, 1e-3)));
const entry = (L: Life, id: string, ok: (e: LogEntry) => boolean = () => true) => { for (let i = L.log.length - 1; i >= 0; i--) { const e = L.log[i]; if (e.id === id && ok(e)) return e; } return null; };
const evAt = (id: string, ok?: (e: LogEntry) => boolean) => (L: Life) => entry(L, id, ok)?.a;
const venture = (L: Life) => L.ppl?.pal?.venture;
const joined = (L: Life) => L.done.dec_venture != null && L.flags.ventureNo == null;
/** 辞了职跟着发小干的（只投了钱的不算）：那一年进的是发小的公司，不是自己开店 */
const quitFor = (L: Life) => joined(L) && L.jobs.some(j => j.job === 'boss' && j.age === L.done.dec_venture);
const kidGone = (L: Life) => L.fam.kids.filter(k => !k.alive).sort((x, y) => (x.bornAt + x.age) - (y.bornAt + y.age))[0];
const parEarly = (L: Life) => (['dad', 'mom'] as const).map(w => ({ w, p: L.fam[w] })).filter(x => !x.p.alive && x.p.diedAt != null && x.p.diedAt < 18).sort((x, y) => x.p.diedAt - y.p.diedAt)[0];
const sibEarly = (L: Life) => L.fam.sibs.filter(x => !x.alive && x.diedAt != null && x.age < 40).sort((x, y) => x.diedAt - y.diedAt)[0];
const illAt = (L: Life) => L.docs?.find(d => d.k === 'ill');
const cut = (e: LogEntry) => e.k === 'bad' || e.t.startsWith('你主动找HR谈了');
/** 第一次去大城市工作（出生在大城市的不算） */
const bigJob = (L: Life) => BIG[L.home.city] ? null : L.jobs.find(j => BIG[j.city]);
const firstJob = (L: Life, ks: string[]) => L.jobs.find(j => ks.includes(j.job));
const careBack = (L: Life) => entry(L, 'dec_parentcare', e => e.t.startsWith('辞了在') || e.t.startsWith('离开'));
const kidHouse = (L: Life) => entry(L, 'dec_kidhome', e => e.t.includes('全部首付'));
export const MOMENTS: MomentDef[] = [
  { k: 'kidGone', w: 10, p: 0.055, at: L => { const k = kidGone(L); return k ? k.bornAt + k.age : null; },
    t: (L, he, a) => { const k = kidGone(L), w = k.sex === 'M' ? '儿子' : '女儿'; return k.age < 1 ? `${a}岁那年，${he}的${w}${k.name}出生没多久就走了。` : k.age >= 30 ? `${a}岁那年，${w}${k.name}走在了${he}前面，那年${k.name}${k.age}岁。` : `${a}岁那年，${he}的${w}${k.name}走了，才${k.age}岁。`; } },
  { k: 'lottery', w: 9, p: 0.027, at: evAt('lottery'), t: (L, he, a) => `${a}岁那年，${he}随手买的彩票中了二等奖，原件锁在抽屉里好几天没睡好觉。` },
  { k: 'hero', w: 9, p: 0.064, at: evAt('hero'), t: (L, he, a) => `${a}岁那年夏天，${he}跳进河里，救起了一个落水的孩子。那家人后来每年过年都来看${he}。` },
  { k: 'boom', w: 9, p: 0.018, at: L => venture(L) === 'boom' && joined(L) ? L.done.dec_venture : null, t: (L, he, a) => quitFor(L) ? `${a}岁那年，${he}辞了工作，跟着发小${L.ppl.pal.name}去${L.ppl.pal.city || '外地'}创业，赌赢了。` : `${a}岁那年，${he}把一笔钱投进了发小${L.ppl.pal.name}的公司，几年后翻了好几倍。` },
  { k: 'parEarly', w: 8, p: 0.072, at: L => parEarly(L)?.p.diedAt, t: (L, he, a) => { const x = parEarly(L), w = x.w === 'dad' ? '爸爸' : '妈妈'; return a === 0 ? `${w}在${he}出生那年就走了，${he}不记得${w}的样子。` : `${a}岁那年，${he}的${w}走了。`; } },
  // 火了的、撞了的是哪一种（events.ts 的 viralK、crashK），小传跟着写
  { k: 'viral', w: 7, p: 0.04, at: evAt('viral'), t: (L, he, a) => `${a}岁那年，${he}${({ work: '上班时被同事拍下的一段视频', help: '扶起路边一个老人的视频', square: '在广场上跳舞的视频' } as Record<string, string>)[L.flags.viralK] || '随手拍的一段视频'}火了，几十万人看过；一个月以后，热度就过去了。` },
  { k: 'bust', w: 7, p: 0.017, at: L => venture(L) === 'bust' && joined(L) ? L.done.dec_venture : null, t: (L, he, a) => quitFor(L) ? `${a}岁那年，${he}跟着发小${L.ppl.pal.name}去创业，赔光了积蓄。` : `${a}岁那年，${he}投给发小${L.ppl.pal.name}的钱，跟着那家公司一起没了。` },
  { k: 'meh', w: 4, p: 0.01, at: L => venture(L) === 'meh' && quitFor(L) ? L.done.dec_venture : null, t: (L, he, a) => `${a}岁那年，${he}辞了工作，跟着发小${L.ppl.pal.name}去${L.ppl.pal.city || '外地'}创业，干了三年，不赚也不亏。` },
  { k: 'missed', w: 6, p: 0.016, at: L => venture(L) === 'boom' && L.flags.ventureNo != null ? L.flags.ventureNo : null, t: (L, he, a) => `${a}岁那年，发小${L.ppl.pal.name}拉${he}去${L.ppl.pal.city || '外地'}创业，${he}没去；后来那家公司做成了。` },
  { k: 'sibEarly', w: 6, p: 0.02, at: L => sibEarly(L)?.diedAt, t: (L, he, a) => { const x = sibEarly(L); return `${a}岁那年，${he}的${x.rel}走了，才${x.age}岁。`; } },
  { k: 'crash', w: 6, p: 0.04, at: evAt('crash'), t: (L, he, a) => `${a}岁那年，${he}${L.flags.crashK === 'ebike' ? '骑电动车被一辆货车刮倒，锁骨断了' : L.flags.crashK === 'bus' ? '坐的大巴在高速上追了尾，腰伤了，在床上躺了三个月' : '过马路时被一辆闯红灯的车撞了，在医院躺了三个月'}。` },
  // 发小早早没了（echoes.ts 的 palEarly）
  { k: 'palEarly', w: 7, p: 0.09, at: L => L.ppl?.pal?.fate === 'early' && !L.ppl.pal.alive ? L.done.palGone : null, t: (L, he, a) => `${a}岁那年，${he}最好的朋友${L.ppl.pal.name}走了，才${a}岁上下。` },
  // 七十五岁以后查出来、挺过来的：说的是又活了多少年（九十三岁查出、九十八岁走的，「治了五年，挺了过来」读着不对）
  { k: 'survivor', w: 5, p: 0.13, at: L => L.flags.survivor ? illAt(L)?.a : null, t: (L, he, a) => { const d = illAt(L).rows.find(r => r[0] === '诊断')?.[1] || '大病', end = L.death?.age ?? L.age; return a >= 75 ? `${a}岁那年，${he}查出了${d}，硬是挺了过来，又过了${end - a}年。` : `${a}岁那年，${he}查出了${d}，治了五年，挺了过来。`; } },
  { k: 'badCredit', w: 5, p: 0.029, at: L => L.flags.badCredit, t: (L, he, a) => `${a}岁那年，房贷还不上，房子被法拍了。` },
  { k: 'demol', w: 5, p: 0.076, at: L => L.flags.demol, t: (L, he, a) => `${a}岁那年，老家的房子拆迁了，${demolMoment(L)}。` },
  { k: 'disabled', w: 5, p: 0.021, at: L => L.flags.disabled ? illAt(L)?.a ?? null : null, t: (L, he, a) => `${a}岁那年中风以后，${he}的半边身子一直不太灵便。` },
  { k: 'bully', w: 3, p: 0.23, at: evAt('bully'), t: (L, he, a) => `${a}岁那年，${he}在学校被几个同学欺负，一直没敢告诉家里。` },
  { k: 'layoff', w: 3, p: 0.54, at: L => [evAt('layoff', e => e.k === 'bad' && e.t.startsWith('公司裁员'))(L), evAt('dec_layofflist', cut)(L), L.done.dec_crisis].filter(x => x != null).sort((x, y) => x - y)[0],
    t: (L, he, a) => a === L.done.dec_crisis ? `${a}岁那年，${he}所在的部门被整个裁撤了。` : `${a}岁那年，公司裁员，名单上有${he}。` },
  { k: 'shut', w: 3, p: 0.21, at: evAt('layoff', e => e.t.startsWith('生意越来越难做')), t: (L, he, a) => `${a}岁那年，生意越来越难做，${he}的店关了门。` },
  { k: 'civil', w: 4, p: 0.002, at: L => (L.flags.civilN || 0) >= 3 && hasJob(L, 'civil') ? L.jobs.find(j => j.job === 'civil')?.age : null, t: (L, he, a) => `${he}考了${L.flags.civilN}次公务员，${a}岁那年终于考上了。` },
  { k: 'dibao', w: 4, p: 0.09, at: evAt('dec_tight', e => e.t.startsWith('去社区申请了低保')), t: (L, he, a) => `${a}岁那年，日子实在过不下去，${he}去社区申请了低保。` },
  { k: 'quake', w: 4, p: 0.055, at: evAt('disaster', e => e.t.includes('地震')), t: (L, he, a) => `${a}岁那年，${he}遇上了一场地震。` }, // 地震按住处有好几种说法（events.ts 的 disaster），不都是「在帐篷里住了一个月」
  { k: 'flood', w: 1, p: 0.42, at: evAt('disaster', e => e.t.includes('洪水') || e.t.includes('发大水')), t: (L, he, a) => `${a}岁那年发大水，${he}遭了一回水灾。` },
  { k: 'kidFirst', w: 3, p: 0.095, at: evAt('kidFeast', e => e.t.includes('第一个大学生')), t: (L, he, a) => `${a}岁那年，${he}的孩子考上了大学，是家里第一个大学生。` },
  { k: 'star', w: 3, p: 0.15, at: evAt('star'), t: (L, he, a) => `${a}岁那年，${he}在电视上认出了初中坐在后排的同学，人家成了演员。` },
  // 普通的一生里也有只属于这一生的转折：去大城市、复读、考公、开店、回老家照顾父母、买房、住进养老院
  { k: 'bigMove', w: L => L.rural ? 3 : 2, p: 0.46, at: L => bigJob(L)?.age, t: (L, he, a) => L.rural ? `${a}岁那年，${he}从老家一个人去了${bigJob(L).city}。` : `${a}岁那年，${he}去${bigJob(L).city}闯了闯。` },
  { k: 'redoGk', w: 3, p: 0.069, at: evAt('dec_gaokao', e => e.t.startsWith('回到高三')), t: (L, he, a) => `${a}岁那年高考没考好，${he}又复读了一年。` },
  { k: 'redoSlip', w: 3, p: 0.001, at: evAt('dec_slip', e => e.t.startsWith('决定复读')), t: (L, he, a) => `${a}岁那年高考滑了档，${he}又复读了一年。` },
  { k: 'redoZk', w: 3, p: 0.059, at: evAt('dec_zhongkao', e => e.t.startsWith('又回到初三')), t: (L, he, a) => `${a}岁那年中考没考上，${he}又读了一年初三。` },
  { k: 'civilOK', w: 3, p: 0.037, at: L => (L.flags.civilN || 0) < 3 ? firstJob(L, ['civil'])?.age : null, t: (L, he, a) => `${a}岁那年，${he}考上了公务员。` },
  { k: 'ownBiz', w: 3, p: 0.3, at: L => L.jobs.find(j => (j.job === 'boss' || j.job === 'shop') && !(quitFor(L) && j.age === L.done.dec_venture))?.age, t: (L, he, a) => `${a}岁那年，${he}自己开了一家店。` },
  { k: 'careBack', w: 3, p: 0.1, at: L => careBack(L)?.a, t: (L, he, a) => `${a}岁那年，${careBack(L).t.match(/照顾(爸爸|妈妈)/)?.[1] || '父母'}病了，${he}回了老家去照顾。` },
  { k: 'house', w: 2, p: 0.36, at: evAt('dec_house', e => /在\S+?买了/.test(e.t)), t: (L, he, a) => `${a}岁那年，${he}在${entry(L, 'dec_house', e => /在\S+?买了/.test(e.t)).t.match(/在(\S+?)买了/)[1]}买了房。` },
  { k: 'kidHouse', w: 2, p: 0.095, at: L => kidHouse(L)?.a, t: (L, he, a) => `${a}岁那年，${kidHouse(L).t.split('结婚了')[0]}结婚，婚房的首付${he}全出了。` },
  { k: 'sibLoan', w: 2, p: 0.001, at: L => L.flags.sibLoan && L.flags.sibLoan.back == null ? L.flags.sibLoan.at : null, t: (L, he, a) => `${a}岁那年借给${L.flags.sibLoan.rel}的${wan(L.flags.sibLoan.amt)}，一直没有还回来。` },
  { k: 'palLoan', w: 2, p: 0.056, at: L => L.ppl?.pal?.loan && L.ppl.pal.loan.back == null ? L.ppl.pal.loan.at : null, t: (L, he, a) => { const P = L.ppl.pal, x = `${a}岁那年借给发小${P.name}的${wan(P.loan.amt)}，一直没有还回来`;
    // 为了这笔钱闹翻的（content/echoes.ts 的 palFall：是你开口问了一句才闹翻的），不说「后来再也没提过」
    return P.fell != null ? `${x}。${he}问了一句，两个人从此不再来往${P.made != null ? '，过了很多年才和好' : ''}。` : `${x}，${he}后来再也没提过。`; } },
  { k: 'snow', w: 2, p: 0.098, at: evAt('dec_retireplan', e => e.t.includes('海南')), t: (L, he, a) => `${a}岁退休以后，${he}每年冬天都去海南过冬。` },
  { k: 'oldHome', w: 2, p: 0.13, at: L => L.flags.oldLive === 'home' ? L.done.dec_oldcare : null, t: (L, he, a) => `${a}岁那年，${he}住进了养老院。` },
];
/** 这一生发生过的时刻，按分量从重到轻；w 是打过折的分量（冲击 × 出现率的折扣） */
export function lifeMoments(L: Life): Moment[] {
  const he = L.sex === 'M' ? '他' : '她', out: Moment[] = [];
  for (const m of MOMENTS) {
    let a: number | null | undefined;
    try { a = m.at(L); } catch { a = null; }
    if (a == null) continue;
    // 刚出生那年遇上的（地震、发大水）：不说「0岁那年」
    out.push({ k: m.k, w: (typeof m.w === 'function' ? m.w(L) : m.w) * rarity(m.p), p: m.p, a, t: m.t(L, he, a).replace(/^0岁那年/, '出生那年') });
  }
  return out.sort((x, y) => y.w - x.w || x.a - y.a);
}
/** 写进小传的：最重的两三件，按时间先后。min：折过以后还不到这个分量的不写（发大水）；
 *  common：出现率到这一档的最多当第三件——前两件留给少见的事，少见的事不到两件就不拿常见的凑 */
export const STORY_MOMENTS = { n: 3, min: 0.5, common: 0.2 };
export function storyMoments(L: Life, n?: number): Moment[] {
  // 小传里已经顺着一条线写了的（发小早早走了、借给发小的那笔钱、几回被裁）不再单拎出来当一件事；写了一两条线的，时刻只挑两件
  const th = storyThreads(L), cov = new Set(['palEarly', ...th.flatMap(t => t.covers || [])]);
  n ??= th.length ? 2 : STORY_MOMENTS.n;
  const ms = lifeMoments(L).filter(m => m.w >= STORY_MOMENTS.min && !cov.has(m.k));
  const rare = ms.filter(m => m.p < STORY_MOMENTS.common);
  const out = rare.slice(0, Math.min(n, 2));
  if (out.length === 2) out.push(...ms.filter(m => !out.includes(m)).slice(0, n - 2));
  return out.sort((x, y) => x.a - y.a);
}

// ===== 晚年 =====
/** 后半生最有分量的一两件（content/late.ts 的 S.late）：带孙辈、那趟远行（没去成的也写）、老伴走后搬去了哪儿、托付给了谁、搭伙的老同学。
 *  小传原来写到结婚、孩子就停了，六十岁以后的三十年一个字都没有 */
function lateLine(L: Life, he: string): string {
  const G = L.late; if (!G) return '';
  const out: [number, string][] = [], g = G.gk, T = G.trip, A = G.alone, W = G.guard?.who, M = G.mate;
  const bc = T?.k === 'city' ? (L.forks || []).find(f => f.id === 'bigcity' && !f.pick.startsWith('去')) : null; // 当年没去成的那座城市（和 late.ts 的远行选项找的是同一次）
  if (g && (g.care === 'go' || g.care === 'back') && L.done.dec_gkcare != null) {
    const w = g.ofSex === 'M' ? (g.sex === 'M' ? '孙子' : '孙女') : (g.sex === 'M' ? '外孙' : '外孙女');
    const city = L.fam.kids.find(k => k.name === g.of)?.city;
    // 孙辈上了小学（gkGone 记下 done）才是「一直带到上小学」；没等到那一天就走了的，是带到了最后
    const till = g.done != null ? `一直带到${g.nick}上小学` : '一直带到自己走的那一年';
    out.push([L.done.dec_gkcare, g.care === 'back' ? `${L.done.dec_gkcare}岁那年，${g.of}把${w}${g.nick}送回来，${he}${till}。`
      : `${L.done.dec_gkcare}岁那年，${he}${g.same || !city ? `每天去${g.of}家` : `去${city}`}帮着带${w}${g.nick}，${till}。`]);
  }
  if (T) out.push([T.at, T.k === 'stay' ? (T.place === L.home.city || T.of === 'uni' ? `${he}一直想回${T.place}看看，到最后也没回去。` : T.of === 'pal' && T.pal ? `${he}一直想去${T.place}看${T.pal}，到最后也没去成。` : `${he}一直想去${T.place}，到最后也没去成。`)
    : `${T.at}岁那年，${he}${T.k === 'bj' ? '去北京看了一次升旗' : T.k === 'pal' && T.pal ? `去${T.place}看了${T.pal}` : T.k === 'home' ? `回了一趟${T.place}` : T.k === 'uni' ? `回${T.place}看了一眼母校` : bc ? `去了一趟${T.place}，${bc.a}岁那年没去成的地方` : `去了一趟${T.place}`}。`]);
  if (A && (A.k === 'home' || A.k === 'kid') && L.fam.partner?.name === A.pt) out.push([A.at, A.k === 'home' ? `${A.pt}走后，${he}回了${L.home.city}。` : `${A.pt}走后，${he}搬去和孩子一起住。`]);
  if (W && G.guard.k === 'kin') out.push([G.guard.at, `晚年的事，${he}托付给了${W.sib}家的${W.rel}${W.name}。`]);
  else if (W && G.guard.k === 'pal') out.push([G.guard.at, `${he}和${W.name}说好了：谁先签不了字，另一个就去签。`]);
  else if (M) out.push([M.at, `${M.at}岁以后，${he}和几个一个人过的老同学搭伙吃饭，张罗的是${M.name}。`]);
  // 上面都没有的长寿的一生：四世同堂、在养老院过了多少年（小传的「时刻」里没写的）、活过了一百岁
  const end = L.death?.age ?? L.age;
  if (g && L.done.ggk != null) out.push([L.done.ggk, `${L.done.ggk}岁那年，${g.nick}的孩子出生，${he}当上了太${g.ofSex === 'M' ? (L.sex === 'M' ? '爷爷' : '奶奶') : (L.sex === 'M' ? '外公' : '外婆')}。`]);
  if (L.flags.oldLive === 'home' && L.done.dec_oldcare != null && end - L.done.dec_oldcare >= 5 && !storyMoments(L).some(m => m.k === 'oldHome'))
    out.push([L.done.dec_oldcare, `${L.done.dec_oldcare}岁那年，${he}住进了养老院，在那里过了${end - L.done.dec_oldcare}年。`]);
  if (end >= 100) out.push([end, `${he}活过了一百岁。`]);
  return out.slice(0, 2).sort((x, y) => x[0] - y[0]).map(x => x[1]).join('');
}

/** 和发小的交情（echoes.ts 的 PAL_LIFE、PAL_KEPT）：时间线上发小走的那一条、标签「一辈子的朋友」都按同样的线 */
function palLine(L: Life, he: string) {
  const p = L.ppl?.pal; if (!p) return '';
  const gone = !p.alive && L.done.palGone != null ? L.done.palGone : null;
  // 早早没了的、闹翻过的（echoes.ts 的 palFate）：说的是那一件事
  if (p.fate === 'early' && gone != null) return `小时候最好的朋友${p.name}，在${he}${gone}岁那年就走了，${he}记了一辈子。`;
  if (p.fell != null) return p.made != null ? `小时候最好的朋友${p.name}，${p.fell}岁那年闹翻了，到${p.made}岁才和好。` : `小时候最好的朋友${p.name}，${p.fell}岁那年闹翻了，到最后也没和好。`;
  if (p.close >= PAL_LIFE) return gone != null ? `${p.at}岁时认识的${p.name}，做了${he}一辈子的朋友，在${he}${gone}岁那年先走了。` : `${p.at}岁时认识的${p.name}，做了${he}一辈子的朋友。`;
  if (p.close >= PAL_KEPT) return gone != null ? `小时候最好的朋友${p.name}，交情一直没断，做了${gone - p.at}年的朋友。` : `小时候最好的朋友${p.name}，这些年联系不多，交情一直还在。`;
  return gone != null ? `小时候最好的朋友${p.name}，后来渐渐走远了；${p.name}走的消息，${he}是在老同学群里看到的。` : `小时候最好的朋友${p.name}，后来渐渐走远了。`;
}

// ===== 这一生的那条线 =====
// 小传原来是出身、读书、工作、婚姻的模板，再加上这一生最少见的两三件事：挑出来的常常是「在电视上认出同学成了演员」「被欺负」，
// 这一生真正的那条线（在一起九年、等不下去分了手、多年后又走到一起；把孩子送回老家；最好的朋友二十八岁就走了）反倒一个字没有。
// 给几条线打分（w，估计：重逢、两代留守、发小早逝最重，几回被裁轻），最强的一两条写成两三句，放在它本来的位置上：
// 发小接在读书后面，感情写在婚姻那里，孩子留守接在孩子后面，被裁接在工作后面。covers：这条线里已经写了的时刻，不再单拎出来
export interface Thread { k: 'love' | 'pal' | 'lb' | 'work' | 'edu'; w: number; t: string; short?: string; covers?: string[]; names?: string[] } // short：分享卡片上放的那一句
/** 写成线的门槛：到 5 的才写（几回被裁这种轻的，没有别的线时才写，到 4 就行）；最多两条 */
export const THREADS = { w: 5, lone: 4, n: 2 };
const ta2 = (sex: string) => sex === 'M' ? '他' : '她';
const LOVE_WHY: Record<string, (ta: string) => string> = { wait: ta => `${ta}等不下去了`, parents: () => '家里不同意', ldr: () => '两个人分在了两地', cold: () => '感情淡了', house: () => '没有婚房' };
function loveThread(L: Life, he: string): Thread | null {
  const ls = (L.loves || []).filter(l => l.kind === 'love'), end = L.death?.age ?? L.age;
  const weds = ls.filter(l => l.wed != null).sort((x, y) => x.wed - y.wed);
  // 破镜重圆：分了手的那个人，多年以后又联系上（romance.ts 的 how: 'reunion'），又走到了一起
  const back = ls.find(l => l.how === 'reunion' && ls.some(x => x.name === l.name && x.at < l.at && x.end != null));
  if (back) {
    const first = ls.filter(x => x.name === back.name && x.at < back.at && x.end != null).sort((x, y) => y.at - x.at)[0];
    const n = back.name, yrs = first.end - first.at, why = LOVE_WHY[first.why]?.(ta2(back.sex));
    const then = back.wed != null ? `，${back.wed}岁结了婚` + (back.div != null ? `，${back.div}岁还是离了` : back.died != null ? `；${back.died}岁那年，${n}先走了` : end - back.wed > 0 ? `，一起过了${end - back.wed}年` : '')
      : back.end != null ? `，${back.end}岁还是散了` : '，一直到最后';
    return { k: 'love', w: 8 + (yrs >= 5 ? 1 : 0) + (back.wed != null && back.div == null ? 1 : 0), names: [n],
      short: `${first.at}岁和${n}在一起，${first.end}岁分了手；${back.at}岁那年，两个人又走到了一起${back.wed != null ? `，${back.wed}岁结了婚` : ''}。`,
      t: `${first.at}岁那年，${he}和${n}在一起，${yrs >= 2 ? `好了${yrs}年` : '没多久'}；${first.end}岁那年，${why ? why + '，' : ''}两个人分了手。`
        + `${back.at}岁那年又联系上，${first.mar != null && first.mar < back.at ? `${n}结过婚，又离了` : `${n}还是一个人`}，两个人又走到了一起${then}。` };
  }
  // 两回送走了老伴；早早送走了老伴
  const gone = weds.filter(l => l.died != null);
  if (gone.length >= 2) {
    const [a, b] = gone;
    return { k: 'love', w: 7, names: [a.name, b.name], t: `${a.wed}岁那年，${he}和${a.name}结了婚，${a.died}岁那年，${a.name}先走了；${b.wed}岁那年，${he}又和${b.name}结了婚，${b.died}岁那年，${b.name}也走在了${he}前面。` };
  }
  const a = gone[0];
  if (a && a.died < 55 && a.died - a.wed >= 3) {
    const nx = weds.find(l => l.wed > a.died);
    return { k: 'love', w: 6, names: nx ? [a.name, nx.name] : [a.name], t: `${a.wed}岁那年，${he}和${a.name}结了婚，${a.died}岁那年，${a.name}走了，两个人只过了${a.died - a.wed}年。`
      + (nx ? `${nx.wed}岁那年，${he}又和${nx.name}结了婚${nx.div != null ? `，${nx.div}岁离了` : nx.died != null ? `，${nx.died}岁那年，${nx.name}也先走了` : `，一起过了${end - nx.wed}年`}。` : end - a.died >= 10 ? `那以后，${he}一直一个人。` : '') };
  }
  // 在一起很多年、没走到结婚，那以后再也没有结婚
  const long = ls.filter(l => l.wed == null && l.end != null && l.end - l.at >= 6).sort((x, y) => (y.end - y.at) - (x.end - x.at))[0];
  if (long && !weds.length && end - long.end >= 10) {
    const why = LOVE_WHY[long.why]?.(ta2(long.sex));
    return { k: 'love', w: 7, names: [long.name], t: `${long.at}岁到${long.end}岁，${he}和${long.name}在一起${long.end - long.at}年，${why ? why + '，' : ''}最后还是分了手。那以后，${he}再也没有结婚。` };
  }
  return null;
}
// 闹翻的发小为了什么（echoes.ts 的 palFall）
// 发小和你常常都是「他」：说到发小的地方写名字（「她结婚那天她没来」读不懂）
const PAL_FELL: Record<string, (n: string, he: string) => string> = {
  wed: (n, he) => `${he}结婚那天${n}没来，后来${n}结婚，${he}也没去`, word: () => '为了一句话吵翻了',
  biz: () => '合伙开的店赔了，散伙那天吵到半夜', loan: (n, he) => `${he}没借钱给${n}，${n}一直记着，后来当着一桌人说${he}「混好了就不认人」`,
};
function palThread(L: Life, he: string): Thread | null {
  const p = L.ppl?.pal; if (!p) return null;
  const ta = ta2(p.sex), n = p.name, end = L.death?.age ?? L.age, gone = !p.alive && L.done.palGone != null ? L.done.palGone : null;
  // 早早没了（echoes.ts 的 palEarly）：怎么没的按时间线上那一条说
  if (p.fate === 'early' && gone != null) {
    const e = entry(L, 'palEarly')?.t || '';
    const how = e.includes('货车') ? `${n}骑摩托车出了车祸，走了` : e.includes('白血病') ? `${n}查出了白血病，不到半年就走了` : e.includes('心梗') ? `${n}加班到半夜，再也没有醒过来` : e.includes('落水') ? `${n}为了救一个落水的孩子，没能上来` : `${n}走了`;
    // 发小和你常常是一样的「他」：「他比他多活了五十三年」读不懂，这里都写名字
    const mom = entry(L, 'palEarlyMom') ? `后来${he}回老家，常去看${n}的爸妈。` : '';
    return { k: 'pal', w: 7 + (gone < 30 ? 1 : 0), covers: ['palEarly'], short: `小时候最好的朋友${n}，${gone}岁那年就走了。${end - gone >= 10 ? `${he}比${n}多活了${end - gone}年。` : ''}`,
      t: `${p.at}岁时认识的${n}，是${he}小时候最好的朋友。${gone}岁那年，${how}。${mom}${end - gone >= 10 ? `${he}比${n}多活了${end - gone}年。` : ''}` };
  }
  // 闹翻了：为了借给 Ta 的钱、婚礼、一句话、合伙的生意；到最后也没和好，或者老了才和好
  if (p.fell != null) {
    const l = p.why === 'loan' ? p.loan : null;
    const why = l ? `${l.at}岁那年，${he}借给${n}${wan(l.amt)}，一直没还回来；${p.fell}岁那年为了这笔钱，两个人闹翻了` : `${p.fell}岁那年，${(PAL_FELL[p.why] || PAL_FELL.word)(n, he)}，两个人就这么断了`;
    const g = entry(L, 'palGone')?.t || '';
    const after = p.made != null ? `，${p.made - p.fell}年没说过话；${p.made}岁那年，两个人才和好。`
      : gone != null ? `，再也没说过话。${gone}岁那年${n}走了，${g.includes('没去送') ? `${he}犹豫了很久，还是没去送。` : g.includes('站在最后面') ? `出殡那天${he}去了，站在最后面。` : `${he}是听别人说的。`}`
      : '，到最后也没再说过话。';
    return { k: 'pal', w: p.made != null ? 5.5 : 6.5, covers: l ? ['palLoan'] : [], short: `小时候最好的朋友${n}，${p.fell}岁那年闹翻了，${p.made != null ? `到${p.made}岁才和好` : '到最后也没和好'}。`, t: `${p.at}岁时认识的${n}，是${he}小时候最好的朋友。${why}${after}` };
  }
  // 混出了头的发小，在你最难的时候帮了你（echoes.ts 的 palHelp）
  if (p.help && p.fate === 'rich') return { k: 'pal', w: 4.5, t: `${p.at}岁时认识的${n}，后来在${p.city || '外地'}混出了头；${p.help.at}岁那年${he}最难的时候，是${n}转来了${wan(p.help.amt)}。` };
  return null;
}
// 自己的孩子送回老家（content/kids.ts 的 kids2.stay、awayY）；自己小时候也是留守长大的，是两代留守
function lbThread(L: Life, he: string): Thread | null {
  const ks = L.fam.kids.filter(k => !k.ex && (k.awayY || 0) >= 2);
  if (!kidsAway(L)) return null; // 和标签（留守的爸爸、两代留守）一样：有一个孩子在老家待了三年以上
  const st = L.kids2?.stay, k0 = st && st.k !== 'bring' ? ks.find(k => k.name === st.kid) : null, sch = L.kids2?.sch;
  // 没有「带在身边？」那一问的（跟着你在外地上小学、初中送回了老家读），按上初中那一问说；都没有的，只说在老家待了几年
  const send = !k0 && sch?.k === 'send' ? ks.find(k => k.name === sch.kid) : null;
  let t = send ? `${sch.at}岁那年，${he}把${send.name}送回了老家读初中，住校` : !k0 ? (ks.length > 1 ? `${andJoin(ks.map(k => k.name))}小时候都在老家待过几年` : `${ks[0].name}小时候在老家待过${Math.round(ks[0].awayY)}年，不在${he}身边`)
    : st.k === 'home' ? `${st.at}岁那年，${he}把${k0.name}送回了老家，让${st.gp}带` : `${st.at}岁那年，${L.fam.partner?.name || '另一半'}带着${k0.name}回了老家，${he}一个人留在${st.city}挣钱`;
  if (k0) t += sch?.kid === k0.name && sch.k === 'bring' ? '，到上初中才接到身边' : `，${Math.round(k0.awayY)}年不在身边`;
  t += '。';
  const others = k0 || send ? ks.filter(k => k !== (k0 || send)) : [];
  if (others.length) t += `后来${andJoin(others.map(k => k.name))}也在老家长大过几年。`;
  if (L.flags.lb) t += `${he}自己小时候，也是这么长大的。`;
  // 没有一个说得出的那一年（送回老家、带回老家、送回去读初中）的，写得轻一些
  return { k: 'lb', w: (k0 || send ? 6 : 4.5) + (L.flags.lb ? 3 : 0) + (Math.max(...ks.map(k => k.awayY || 0)) >= 6 ? 1 : 0), t };
}
// 几回上了裁员名单（和时刻 layoff 找的是同几条）
const cutAges = (L: Life) => [...new Set(L.log.filter(e => e.id === 'layoff' && e.k === 'bad' && e.t.startsWith('公司裁员') || e.id === 'dec_layofflist' && cut(e)).map(e => e.a))].sort((x, y) => x - y);
function workThread(L: Life, he: string): Thread | null {
  const as = cutAges(L);
  if (as.length < 2) return null;
  return { k: 'work', w: 3 + as.length * 0.5, covers: ['layoff'], t: `${as.slice(0, 3).join('岁、')}岁，${he}${CNT[Math.min(3, as.length)]}回上了公司的裁员名单。` };
}
// 学了不喜欢的专业（content/major.ts 的 mjSw）：想转没转成、后来又一辈子干的就是这一行的，最重；退学重考、调剂过来干了一辈子的轻一些；
// 转成了的、跨专业考研的，没有别的线时才写
function mjThread(L: Life, he: string): Thread | null {
  const sw = L.flags.mjSw; if (!sw) return null;
  const mw = mainWork(L).job, inMj = mjStuck(L), end = L.death?.age ?? L.age, jn = mw ? JOB_WORD[JOBS[mw].n] || JOBS[mw].n : '';
  const uni = sw.uni;
  if (sw.k === 'go' && !sw.ok && !sw.cross && inMj && end >= 50)
    return { k: 'edu', w: 5.5, short: `${sw.a}岁那年想从${sw.from}转去${sw.to}，没转成；后来做了一辈子${jn}。`, t: `${sw.a}岁那年，${he}想从${sw.from}转去${sw.to}，没转成；后来${he}做了一辈子${jn}，没离开${sw.from}这一行。` };
  if (sw.k === 'redo') { const U = L.flags.uni; return { k: 'edu', w: 4.5, t: `${he}在${uni}读了一年${sw.from}，退学回去复读，${U ? `第二年考上了${U.name.includes('一所') ? U.name.slice(U.name.lastIndexOf('的') + 1) : U.name}，学了${L.flags.major}` : '后来没再读大学'}。` }; }
  if (sw.k === 'stay' && L.flags.mjAdj && inMj && end >= 50) return { k: 'edu', w: 4.5, t: `${sw.from}是调剂过来的，${he}读的时候不喜欢，后来做了一辈子${jn}。` };
  if (sw.cross) return { k: 'edu', w: 4, t: `${he}本科读的是${sw.from}，研究生跨专业考了${L.flags.major}。` };
  if (sw.ok) return { k: 'edu', w: 4, t: `${sw.a}岁那年，${he}从${sw.from}转到了${sw.to}。` };
  return null;
}
/** 小传里写成线的那一两条：分量到 THREADS.w 的，最多两条；没有的，只写一条轻一些的（到 THREADS.lone） */
export function storyThreads(L: Life): Thread[] {
  const he = L.sex === 'M' ? '他' : '她';
  const xs = [loveThread, palThread, lbThread, workThread, mjThread].map(f => { try { return f(L, he); } catch { return null; } }).filter(Boolean).sort((x, y) => y.w - x.w);
  const strong = xs.filter(x => x.w >= THREADS.w).slice(0, THREADS.n);
  return strong.length ? strong : xs.filter(x => x.w >= THREADS.lone).slice(0, 1);
}

// ===== 回头看：最好的和最难熬的那几年 =====
// 原来按一辈子的平均心情给四句里的一句：十局里读到三次「平平淡淡，也有过几段好日子」，拆迁分了上百万的也「过得很辛苦」。
// 改成从每年的心情（S.years 的 h）里找最好和最难熬的那三年，再找一件说得出来的事（结婚、孩子出生、亲人走了、查出病来……）。
// 每年的心情起伏不大，最低的三年常常是刚成年、什么都没发生的那几年（「最难熬的是23岁前后」），真正难熬的分手、丧亲、离婚、官司没选上：
// 所以先在低谷（高峰）附近找最重的一件，找不到就从一辈子里挑最重的、那几年心情也确实往下走（往上走）了的一件，都没有才说「几岁前后」
type Mark = { a: number; t: string; s: 1 | -1; w: number };
const MOMENT_MARK: Record<string, [string, 1 | -1, number]> = {
  lottery: ['中了彩票', 1, 9], boom: ['跟着发小创业赌赢了', 1, 8], bust: ['创业赔光了积蓄', -1, 7], crash: ['出了车祸', -1, 5], badCredit: ['房子被法拍', -1, 6],
  demol: ['老房子拆迁', 1, 5], layoff: ['丢了工作', -1, 4], shut: ['店关了门', -1, 4], dibao: ['申请了低保', -1, 5], quake: ['遇上了地震', -1, 4],
  civil: ['考上了公务员', 1, 5], civilOK: ['考上了公务员', 1, 5], house: ['买了房', 1, 3], kidFirst: ['孩子考上了大学', 1, 4], viral: ['视频火了', 1, 3],
  careBack: ['回老家照顾爸妈', -1, 4],
};
function marks(L: Life): Mark[] {
  const out: Mark[] = [];
  for (const l of L.loves || []) {
    if (l.kind !== 'love') continue;
    if (l.how === 'reunion') out.push({ a: l.at, t: `和${l.name}又走到了一起`, s: 1, w: 5 });
    else if (l.wed == null) out.push({ a: l.at, t: `和${l.name}在一起`, s: 1, w: 3 });
    if (l.wed != null) out.push({ a: l.wed, t: `和${l.name}结了婚`, s: 1, w: 6 });
    if (l.div != null) out.push({ a: l.div, t: `和${l.name}离了婚`, s: -1, w: 7 });
    if (l.died != null) out.push({ a: l.died, t: `${l.name}走了`, s: -1, w: 9 });
    if (l.end != null) out.push({ a: l.end, t: `和${l.name}分了手`, s: -1, w: 5 });
  }
  for (const k of L.fam.kids) { out.push({ a: k.bornAt, t: `${k.name}出生`, s: 1, w: 5 }); if (!k.alive) out.push({ a: k.bornAt + k.age, t: `${k.name}走了`, s: -1, w: 10 }); }
  // 爸妈走了：走得越早越重。人到中年送走爸妈是大多数人都要过的一关，比离婚、打官司这种只属于这一生的事轻一些，免得十局里六局都是「爸爸走了以后」
  for (const w of ['dad', 'mom'] as const) { const p = L.fam[w]; if (p && !p.alive && p.diedAt != null) out.push({ a: p.diedAt, t: `${w === 'dad' ? '爸爸' : '妈妈'}走了`, s: -1, w: p.diedAt < 30 ? 8 : p.diedAt < 45 ? 6 : p.diedAt < 60 ? 5 : 3 }); }
  // 读了大学、或者家里条件好，后来却进了厂、上了工地、送起了外卖：刚出来的那几年常常是心情最低的时候
  if (L.edu >= 5 || L.q >= 4) for (const j of L.jobs) if (MANUAL_JOB.has(j.job)) { out.push({ a: j.age, t: j.job === 'rider' ? '送起了外卖' : j.job === 'build' ? '上了工地' : '进了厂', s: -1, w: 4 }); break; }
  for (const x of L.fam.sibs) if (!x.alive && x.diedAt != null) out.push({ a: x.diedAt, t: `${x.rel}走了`, s: -1, w: x.diedAt < 60 ? 6 : 4 });
  const p = L.ppl?.pal;
  if (p && !p.alive && L.done.palGone != null && p.close >= PAL_KEPT) out.push({ a: L.done.palGone, t: `${p.name}走了`, s: -1, w: 5 });
  const H = L.flags.heir, hs = H?.k === 'court' ? L.fam.sibs[H.sib] : null;
  if (H && hs) out.push({ a: H.at, t: `和${hs.rel}为了老房子打了官司`, s: -1, w: 6 });
  for (const d of L.docs || []) if (d.k === 'ill') out.push({ a: d.a, t: `查出了${d.rows.find(r => r[0] === '诊断')?.[1] || '大病'}`, s: -1, w: 6 });
  for (const m of lifeMoments(L)) { const x = MOMENT_MARK[m.k]; if (x) out.push({ a: m.a, t: x[0], s: x[1], w: x[2] }); }
  return out;
}
/** 回头看的那一句：最好的、最难熬的三年，按时间先后说；起落不大的说没什么大起大落 */
function lookBack(L: Life, he: string): string | null {
  const ys = L.years.filter(y => y.a >= 18);
  if (ys.length < 6) return null;
  const win = ys.slice(0, ys.length - 2).map((y, i) => ({ a: y.a, h: (y.h + ys[i + 1].h + ys[i + 2].h) / 3 }));
  let hi = win[0], lo = win[0];
  for (const w of win) { if (w.h > hi.h) hi = w; if (w.h < lo.h) lo = w; }
  const avg = ys.reduce((t, y) => t + y.h, 0) / ys.length;
  if (hi.h - lo.h < 15) return avg >= 62 ? `回头看，${he}这一生没有什么大起大落，日子过得还算顺。` : `回头看，${he}这一生没有什么大起大落，也没过上几年松快日子。`;
  const end = L.death?.age ?? L.age, ms = marks(L).filter(m => m.a >= 18 && m.a <= end);
  // 那件事前后心情变了多少：前三年的平均，和那一年、下一年的平均比（往下走的是正数）
  const h = (a0: number, a1: number) => { const xs = ys.filter(y => y.a >= a0 && y.a <= a1); return xs.length ? xs.reduce((t, y) => t + y.h, 0) / xs.length : null; };
  const drop = (m: Mark) => { const b = h(m.a - 3, m.a - 1), x = h(m.a, m.a + 1); return b == null || x == null ? 0 : (b - x) * m.s * -1; };
  const named = (sg: 1 | -1, at: number, min: number) => {
    const xs = ms.filter(m => m.s === sg), heavy = (x: Mark, y: Mark) => y.w - x.w || Math.abs(x.a - at) - Math.abs(y.a - at) || x.a - y.a;
    // 低谷（高峰）那三年和前后各三年里最重的一件
    const near = xs.filter(m => m.a >= at - 3 && m.a <= at + 5).sort(heavy)[0];
    if (near && near.w >= min) return near;
    // 一辈子里分量够的、那几年心情也确实跟着走了的，最重的一件
    const score = (m: Mark) => m.w + Math.max(0, Math.min(3, drop(m) / 4));
    return xs.filter(m => m.w >= min + 1 && (drop(m) >= 2 || (sg > 0 ? (h(m.a, m.a + 2) ?? 0) >= avg : (h(m.a, m.a + 2) ?? 99) <= avg))).sort((x, y) => score(y) - score(x) || x.a - y.a)[0] || null;
  };
  const e1 = named(1, hi.a, 3), e2 = named(-1, lo.a, 4);
  const good = e1 ? `最好的是${e1.a}岁前后，${e1.t}的那几年` : `最好的是${hi.a + 1}岁前后的那几年`;
  // 老了以后身体不行、心情往下走，是大多数长寿的一生最低的那几年：没有说得出的事，就说「最后那几年」
  const last = lo.a >= end - 6;
  const bad = e2 ? `最难熬的是${e2.a}岁那年${e2.t}以后` : last ? '最难熬的是最后那几年' : `最难熬的是${lo.a + 1}岁前后`;
  const ga = e1?.a ?? hi.a + 1, ba = e2?.a ?? (last ? end : lo.a + 1);
  return `回头看，${ga <= ba ? `${good}；${bad}` : `${bad}；${good}`}。`;
}

// ===== 陪得最久的人 =====
// 没结婚的一生，小传原来只写「一辈子没有结婚」：和唐一宁好了十三年、分开过又在一起的，一个字都没有。
// 没结婚（或者离了、丧偶以后）在一起最久的那个人，前后加起来三年以上的写一句：分开过又走到一起的、一直到最后的都说出来
function companion(L: Life, he: string, after: number): string {
  const endAge = L.death?.age ?? L.age;
  const by = new Map<string, { at: number; end: number | null }[]>();
  for (const l of L.loves || []) if (l.kind === 'love' && l.wed == null && l.at >= after) by.set(l.name, [...(by.get(l.name) || []), { at: l.at, end: l.end ?? null }]);
  let best = '', yrs = 0;
  for (const [n, xs] of by) { const y = xs.reduce((t, x) => t + (x.end ?? endAge) - x.at, 0); if (y > yrs) { best = n; yrs = y; } }
  if (!best || yrs < 3) return '';
  const xs = by.get(best).sort((x, y) => x.at - y.at), last = xs[xs.length - 1], still = last.end == null;
  if (xs.length >= 2) return `${xs[0].at}岁那年，${he}和${best}在一起，${xs[0].end}岁分开，${last.at}岁又走到了一起${still ? '，一直到最后' : `，${last.end}岁还是散了`}。`;
  return still ? `${xs[0].at}岁那年认识的${best}，陪了${he}${yrs}年，一直到最后，两个人没有领证。` : `在一起最久的是${best}，${xs[0].at}岁到${xs[0].end}岁，${yrs}年，最后没有走到结婚。`;
}

// ===== 空闲时间 =====
// 只在一样东西明显压过别的时候写一句，说成这个人是什么样的人（原来每一生都写「把最多的空闲时间给了养身体，前后算起来有30年」）
const TIME_LINE: Record<string, (he: string) => string> = {
  work: he => `${he}是个闲不下来的人，下了班也多半在忙工作上的事。`,
  family: he => `${he}把空下来的时间大多给了家里人。`,
  friends: he => `${he}朋友多，空下来的时候，多半和朋友在一起。`,
  hobby: he => `${he}有自己的爱好，几十年一直没放下。`,
  rest: he => `${he}很惜命，几十年按时吃饭、早早睡觉、按时体检。`,
  sport: he => `${he}几十年一直在运动，跑步、打球，一直没停。`,
};

// 「做得最久的是进城务工」不通，这几样换个说法
const JOB_WORD: Record<string, string> = { 进城务工: '进城打工', 务农: '种地', 个体户: '开小店' };
// 「在一家互联网大厂写了12年代码」：[动词, 宾语]
const ORG_DO: Record<string, [string, string]> = { tech: ['写', '代码'], teacher: ['教', '书'], doctor: ['当', '医生'], nurse: ['当', '护士'], civil: ['干', ''], clerk: ['坐', '办公室'], sales: ['跑', '销售'] };
/** 一段小传：出身、读书和发小、工作和城市、这一生最少见的两三件事、感情、家人、时间放在哪里、回头看。每句都从这一生的状态里拼出来 */
export function lifeStory(L: Life): string[] {
  const he = L.sex === 'M' ? '他' : '她', P = PBY[L.born], out: string[] = [];
  // 这一生写成线的那一两条（storyThreads）：各自放在本来的位置上，替掉那里原来的一句
  const th = storyThreads(L), TH = (k: Thread['k']) => th.find(x => x.k === k);
  const born = L.docs?.find(x => x.k === 'birth')?.rows.find(r => r[0] === '出生地')?.[1] || P.n;
  let s = `${L.birthYear}年，${L.name}出生在${born}${L.rural && !born.includes('农村') && !born.includes('村子') ? '的农村' : ''}，${Q_WORD[L.q] || '家境普通'}。`;
  if (L.flags.lb === 'both') s += `爸妈都在外面打工，${he}跟着${L.flags.carer || '老人'}长大。`;
  else if (L.flags.mig) s += `${he}跟着打工的爸妈在城里长大，户口一直在老家。`;
  if (L.flags.parDiv) s += '爸妈在' + he + '小时候离了婚。';
  out.push(s);
  if (!L.death || L.death.age >= 16) {
    const u = L.flags.uni;
    const ab = L.flags.abroad;
    s = u ? `${he}考上了${u.name}${L.flags.major ? `，学的是${L.flags.major}` : ''}${ab ? `，后来去${ab.n}读了研究生` : ''}。` : L.edu >= 3 ? `${he}读到了${EDU_LV[L.edu]}。` : L.edu === 2 ? `${he}初中毕业就不再读书了。` : '';
    s += (TH('edu')?.t ?? '') + (TH('pal')?.t ?? palLine(L, he));
    if (s) out.push(s);
  }
  const job = mainJob(L);
  if (job) {
    const cities = [...new Set(L.jobs.map(j => j.city))], mw = mainWork(L);
    // 在哪类单位干了多少年（org.ts）：「在一家互联网大厂写了12年代码」；没有单位的（种地、开店、跑外卖）不写
    const on = mw.org && mw.org !== 'self' && mw.oy >= 2 ? orgName(mw.org, mw.job) : '', yr = Math.round(mw.oy), dv = ORG_DO[mw.job];
    const where = on ? `，在${on}${dv ? `${dv[0]}了${yr}年${dv[1]}` : `干了${yr}年`}` : '';
    out.push(`${he}做得最久的是${JOB_WORD[job] || job}${where}${cities.length > 1 ? `，先后在${cities.slice(0, 4).join('、')}工作过` : cities[0] ? `，在${cities[0]}` : ''}。${TH('work')?.t ?? ''}`);
  }
  const ms = storyMoments(L);
  if (ms.length) out.push(ms.map(m => m.t).join(''));
  // 感情：结过的每一次婚（romance.ts 的 S.loves），最多写三段；先走了的、离了的都写上
  const weds = (L.loves || []).filter(l => l.kind === 'love' && l.wed != null).sort((x, y) => x.wed - y.wed).slice(0, 3);
  const endAge = L.death?.age ?? L.age, lv = TH('love');
  s = (lv?.t ?? '') + weds.filter(l => !lv?.names?.includes(l.name)).map(l => {
    const first = !!L.ppl?.crush && l.name === L.ppl.crush.name;
    const head = first ? `少年时喜欢的${l.name}，在${he}${l.wed}岁那年成了${he}的伴侣` : `${l.wed}岁那年，${he}和${l.name}结了婚`;
    if (l.div != null) return `${head}，${l.div}岁时离了婚。`;
    if (l.died != null) return `${head}${l.died - l.wed > 0 ? `，一起过了${l.died - l.wed}年` : ''}。${l.name}在${he}${l.died}岁那年先走了。`;
    return `${head}${endAge - l.wed > 0 ? `，一起过了${endAge - l.wed}年` : ''}。`;
  }).join('');
  // 离了以后（或者一直没结婚）在一起最久的那个人
  const lastW = weds[weds.length - 1], comp0 = companion(L, he, lastW ? (lastW.div ?? lastW.died ?? 999) : 0);
  const comp = lv?.names?.some(n => comp0.includes(n)) ? '' : comp0; // 线里已经写了的那个人
  if (!s) s = L.flags.divorced != null ? `${he}结过婚，后来离了，${comp ? '' : '之后一直一个人。'}` : endAge >= 35 ? `${he}一辈子没有结婚。` : '';
  else if (lastW && lastW.div != null && !comp && !lv) s += `之后${he}一直一个人。`;
  s += comp;
  const ks = L.fam.kids;
  if (ks.length) s += `有${ks.length}个孩子：${ks.map(k => k.name).join('、')}。${TH('lb')?.t ?? ''}`;
  if (s) out.push(s);
  const late = lateLine(L, he);
  if (late) out.push(late);
  const [t1, t2] = lifeTime(L).filter(t => t.k !== 'study' && t.k !== 'play');
  if (t1 && t1.y >= 15 && t1.y >= (t2?.y ?? 0) * 1.25 && TIME_LINE[t1.k]) out.push(TIME_LINE[t1.k](he));
  const mo = L.death && L.death.age >= 18 ? lookBack(L, he) : null;
  if (mo) out.push(mo);
  return out;
}
// ===== 你走以后：那套房子 =====
// 晚年立的遗嘱（content/late.ts 的 S.late.will）要到你走以后才见分晓。结局页离世那一幕下面写一句：
// 只从这一生走完时的状态推（房子还在不在、谁走在了前面、孩子们和你亲不亲），不抽随机数
const NUM_W = ['', '一', '两', '三', '四', '五'];
const ta = (sex: string) => sex === 'M' ? '他' : '她';
const andJoin = (ns: string[]) => ns.length <= 2 ? ns.join('和') : `${ns.slice(0, -1).join('、')}和${ns[ns.length - 1]}`;
export function willAfter(L: Life): string | null {
  const W = L.late?.will;
  if (!W || !L.death || !L.house && !L.inheritedHomes?.length) return null; // 房子早就不在了，遗嘱也就没什么可分的
  const P = L.fam.partner, ptAlive = !!P && P.alive && L.fam.married, isPt = (n?: string) => !!n && P?.name === n;
  const kid = (n?: string) => n ? L.fam.kids.find(k => k.name === n) : undefined;
  const live = L.fam.kids.filter(k => k.alive && !k.ex && k.age >= 18);
  const close = (n?: string) => kid(n)?.close ?? 70;
  // 再婚的老伴和前一位生的孩子之间（遗嘱上写的是老伴或孩子、另一边是老伴）
  if (W.k === 'pt' && isPt(W.to)) {
    const by = kid(W.by);
    if (ptAlive) return `房子按遗嘱归了${W.to}。${by?.alive ? `${W.by}办完丧事就走了，后来再没进过那个门。` : ''}`;
    return by?.alive ? `遗嘱上写的是${W.to}，可${W.to}走在了你前面，房子最后还是归了${W.by}。` : null;
  }
  if ((W.k === 'kid' || W.k === 'live') && isPt(W.by)) {
    if (!kid(W.to)?.alive) return null;
    if (!ptAlive) return `房子按遗嘱归了${W.to}。`;
    return W.k === 'live' ? `房子按遗嘱归了${W.to}；${W.by}登记过居住权，照旧住在那里。` : `房子按遗嘱归了${W.to}。${W.by}收拾好自己的东西，搬了出去。`;
  }
  if (W.k === 'none' && isPt(W.by)) {
    const k = live[0];
    if (!k) return null;
    return ptAlive ? `没有遗嘱。${W.by}和${k.name}按法定继承各分了一份，房子挂出去卖了。` : `没有遗嘱，房子归了${k.name}。`;
  }
  // 几个孩子之间
  if (W.k === 'son' || W.k === 'carer') {
    const to = kid(W.to), by = kid(W.by);
    if (!to) return null;
    if (!to.alive) return `遗嘱上写的是${W.to}，可${W.to}走在了你前面，房子最后按法定继承分了。`;
    if (!by?.alive) return `房子按遗嘱归了${W.to}。`;
    return `房子按遗嘱归了${W.to}。` + (close(W.by) >= 60 ? `${W.by}没说什么，陪着${W.to}把后事办完了。` : `葬礼上，${W.by}和${W.to}站在灵堂两头。`);
  }
  if (W.k === 'equal') return live.length >= 2 ? `房子按遗嘱卖了，${andJoin(live.map(k => k.name))}一人一份。` : live.length ? `房子按遗嘱卖了，${live[0].name}拿了${ta(live[0].sex)}的那一份。` : null;
  if (W.k === 'none') {
    if (ptAlive && live.length) return `没有遗嘱。房子先给${P.name}住着，孩子们说以后再商量。`;
    if (live.length === 1) return `没有遗嘱，房子归了${live[0].name}。`;
    if (live.length < 2) return null;
    // 孩子们和你的亲疏差得多（有人一直在跑、有人很少回来），就谈不拢
    const cs = live.map(k => close(k.name)), far = Math.max(...cs) - Math.min(...cs) >= 20;
    const ns = andJoin(live.slice(0, 3).map(k => k.name));
    return far ? `没有遗嘱。${ns}为了那套房子打了一年多官司。` : `没有遗嘱。${ns}商量着把房子卖了，钱分成了${NUM_W[live.length] || live.length}份。`;
  }
  return null;
}

/** 首页和结局页用的一句话：这一生是什么样的人生（取最少见的一个标签） */
export const lifeLine = (L: Life) => { const t = lifeTags(L).sort((a, b) => b.r - a.r)[0]; return t ? t.n : JOBS[L.job]?.n || ''; };
