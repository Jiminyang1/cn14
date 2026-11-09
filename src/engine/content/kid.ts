// 童年：小时候的抉择，和它们后来的回响（见 AGENTS.md「命运的冲击」「回响」）。
// · 题库（KID）二十来道。每一局出生时按出身抽 4 道会弹出来问你的（kidDeck），再抽 1 道小事顺其自然地定下（不弹窗，时间线上只写结果）。
//   先从「出身题」里抽一道：留守、随迁、农村、城里的中产、弟弟妹妹、民族和方言……再从所有题里补满；
//   同一个年龄段、同一类的题抽到一道以后打折，几道题才散得开。农村留守的童年和城里中产的童年问的是不同的事，同一种出身的两局也不一样。
// · 抽到的题在各自的年龄窗口里出现（窗口里九成五以上会遇到）；幼儿园第一天由 schedule.ts 在入园那个月排。
//   补习班没抽到的也照样顺其自然地定：报不报补习班关系到学识，不能因为没抽到就都不报。
// · 选了什么记在 S.flags.kid；每道题都有回响（KID_ECHOES，12–55 岁）：上初中、上大学、第一份工资、结婚、当了父母，当年的选择被提起。
//   回响和一般的随机事件一样排进每年的位置（schedule.ts），由 events.ts 并进 EVENTS；抉择由 decisions.ts 并进 DEC（和 echoes.ts 的 ECHO_DEC 一样）。
import type { Loc } from '../types';
import { S } from '../state';
import { chance, clamp, pick, ri, wpick } from '../rng';
import { fpow } from '../fmath';
import { eff } from '../stats';
import { shape } from '../personality';
import { wan } from '../format';
import { calMonth, calYear, perMonth } from '../monthly';
import { entryYear } from '../calendar';
import { anyParent, bothParents, carer, homeWord, parentsWord } from '../parents';
import { farFromParents, moveTo, placeInc, placeName } from '../place';
import { kidsAlive } from '../family';
import { tutorFee } from '../education';
import { JOBS, isWorking } from '../career';
import { meetCrush } from './echoes';
import { LANG, tongue, tongueBody, tongueKind, tongueW } from './origin';
import { seedSay } from '../journal';

declare module '../types' {
  interface Flags {
    kidDeck?: string[];  // 这一局抽到的、会弹出来问你的童年抉择
    kidQuiet?: string;   // 抽到的、顺其自然定下的那一道
    kidX?: {             // 童年抉择里回响要用的细节
      kg?: string; pet?: string; dog?: number; toy?: string; gift?: string; lang?: string; gma?: string;
      city?: string; sib?: number; csib?: number; farm?: string; crop?: string; earn?: number; sign?: string; wait?: number; out?: string; ny?: string; shoes?: string;
      gave?: string;     // 压岁钱交给了谁
    };
    nyStay?: number;     // 回响 echoNY 里说了今年过年不回去：是哪一年的春节（这一年不再写回家过年）
  }
}

// ===== 小工具 =====
const rural = () => S.loc.kind === 'rural';
const kp = (id: string) => S.flags.kid?.[id];
const mark = (id: string, k: string) => { (S.flags.kid ||= {})[id] = k; };
const kx = () => (S.flags.kidX ||= {});
/** 称呼对应的「他 / 她 / 他们」 */
const ta = (w: string) => w === '爸妈' ? '他们' : /[爸爷公]/.test(w) ? '他' : '她';
const isPar = (w: string) => w === '妈妈' || w === '爸爸' || w === '爸妈';
/** 和爸妈的亲疏（actions.ts 的 S.close.par，18 岁以后才开始按你做的事变）：小时候的事先记一笔 */
const nearPar = (x: number) => { (S.close ||= { par: 70 }).par = clamp((S.close.par ?? 70) + x, 0, 100); };
// 跟着你过的孩子（送回老家的不算，content/kids.ts）：回响里写的是孩子拿着卷子来找你签字、在你身边玩
const kidAt = (lo: number, hi: number) => kidsAlive().find(k => !k.ex && !k.away && k.age >= lo && k.age <= hi);
const taK = (k: { sex: string }) => k.sex === 'M' ? '他' : '她';
const pt = () => S.fam.married && S.fam.partner?.alive ? S.fam.partner : null;
const decAge = (id: string) => S.done['dec_' + id];
const once = (id: string) => decAge(id) == null;
/** 每年概率 p，只在一年里的 n 个月份出现的按 1 − (1 − p)^(1/n) 每月判定（和 decisions.ts 的 yearly 一样） */
const PM = new Map<string, number>();
const yearly = (id: string, p: number, n = 12) => {
  if (decAge(id) === S.age) return false;
  const key = p + '/' + n;
  let q = PM.get(key);
  if (q == null) PM.set(key, q = n === 12 ? perMonth(p) : n <= 1 ? p : 1 - fpow(1 - p, 1 / n));
  return chance(q);
};
const r100 = (x: number) => Math.round(x / 100) * 100;
const TERM = [9, 10, 11, 12, 1, 3, 4, 5, 6]; // 上学的月份：去掉暑假（7–8 月）和寒假（多在 2 月）
const homeRural = () => S.home.kind === 'rural';

// 农活按南北分：北方收麦子、掰玉米，南方插秧、收稻子，青藏高原种青稞、收青稞
const NORTH = new Set(['HE', 'SX', 'NM', 'LN', 'JL', 'HL', 'SD', 'HA', 'SN', 'GS', 'NX', 'XJ', 'BJ', 'TJ']);
const crop = () => {
  const p = S.home.p, early = calMonth() <= 7;
  if (p === 'QH' || p === 'XZ') return early ? '种青稞' : '收青稞';
  const n = NORTH.has(p); return early ? (n ? '收麦子' : '插秧') : (n ? '掰玉米' : '收稻子');
};
// 家里老人说的话（民族语言和方言，按老家的城市）在 content/origin.ts
/** 留守时在外打工的是谁（爸妈都在外 / 一方在外）；不在了是 null */
const outW = () => {
  const F = S.flags, f = S.fam;
  if (!F.lb || !F.lbWho || F.parDiv) return null;
  return F.lbWho === 'both' ? (bothParents() ? '爸妈' : null) : F.lbWho === 'dad' ? (f.dad.alive ? '爸爸' : null) : (f.mom.alive ? '妈妈' : null);
};
/** 在外打工的爸妈在哪座城市（出生时定好的 wloc） */
const workCity = (): Loc | null => { const f = S.fam; return f.dad.jk === 'migrant' && f.dad.wloc ? f.dad.wloc : f.mom.jk === 'migrant' && f.mom.wloc ? f.mom.wloc : null; };
/** 刚出生的弟弟妹妹 */
const babySib = () => S.fam.sibs.find(s => s.alive && s.age === 0 && (s.rel === '弟弟' || s.rel === '妹妹'));
/** 和你差不多同时上学的兄弟姐妹（县城的初中只供得起一个时） */
const schoolSib = () => S.fam.sibs.find(s => s.alive && s.age >= 4 && s.age <= 20 && Math.abs(s.age - S.age) <= 6);
/** 刚上大学：开学那年的秋天（9–12 月）。原来算到第二年年底，「大学报到那天」会写在大二 */
const inUni = () => (S.school === '本科' || S.school === '大专') && S.schoolEnd - calYear() === (S.school === '本科' ? 4 : 3) && calMonth() >= 9;
/** 那道童年抉择是几岁时定的，写成「两岁」「三岁」 */
const CN_N = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二', '十三', '十四'];
const atAge = (id: string) => CN_N[decAge(id) ?? 2] || '小';
/** 这一年刚上了第一份班 */
const firstJob = () => isWorking() && S.jobs.length === 1 && S.jobs[0].age === S.age;
/** 第一份工作的头一年（「领到第一个月工资」只在这时候写） */
const firstPay = () => isWorking() && S.jobs.length >= 1 && S.age - S.jobs[0].age <= 1;

// ===== 题库：每道题什么时候出现、按出身抽到的权重 =====
// a：年龄窗口；p：窗口里每年出现的概率（抽到的题就是这一生的童年，窗口里九成五以上要遇到）；m：只在这几个公历月份出现；c：出现时的条件
// w：出生时抽签的权重（0 是这一生抽不到；随迁的孩子家境按农村算，档位高也不抽奥数、兴趣班）；o：出身题（先从这些里抽一道）；lite：可以不弹窗、顺其自然定下的小事
// st：年龄段（0 学龄前、1 小学、2 十岁以后），g：同一类（兴趣班和奥数、留守的几道、农村的两道）——抽签时同段、同类的打折
interface KidQ { id: string; a: [number, number]; p: number; m?: number[]; c?: () => boolean; w: () => number; o?: 1; lite?: 1; st: number | (() => number); g?: string }
const KID: KidQ[] = [
  // 权重：原来几道最常见的（签字、第一次出门、捡钱包、幼儿园第一天、那双球鞋）一半以上的局都有，新玩家第四局就猜得到；压下来，一副牌里的题散一些
  { id: 'kidOut', a: [2, 3], p: 0.8, st: 0, lite: 1, w: () => 0.45 },
  // 幼儿园第一天：入园那个月由 schedule.ts 排（没上幼儿园的没有）
  { id: 'kidKg', a: [2, 5], p: 0, st: 0, w: () => rural() ? 0.35 : 0.45 },
  { id: 'kidClass', a: [5, 7], p: 0.7, st: 0, g: 'class', o: 1, c: () => !rural() && S.q >= 2 && !!parentsWord(), w: () => !rural() && !S.flags.mig && S.q >= 2 ? (S.q >= 4 ? 1.2 : 0.6) : 0 },
  // 跟爸妈去城里上学：快上小学的那个夏天
  { id: 'kidGoCity', a: [5, 7], p: 0.99, m: [5, 6, 7, 8], st: 0, g: 'lb', o: 1, w: () => S.flags.lb === 'both' ? 4 : 0,
    c: () => S.flags.lb === 'both' && bothParents() && !S.flags.parDiv && !S.school && calYear() === entryYear() && !!workCity() },
  // 两种话：民族语言、和普通话差得远的方言（粤闽客吴湘赣晋）常见；只是口音的（东北、华北）不问
  { id: 'kidTongue', a: [6, 9], p: 0.6, st: 1, o: 1, c: () => tongueW() > 0 && !!S.school, w: tongueW },
  { id: 'kidPet', a: [6, 11], p: 0.45, st: 1, lite: 1, c: () => !!S.school && S.done.pet == null, w: () => 0.6 },
  { id: 'kidWallet', a: [7, 10], p: 0.6, m: TERM, st: 1, lite: 1, c: () => !!S.school, w: () => 0.6 },
  { id: 'kidSummer', a: [6, 10], p: 0.5, m: [7, 8], st: 1, g: 'lb', o: 1, c: () => S.flags.lb === 'both' && !!parentsWord(), w: () => S.flags.lb === 'both' ? 1.5 : 0 },
  { id: 'kidNY', a: [5, 11], p: 0.5, m: [12, 1], st: 1, g: 'lb', o: 1, c: () => !!outW(), w: () => S.flags.lb ? 3 : 0 },
  { id: 'kidFight', a: [6, 12], p: 0.4, st: 1, c: () => bothParents() && !S.flags.parDiv && !S.flags.lb, w: () => S.flags.lb ? 0 : 0.7 },
  { id: 'kidOly', a: [8, 11], p: 0.6, m: TERM, st: 1, g: 'class', o: 1, c: () => !rural() && S.school === '小学' && !!parentsWord(),
    w: () => !rural() && !S.flags.mig && (S.q >= 4 || S.q >= 3 && S.loc.kind !== 'city') ? 1.5 : 0 },
  { id: 'kidFarm', a: [8, 12], p: 0.5, m: [5, 6, 9, 10], st: 1, g: 'farm', o: 1, c: () => rural() && homeRural() && !!S.school, w: () => S.rural && !S.flags.mig ? 1.5 : 0 },
  { id: 'kidSign', a: [8, 12], p: 0.5, m: TERM, st: 1, lite: 1, c: () => !!S.school, w: () => 0.65 },
  { id: 'kidBully', a: [8, 12], p: 0.5, m: TERM, st: 2, c: () => !!S.school, w: () => 1 },
  { id: 'kidMoney', a: [8, 13], p: 0.45, m: [1, 2], st: 2, lite: 1, w: () => 0.6 }, // 压岁钱：春节在 1 月下旬到 2 月中旬
  { id: 'kidCopy', a: [9, 13], p: 0.5, m: TERM, st: 2, lite: 1, c: () => !!S.school, w: () => 0.7 },
  // 球鞋是出身题：城里家境一般、又不说方言的孩子，出身题里几乎只剩它（原来四局里三局抽到）：权重压低，出身题本来就少的孩子也不一定先抽出身题（见 kidDeck）
  { id: 'kidShoes', a: [10, 13], p: 0.6, m: TERM, st: 2, lite: 1, o: 1, c: () => !!S.school, w: () => S.q <= 3 ? (S.rural ? 0.3 : 0.45) : 0 },
  // 县城的初中、回老家读初中：小学最后一年的春天
  { id: 'kidCounty', a: [10, 13], p: 0.99, m: [3, 4, 5, 6], st: 2, g: 'farm', o: 1, w: () => S.rural && !S.flags.mig ? 1.3 : 0,
    c: () => rural() && homeRural() && S.school === '小学' && calYear() === S.schoolEnd && !!(homeWord() || carer()) },
  { id: 'kidMigBack', a: [10, 13], p: 0.99, m: [3, 4, 5, 6], st: 2, o: 1, w: () => S.flags.mig ? 6 : 0,
    c: () => !!S.flags.mig && !S.flags.migBack && bothParents() && !S.flags.parDiv && S.school === '小学' && calYear() === S.schoolEnd && S.loc.city !== S.home.city },
  { id: 'kidCrush', a: [12, 14], p: 0.7, st: 2, c: () => !!S.school, w: () => 1 },
  // 补习班：「双减」后学科类校外培训的参与率约 13.5%（2023），之前约 24%–36%；城镇是农村的两倍多，收入最高的家庭五成以上（北大教育财政所）
  { id: 'tutor', a: [12, 14], p: 0.6, st: 2, g: 'class', o: 1, c: () => (S.school === '初中' || S.school === '高中') && !S.flags.tutor && !!parentsWord(), w: () => !rural() && !S.flags.mig && S.q >= 4 ? 0.8 : 0 },
  // 弟弟妹妹出生的下一个月（出生时就定好了在你几岁时出生，family.ts 的 planNextSib）
  { id: 'kidSib', a: [3, 12], p: 1, o: 1, c: () => !!babySib(), st: () => { const n = S.flags.nextSib ?? 0; return n < 6 ? 0 : n < 10 ? 1 : 2; },
    w: () => { const n = S.flags.nextSib; return n != null && n >= 3 && n <= 12 ? 1.5 : 0; } },
];

// ===== 抽签 =====
const DECK_N = 5;      // 会弹出来问你的（4 道时 14 岁前只剩三四个弹窗，开头太安静）
const ST_K = 0.45;     // 同一个年龄段已经有一道：权重乘这个
const G_K = 0.3;       // 同一类已经有一道
/** 这一局的童年抽到了哪几道（第一次用到时抽：出生那个月，出身都已经定好） */
export function kidDeck(): string[] {
  const F = S.flags;
  if (F.kidDeck) return F.kidDeck;
  const deck: string[] = [], stN = [0, 0, 0], gs = new Set<string>();
  const stOf = (q: KidQ) => typeof q.st === 'function' ? q.st() : q.st;
  const wt = (q: KidQ, k = 1) => q.w() * k * fpow(ST_K, stN[stOf(q)]) * (q.g && gs.has(q.g) ? G_K : 1);
  const draw = (qs: KidQ[], k: (q: KidQ) => number = () => 1) => {
    const ws = qs.filter(q => !deck.includes(q.id)).map(q => [q, wt(q, k(q))] as [KidQ, number]).filter(x => x[1] > 0);
    if (!ws.length) return null;
    const q: KidQ = wpick(ws);
    deck.push(q.id); stN[stOf(q)]++; if (q.g) gs.add(q.g);
    return q;
  };
  // 先抽一道出身题；出身题多的（留守又是农村的、随迁的）有机会再抽一道
  // 出身题少的（城里、家境一般、不说方言的：出身题里只剩那双球鞋）不一定先抽一道出身题，原来这样的孩子个个抽到球鞋
  const org = KID.filter(q => q.o), orgW = org.reduce((t, q) => t + wt(q), 0);
  if (chance(Math.min(1, orgW / 0.9)) && draw(org)) {
    const rest = org.filter(q => !deck.includes(q.id)).reduce((t, q) => t + wt(q), 0);
    if (rest > 0 && chance(Math.min(0.7, rest / 4))) draw(org);
  }
  while (deck.length < DECK_N && draw(KID, q => q.o ? 0.5 : 1));
  const lite = KID.filter(q => q.lite && !deck.includes(q.id) && q.w() > 0).map(q => [q.id, q.w()]);
  F.kidQuiet = lite.length ? wpick(lite) : undefined;
  return F.kidDeck = deck;
}
/** 这道题这一局会不会出现（弹出来的，或者顺其自然定下的） */
export const inDeck = (id: string) => kidDeck().includes(id) || S.flags.kidQuiet === id;
/** 每个月开始时（decisions.ts 的 monthDecisions）：这个月该出现的童年抉择 */
export function kidDecisions(): string[] {
  const a = S.age, d: string[] = [];
  if (a > 14) return d;
  kidDeck();
  for (const c of KID) {
    if (c.id === 'kidKg' || !(inDeck(c.id) || c.id === 'tutor')) continue;
    if (a < c.a[0] || a > c.a[1] || !once(c.id)) continue;
    if (c.m && !c.m.includes(calMonth())) continue;
    if (c.c && !c.c()) continue;
    if (yearly(c.id, c.p, c.m ? c.m.length : 12)) d.push(c.id);
  }
  return d;
}
/** 爸妈离婚时你说过跟谁（kidFight）：八周岁以上的子女，判给谁要尊重本人的意愿（《民法典》第 1084 条）。events.ts 的 parentsDivorce 用 */
export const kidSays = (): 'mom' | 'dad' | null => { const k = kp('kidFight'); return S.age >= 8 && (k === 'mom' || k === 'dad') ? k : null; };
/** 去县城读初中（schedule.ts 写小学毕业那一条用） */
export const countyMid = () => kp('kidCounty') === 'county';
// 顺其自然定下的那一道：不弹窗
const q = (id: string) => () => S.flags.kidQuiet === id;
/** 顺其自然定下的那一道没有弹窗，时间线上只有结果：前面补一句当时的情形 */
const lead = (id: string, setup: (ctx: any) => string, fn: (k: string, ctx: any) => any) => (k: string, ctx: any) => {
  const r = fn(k, ctx);
  if (!r || S.flags.kidQuiet !== id) return r;
  const t = setup(ctx);
  return typeof r === 'string' ? t + r : { ...r, t: t + r.t };
};

// ===== 抉择 =====
// 选项上画成几率的那几下（估计）：等到了失主、纸条回了「我也是」、朋友保住了秘密。
// 站出来挨不挨打、抄作业被不被看出来不画：挨了打那个同学照样成了朋友，被看出来也只是罚抄，不算这一条路「没成」
const WALLET_BACK = 0.5, CRUSH_NOTE = 0.4, CRUSH_FRIEND = 0.5;
export const KID_DEC = {
  kidOut: {
    quiet: q('kidOut'),
    build: () => {
      const w = carer();
      return {
        title: '外面的世界', body: rural() ? `${w}第一次带你去镇上赶集。那里有很多小孩、很多狗，喇叭里一遍一遍地喊着大甩卖。` : `${w}第一次带你去广场。那里有很多小孩、很多狗，音乐响得震耳朵。`,
        choices: [
          { k: 'run', label: '挣脱大人的手，跑过去', sub: '人际↑ 摔一跤', w: 2, tilt: { e: 0.5, r: 0.3 } },
          { k: 'hide', label: '躲在大人身后偷偷看', sub: '人际↑一点 幸福↑一点', w: 2, tilt: { e: -0.4, r: -0.2 } },
          { k: 'cry', label: '哭着要回家', sub: `幸福↓ 被${w}一路抱回家`, w: 1, tilt: { n: 0.5 } },
        ],
      };
    },
    apply: lead('kidOut', () => `${carer()}第一次带你去${rural() ? '镇上赶集' : '广场'}。`, k => {
      mark('kidOut', k); kx().out = rural() ? '集上' : '广场上';
      shape(k === 'run' ? { e: 0.12, r: 0.1, n: -0.06 } : k === 'hide' ? { e: -0.12, r: -0.1 } : { n: 0.12 });
      if (k === 'run') { eff({ so: 2, hl: -1 }); return '你冲进一群小孩里，摔了一跤，膝盖蹭破了皮，爬起来接着跑。回家的时候，你已经认识了三个小朋友。'; }
      if (k === 'hide') { eff({ so: 1, h: 1 }); return '你攥着大人的衣角看了好久。快回家的时候，终于有个小孩过来拉你一起玩。'; }
      const w = carer(); eff({ h: -1 }); if (isPar(w)) nearPar(2);
      return `一只大狗朝你跑过来，你吓得大哭，${w}把你一路抱回了家。那天之后，你见到狗就绕着走。`;
    }),
  },
  kidKg: {
    build: () => {
      const w = carer();
      return {
        title: '幼儿园第一天', body: `${w}把你交给老师，转身要走。`,
        choices: [
          { k: 'cry', label: '抱着门框大哭', sub: `幸福↓ 更黏${w}`, w: 2, tilt: { n: 0.5 } },
          { k: 'teacher', label: '拉着老师的手走进去', sub: '人际↑ 成了老师的小跟班', w: 1.5, tilt: { a: 0.4, c: 0.3 } },
          { k: 'toy', label: '看见一屋子玩具，头也不回', sub: `幸福↑ ${w}有点失落`, w: 1.5, tilt: { r: 0.4, n: -0.3 } },
        ],
      };
    },
    apply: k => {
      const w = carer(); mark('kidKg', k); kx().kg = w;
      shape(k === 'cry' ? { n: 0.12, e: -0.08 } : k === 'teacher' ? { a: 0.03, c: 0.03, r: -0.1, n: -0.06 } : { e: 0.1, r: 0.1, n: -0.1 });
      if (k === 'cry') { eff({ h: -1 }); if (isPar(w)) nearPar(2); return `你哭了一整个上午，${w}在窗外站到中午才走。第二天还是哭，第三天就和同桌抢起了积木。`; }
      if (k === 'teacher') { eff({ so: 1 }); return '你一直跟在老师身边，帮着发小饼干。放学时老师夸你最乖。'; }
      eff({ h: 1 }); return `你扑向那一屋子玩具。放学${w}来接你，你还不想走。`;
    },
  },
  kidClass: {
    build: () => {
      const fee = r100(placeInc() * 0.06), pf = r100(placeInc() * 0.15);
      return {
        title: '兴趣班', body: `${homeWord()}说${S.school ? '' : '上小学前'}要给你报一个兴趣班，问你想学什么。`, fact: '城镇家庭的课外班开销，常常是孩子教育支出里最大的一块',
        choices: [
          { k: 'draw', label: '画画', sub: `幸福↑ 学识↑一点 一年约${wan(fee)}`, w: 2, tilt: { e: -0.3 } },
          { k: 'piano', label: '钢琴', sub: `学识↑ 每天练半小时 一年约${wan(pf)}`, w: S.q >= 4 ? 2 : 0.5, tilt: { c: 0.4 } },
          { k: 'swim', label: '游泳', sub: `健康↑ 一年约${wan(fee)}`, w: 1.5, tilt: { r: 0.3, e: 0.2 } },
          { k: 'none', label: '什么都不想学', sub: '幸福↑ 家里省下这笔钱', w: 1, tilt: { c: -0.4 } },
        ], ctx: { fee, pf },
      };
    },
    apply: (k, ctx) => {
      mark('kidClass', k);
      shape(k === 'draw' ? { e: -0.06, r: -0.06 } : k === 'piano' ? { c: 0.1 } : k === 'swim' ? { e: 0.08, r: 0.08 } : { c: -0.1 });
      if (k === 'draw') { eff({ h: 1, kn: 0.5, money: -ctx.fee }); return '每个周末去画画班。你画的太阳总是带着一张笑脸。'; }
      if (k === 'piano') { eff({ kn: 1, h: -1, money: -ctx.pf }); return `开始学钢琴。每天练半个小时，${carer()}坐在旁边盯着。`; }
      if (k === 'swim') { eff({ hl: 2, money: -ctx.fee }); return '学会了游泳，呛了好几口水，最后能一口气游二十五米。'; }
      eff({ h: 1 }); return `${homeWord() || '家里'}拗不过你，什么班都没报。周末你在楼下玩到天黑。`;
    },
  },
  kidOly: {
    build: () => {
      const w = homeWord(), fee = r100(placeInc() * 0.12);
      return {
        title: '奥数班', body: `${w}听说小升初要看杯赛证书，给你报了一个奥数班，又问你要不要再加一个，周六周日都排满。`,
        fact: '「双减」以后，不少学科类培训改头换面成了「素质班」和一对一',
        choices: [
          { k: 'all', label: '两个班都上，冲杯赛', sub: `学识↑↑ 幸福↓ 一年约${wan(fee * 2)}`, w: S.q >= 5 ? 1.6 : 1, tilt: { c: 0.5, n: 0.2 } },
          { k: 'one', label: '只上一个', sub: `学识↑ 一年约${wan(fee)}`, w: 2, tilt: { a: 0.2 } },
          { k: 'no', label: '哭着说一个都不去', sub: `幸福↑ 和${w}闹僵了一阵`, w: 0.8, tilt: { c: -0.4, r: 0.2 } },
        ], ctx: { fee, w },
      };
    },
    apply: (k, ctx) => {
      mark('kidOly', k);
      if (k === 'all') { eff({ kn: 3, h: -3, money: -ctx.fee * 2 }); shape({ c: 0.1, n: 0.06 }); return '周六上午奥数，下午英语，周日上午再来一节奥数。你在培训机构楼下的便利店里吃了一年的饭团。'; }
      if (k === 'one') { eff({ kn: 1.5, money: -ctx.fee }); shape({ c: 0.04 }); return '只上了一个奥数班。周日下午还是你自己的，你在楼下踢球踢到天黑。'; }
      eff({ h: 2 }); nearPar(-4); shape({ c: -0.08, r: 0.06 });
      return `你哭着说一个都不去，${ctx.w}气得一个星期没怎么跟你说话。最后班还是退了。`;
    },
  },
  tutor: {
    // 没抽到的：顺其自然地定（家里定），时间线上只写报了的
    quiet: () => !kidDeck().includes('tutor'),
    build: () => {
      const fee = tutorFee();
      return {
        title: '补习班', body: `${homeWord()}打听到一个${S.school === '高中' ? '高考' : '中考'}补习班，问你要不要去。周末和晚上都要上课。`,
        fact: '排除家境和原来成绩的影响后，多数研究发现补习对成绩的作用很小或不显著',
        choices: [
          { k: 'yes', label: '去上', sub: `学识↑一点 每年约${wan(fee)} 周末没了`, w: (rural() ? 0.4 : 1) * (S.q >= 5 ? 2.5 : S.q === 4 ? 1.2 : S.q === 3 ? 0.6 : 0.2), tilt: { c: 0.4 } },
          { k: 'no', label: '不去了', sub: `周末是自己的 家里省下约${wan(fee)}`, w: 2, tilt: { c: -0.2 } },
        ],
      };
    },
    apply: k => {
      mark('tutor', k);
      const asked = kidDeck().includes('tutor');
      if (k === 'no') return asked ? '你说不用了，周末还是自己在家写作业。' : null;
      S.flags.tutor = calYear(); eff({ money: -tutorFee(), h: -1 });
      return asked ? '报了补习班。每周六上午、周三晚上去，坐在一屋子同样背着书包的人中间。' : `${homeWord()}给你报了一个补习班。每周六上午、周三晚上去，坐在一屋子同样背着书包的人中间。`;
    },
  },
  kidShoes: {
    card: 'itch', cardM: 3, // 「今年」的一张牌（cards.ts）：一季里没理会，按性格顺其自然
    quiet: q('kidShoes'),
    build: () => {
      const w = homeWord() || carer(), boy = S.sex === 'M', price = rural() ? (S.q <= 1 ? 300 : 450) : S.q <= 1 ? 600 : 900;
      return {
        title: '那双球鞋', body: `班里的${boy ? '男生' : '女生'}都在穿一款${boy ? '篮球鞋' : '白色的运动鞋'}，一双要${price}块。你跟${w}提了一句，${ta(w)}问了价钱，半天没说话。`,
        choices: [
          { k: 'want', label: '缠着要', sub: `幸福↑ 家里少${price}块`, w: 1.5, tilt: { a: -0.3, r: 0.2 } },
          { k: 'skip', label: '说「算了，我不要了」', sub: '幸福↓ 家里省下这笔钱', w: 1.5, tilt: { a: 0.4, n: 0.2 } },
          { k: 'save', label: '自己攒零花钱买', sub: '要攒大半年 买到的时候已经不流行了', w: 1, tilt: { c: 0.5 } },
        ], ctx: { price, w },
      };
    },
    apply: lead('kidShoes', ctx => `班里的${S.sex === 'M' ? '男生' : '女生'}都在穿一款${S.sex === 'M' ? '篮球鞋' : '白色的运动鞋'}，一双要${ctx.price}块。`, (k, ctx) => {
      mark('kidShoes', k); const w = kx().shoes = ctx.w;
      if (k === 'want') { eff({ h: 2, money: -ctx.price }); shape({ a: -0.06 }); return `你缠了好几天，${w}最后还是给你买了。你穿着新鞋去学校，一整天都低头看脚。那个月家里的菜里，很少见到肉。`; }
      if (k === 'skip') { eff({ h: -2 }); shape({ a: 0.06, n: 0.05 }); return `你说不要了。${w}像是松了口气，又像是有点难受。那双鞋，你在别人脚上看了一整个学期。`; }
      eff({ h: 1 }); shape({ c: 0.08 });
      return '你每天省下早饭钱，攒了大半年，终于买到了那双鞋。那时候班里已经没人穿这款了，你还是穿得很爱惜，下雨天都舍不得穿。';
    }),
  },
  kidFarm: {
    build: () => {
      const w = carer(), c = crop(), save = r100(placeInc(S.home) * 0.04);
      return {
        title: '农忙', body: `${c}的时候，学校放了几天农忙假。${w}说今年请不起人，要你也下地。`,
        choices: [
          { k: 'help', label: '下地帮忙', sub: `家里省下约${wan(save)}工钱 健康↑ 作业没写完`, w: 2.5, tilt: { a: 0.4, c: 0.2 } },
          { k: 'study', label: '在家写作业', sub: `学识↑ ${w}一个人干到天黑`, w: 1, tilt: { c: 0.3, a: -0.3 } },
          { k: 'earn', label: '去邻居家帮工，挣点零花钱', sub: '挣几十块钱 晒脱一层皮', w: 0.8, tilt: { r: 0.4, e: 0.2 } },
        ], ctx: { w, c, save },
      };
    },
    apply: (k, ctx) => {
      mark('kidFarm', k); const X = kx(); X.farm = ctx.w; X.crop = ctx.c;
      S.done.farmHelp = S.age; // 这一年和明年不再写「农忙时请假回家帮忙」（events.ts 的 farmHelp，gap 2）
      if (k === 'help') { eff({ money: ctx.save, hl: 1, kn: -0.5 }); if (isPar(ctx.w)) nearPar(3); shape({ a: 0.06, c: 0.04 }); return `你跟着${ctx.w}在地里${ctx.c}，从天亮干到天黑。手上磨出了两个血泡，晚上趴在床上就睡着了。`; }
      if (k === 'study') { eff({ kn: 1, h: -1 }); shape({ c: 0.05, a: -0.04 }); return `你在家写了三天作业。${ctx.w}每天天不亮就出门，天黑了才回来，端碗的手一直在抖。`; }
      const x = X.earn = ri(4, 8) * 10; eff({ h: 1, hl: 0.5 }); shape({ r: 0.06, e: 0.04 });
      return `你去邻居家帮着${ctx.c}，干了三天，挣了${x}块钱。你把钱叠得整整齐齐，压在了枕头底下。`;
    },
  },
  kidCounty: {
    fork: true,
    build: () => {
      const fee = r100(placeInc(S.home) * 0.25), sib = schoolSib(), w = homeWord() || carer();
      const body = `小学快毕业了。县城的初中来乡里招生：去那边读要住校，学费加生活费一年约${wan(fee)}；镇上的初中离家近，不用花什么钱。`
        + (sib && S.q <= 3 ? `${w}算了一晚上的账：家里还要供${sib.rel}${sib.age > S.age ? '读书' : '以后上学'}，两个人都去县城，供不起。` : '');
      return {
        title: '县城的初中', body,
        choices: [
          { k: 'county', label: '去县城读', sub: `学识↑ 住校，一周回一次家 家里一年多花约${wan(fee)}`, w: (S.q >= 3 ? 1.5 : 0.8) * (S.st.kn > 55 ? 1.5 : 1), tilt: { r: 0.3, c: 0.3 } },
          { k: 'town', label: '在镇上读', sub: sib && S.q <= 3 ? `离家近 钱留给${sib.rel}` : '离家近 家里省下这笔钱', w: 2, tilt: { a: 0.3, r: -0.3 } },
        ], ctx: { fee, sib: sib && S.q <= 3 ? S.fam.sibs.indexOf(sib) : -1, w },
      };
    },
    apply: (k, ctx) => {
      mark('kidCounty', k); kx().csib = ctx.sib;
      const sib = S.fam.sibs[ctx.sib];
      if (k === 'county') {
        eff({ kn: 3, h: -2, money: -ctx.fee * 3 }); shape({ r: 0.06, e: -0.03 });
        return `定下来去县城读初中。${ctx.w}${homeRural() ? '把家里的猪卖了一头' : '找亲戚借了一笔'}，凑齐了第一年的钱。${sib ? `${sib.rel}什么都没说。` : ''}`;
      }
      eff({ h: 1 }); shape({ a: 0.05 });
      // 留在镇上、留在老家、留在城里：维持现状，是岔路口但不是人生大事（small）
      return { t: sib ? `你留在镇上读初中，每天骑二十分钟车。家里的钱，留给了${sib.rel}。` : '你留在镇上读初中，每天骑二十分钟车。县城那份招生简章，被你折起来夹在了课本里。', small: 1 };
    },
  },
  kidSib: {
    build: () => {
      const s = babySib(); if (!s) return null;
      const w = S.fam.mom.alive ? '妈妈' : carer();
      return {
        title: '家里多了一个人', body: `${s.rel}出生以后，家里天天来人，大人们围着摇篮说话，谁都没顾上问你一句。${w}朝你招手：「来，抱抱${s.rel}。」`,
        choices: [
          { k: 'hold', label: '小心地抱过来', sub: `和${s.rel}亲 以后放了学要帮着带`, w: 2, tilt: { a: 0.4 } },
          { k: 'sulk', label: `躲回房间：「我不要${s.rel}」`, sub: `幸福↓ 和${s.rel}生分`, w: 1, tilt: { n: 0.4, a: -0.3 } },
          { k: 'gift', label: '把最喜欢的玩具放进摇篮', sub: '幸福↓一点 大人都夸你懂事（人际↑）', w: 1, tilt: { a: 0.3, e: -0.2 } },
        ], ctx: { i: S.fam.sibs.indexOf(s) },
      };
    },
    apply: (k, ctx) => {
      mark('kidSib', k); kx().sib = ctx.i;
      const s = S.fam.sibs[ctx.i], r = s.rel;
      if (k === 'hold') { eff({ so: 1, kn: -0.5 }); shape({ a: 0.08 }); return `你抱得很僵，${r}却不哭了。从那以后，你放学回家的第一件事，是去看摇篮。`; }
      if (k === 'sulk') { eff({ h: -2 }); shape({ n: 0.08, a: -0.05 }); return '你把门一关，在被子里躲了一下午。晚饭的时候，没人发现你没出来。'; }
      const g = kx().gift = pick(['那只旧小熊', '那辆小汽车', '那只会唱歌的小鸭子']);
      eff({ h: -1, so: 1 }); shape({ a: 0.06 });
      return `你把${g}放进了摇篮。${r}攥着它不撒手，大人们都笑了，说你懂事。`;
    },
  },
  kidTongue: {
    build: () => {
      const lang = tongue(); if (!lang) return null;
      const lb2 = S.flags.lb === 'both' && !!S.flags.carer, g = lb2 ? S.flags.carer : homeRural() ? '奶奶' : '外婆', minor = !!LANG[S.eth];
      // 老人在哪：留守的、和老人住在一起的就在家里；跟着爸妈在外地的，放假回老家才见得到
      const where = lb2 || S.fam.gp ? '回到家' : S.flags.mig && S.loc.city !== S.home.city ? '放假回老家' : `周末去${g}家`;
      return {
        title: '两种话',
        body: tongueBody(lang, g, where),
        choices: [
          { k: 'both', label: `回家跟${g}说${lang}`, sub: `两种话都会说（人际↑） 作文里老冒出${lang}的说法`, w: minor ? 2 : 1.2, tilt: { a: 0.3, e: 0.2 } },
          { k: 'pth', label: '在家也说普通话', sub: `作文写得顺（学识↑） ${g}的话慢慢${tongueKind() === 'near' ? '说不地道了' : '听不太懂了'}`, w: 1.2, tilt: { c: 0.3, a: -0.2 } },
        ], ctx: { lang, g },
      };
    },
    apply: (k, ctx) => {
      mark('kidTongue', k); const X = kx(); X.lang = ctx.lang; X.gma = ctx.g;
      if (k === 'both') { eff({ so: 1, h: 1, kn: -0.5 }); return `你跟着${ctx.g}说${ctx.lang}，越说越溜。${ctx.g}高兴，吃饭的时候总多给你夹一筷子菜。`; }
      eff({ kn: 1, h: -1 });
      // 口音重的官话（四川话、云南话……）听得懂，只是说不地道；差得远的方言、民族语言才要人翻译
      if (tongueKind() === 'near') return `你在家也说普通话。${ctx.g}笑你“拿腔拿调”，说着说着，也跟着你说起了普通话，说得比你还别扭。`;
      return `你在家也说普通话。${ctx.g}跟你说话，要${homeWord() || '大人'}在旁边翻译，后来${ta(ctx.g)}跟你说的话就少了。`;
    },
  },
  kidNY: {
    build: () => {
      const w = outW(); if (!w) return null;
      const t = ta(w), you = w === '爸妈' ? '你们' : '你', earn = r100(placeInc(S.home) * 0.1), fare = r100(placeInc(S.home) * 0.03), g = carer();
      return {
        title: '今年过年', body: `腊月里，在外打工的${w}打来电话：厂里过年加班给三倍工资，今年就不回来了。电话那头很吵，${t}问你想不想${t}。`,
        choices: [
          { k: 'back', label: `在电话里哭，要${t}回来`, sub: `${w}请假回来过年 家里少挣约${wan(earn)}`, w: 1.5, tilt: { n: 0.3, a: -0.2 } },
          { k: 'fine', label: `说「没事，${you}好好挣钱」`, sub: `家里多挣约${wan(earn)} 又一个人过年（幸福↓）`, w: 1.5, tilt: { a: 0.4, n: 0.2 } },
          { k: 'go', label: `说「那我去找${t}」`, sub: `路费约${wan(fare)} 在出租屋里过年 ${g}一个人在家`, w: 1, tilt: { r: 0.4, e: 0.2 } },
        ], ctx: { w, earn, fare, g, city: workCity()?.city || '城里' },
      };
    },
    apply: (k, ctx) => {
      mark('kidNY', k); kx().city = ctx.city; kx().ny = ctx.w;
      S.done.lbSpring = S.age; // 这一年和明年不再写「过年了，爸妈从外地回来」（gap 2）
      const t = ta(ctx.w);
      if (k === 'back') { eff({ money: -ctx.earn, h: 3 }); nearPar(4); return `你在电话里哭得说不出话。腊月二十八，${ctx.w}背着大包小包进了门，${t}瘦了，也黑了。过完正月十五，${t}又走了。`; }
      if (k === 'fine') { eff({ money: ctx.earn, h: -3 }); shape({ a: 0.06, n: 0.06 }); return `挂了电话，${ctx.g}摸了摸你的头。年三十晚上，你和${ctx.g}守着电视，${ctx.w}在视频里给你发了一个红包。`; }
      eff({ money: -ctx.fare, h: 1, so: -1 }); shape({ r: 0.06 });
      return `你坐了一夜的火车去${ctx.city}找${ctx.w}。${t}住的出租屋只放得下一张床，年夜饭是在厂门口的小饭馆吃的。${ctx.g}一个人在老家过了年。`;
    },
  },
  kidSummer: {
    build: () => {
      const w = homeWord(), fare = r100(placeInc(S.home) * 0.03), g = carer();
      return {
        title: '暑假', body: `${w}打电话来，问你暑假要不要去${bothParents() ? '他们' : S.fam.mom.alive ? '她' : '他'}打工的城市。`,
        choices: [
          { k: 'go', label: '去', sub: `能见到${w} 路费约${wan(fare)} 白天一个人在出租屋`, w: 3, tilt: { r: 0.3, e: 0.2 } },
          { k: 'stay', label: `留在家里陪${g}`, sub: `${g}不用一个人过暑假（人际↑） 又见不到${w}（幸福↓）`, w: 1, tilt: { a: 0.4 } },
        ], ctx: { fare, g },
      };
    },
    apply: (k, ctx) => {
      mark('kidSummer', k); kx().gma = ctx.g; kx().city = workCity()?.city || kx().city;
      shape(k === 'go' ? { r: 0.06, a: -0.04 } : { a: 0.12, r: -0.15 });
      if (k === 'go') { eff({ h: 1, money: -ctx.fare }); return `坐了一夜的火车到了城里。${homeWord()}白天上班，你一个人在出租屋里看电视，晚上${bothParents() ? '一家人' : '两个人'}挤在一张床上。`; }
      eff({ so: 1, h: -1 }); return `留在了家里。暑假里，你和${ctx.g}一起去地里，晚上坐在院子里乘凉。`;
    },
  },
  kidGoCity: {
    fork: true,
    build: () => {
      const L = workCity(); if (!L) return null;
      const fee = r100(placeInc(L) * 0.15), g = carer();
      return {
        title: '去城里上学', body: `快上小学了。${homeWord()}在${L.city}打工这几年攒下了一点钱，说可以把你接过去上学。没有${L.city}的户口，要办一摞证明，借读、租房一年多花约${wan(fee)}。${g}嘴上说「去吧去吧」，晚上一直没睡着。`,
        choices: [
          { k: 'go', label: '跟爸妈去城里', sub: `天天见到爸妈 一年多花约${wan(fee)} 中考多半还要回老家考`, w: 1.3, tilt: { r: 0.4, e: 0.2 } },
          { k: 'stay', label: `留在${g}身边`, sub: `${g}不用一个人过 还是留守（幸福↓ 学识↓）`, w: 1, tilt: { a: 0.4, r: -0.3 } },
        ], ctx: { L, fee, g },
      };
    },
    apply: (k, ctx) => {
      mark('kidGoCity', k); const X = kx(); X.city = ctx.L.city; X.gma = ctx.g;
      if (k === 'go') {
        const F = S.flags; F.lb = undefined; F.lbWho = undefined; F.mig = 1;
        moveTo(ctx.L); eff({ money: -ctx.fee, h: 3 }); shape({ e: 0.08, n: -0.06 });
        return `八月底，你跟着${homeWord()}去了${ctx.L.city}。出租屋在城中村，楼和楼挨得很近，白天也要开灯。${ctx.g}送你们到车站，在站台上站了很久。`;
      }
      eff({ so: 1 }); shape({ a: 0.08, n: 0.05 });
      return { t: `你留在了老家。开学那天，是${ctx.g}送你去的学校。${homeWord()}在电话里说，等你大一点再说。`, small: 1 };
    },
  },
  kidMigBack: {
    fork: true,
    build: () => {
      const fee = r100(placeInc() * 0.3), g = S.flags.carer || (homeRural() ? '奶奶' : '外婆');
      return {
        title: '回老家读书', body: `小学快毕业了。没有${S.loc.city}的户口，公办初中进不去，以后中考还得回${placeName(S.home)}考。${homeWord()}商量了好几个晚上：送你回老家读初中，跟着${g}过；还是留在这边读民办，一年学费约${wan(fee)}。`,
        choices: [
          { k: 'home', label: '回老家读初中', sub: `早点适应老家的课本（学识↑） 家里省下学费 见不到爸妈（幸福↓）`, w: S.q <= 2 ? 2 : 1.2, tilt: { a: 0.3, r: -0.2 } },
          { k: 'stay', label: `留在${S.loc.city}读民办`, sub: `跟爸妈在一起 一年学费约${wan(fee)} 中考多半还要回去`, w: 1.2, tilt: { r: 0.2, n: 0.2 } },
        ], ctx: { fee, g, city: S.loc.city },
      };
    },
    apply: (k, ctx) => {
      mark('kidMigBack', k); const X = kx(); X.city = ctx.city; X.gma = ctx.g;
      if (k === 'home') {
        const F = S.flags; F.lb = 'both'; F.lbWho = 'both'; F.carer = ctx.g; F.migBack = 1; // 中考不用再回去考（decisions.ts 的 zhongkao）
        moveTo(S.home); eff({ kn: 1, h: -3 }); shape({ n: 0.08 });
        return `九月，你回到了${placeName(S.home)}，跟着${ctx.g}过。老家的同学听你说话，笑你「一股城里腔」。${homeWord()}留在了${ctx.city}。`;
      }
      eff({ money: -ctx.fee * 3, h: 1 });
      return { t: `你留在${ctx.city}，读了一所民办初中。班上一半的同学和你一样，户口都不在这里。`, small: 1 };
    },
  },
  kidFight: {
    build: () => {
      const mom = chance(0.7), A = mom ? '妈妈' : '爸爸', B = mom ? '你爸' : '你妈';
      return {
        title: '跟谁', body: `半夜，爸妈又吵起来了，${homeRural() ? '堂屋' : '客厅'}里摔碎了一个碗。${A}推开你的房门，红着眼睛问：「要是我和${B}离婚，你跟谁？」`,
        choices: [
          { k: 'mom', label: '「跟妈妈」', sub: `幸福↓ 真离了，多半跟着妈妈${mom ? '' : ' 爸爸听了一愣'}`, w: 1.6, tilt: { a: 0.2 } },
          { k: 'dad', label: '「跟爸爸」', sub: `幸福↓ 真离了，多半跟着爸爸${mom ? ' 妈妈听了一愣' : ''}`, w: 1, tilt: { r: 0.2 } },
          { k: 'none', label: '捂住耳朵：「我谁也不跟」', sub: '幸福↓↓ 那天晚上，他们没再吵', w: 1.2, tilt: { n: 0.4 } },
        ], ctx: { A, mom },
      };
    },
    apply: (k, ctx) => {
      mark('kidFight', k);
      if (k === 'none') {
        eff({ h: -3 }); shape({ n: 0.1 });
        S.done.parentFight = S.age; // 之后三年不再写爸妈吵架（gap 3）
        return `你捂着耳朵哭，哭到打嗝。${ctx.A}在床边坐了很久，客厅里没了声音。后来好一阵子，家里都很安静。`;
      }
      eff({ h: -2 }); shape({ n: 0.06 });
      const same = (k === 'mom') === ctx.mom, other = ctx.mom ? '爸爸' : '妈妈';
      return same ? `${ctx.A}抱着你哭了很久。客厅里，${other}一个人坐到了天亮。` : `${ctx.A}愣了一下，没说话，关上门出去了。那天晚上，你听见${ctx.A}在阳台上打了很久的电话。`;
    },
  },
  kidSign: {
    card: 'itch', cardM: 3, // 「今年」的一张牌（cards.ts）：一季里没理会，按性格顺其自然
    quiet: q('kidSign'),
    build: () => {
      const lb2 = S.flags.lb === 'both', w = carer(), far = homeWord() || '爸妈', gp = !lb2 && S.fam.gp ? (homeRural() ? '爷爷' : '外公') : null;
      const choices = lb2 ? [
        { k: 'honest', label: `打视频给${far}，让${ta(far)}看分数`, sub: '隔着屏幕挨一顿骂（幸福↓） 错题有人管了（学识↑）', w: 1, tilt: { c: 0.4, a: 0.2 } },
        { k: 'grand', label: `拿给${w}签`, sub: `${w}不识几个字，签了个「阅」 错题没人管`, w: 2, tilt: { a: -0.1 } },
        { k: 'forge', label: '自己模仿大人签', sub: '躲过一顿骂 心里一直发虚', w: 1, tilt: { c: -0.4, r: 0.3 }, noWhy: true },
      ] : [
        { k: 'honest', label: `老老实实拿给${w}`, sub: `挨一顿骂（幸福↓） ${w}陪你把错题过了一遍（学识↑）`, w: 2, tilt: { c: 0.4, a: 0.2 } },
        { k: 'forge', label: `模仿${w}的签名`, sub: '躲过一顿骂 心里一直发虚', w: 1, tilt: { c: -0.4, r: 0.3 }, noWhy: true },
        ...(gp ? [{ k: 'grand', label: `拿给${gp}签`, sub: `${gp}看都没看就签了 错题没人管`, w: 1, tilt: { a: -0.1 } }] : []),
      ];
      return {
        title: '家长签字',
        body: lb2 ? `期中考试考砸了，卷子要家长签字。${far}在外地，${w}不识几个字。` : `期中考试考砸了，卷子要家长签字，明天就交。${w}在厨房里做饭，你攥着卷子在门口站了半天。`,
        choices, ctx: { w, far, gp: lb2 ? w : gp },
      };
    },
    apply: lead('kidSign', () => '期中考试考砸了，卷子要家长签字。', (k, ctx) => {
      mark('kidSign', k); kx().sign = k === 'grand' ? ctx.gp : ctx.w;
      if (k === 'honest') { eff({ h: -2, kn: 1 }); shape({ c: 0.06 }); return S.flags.lb === 'both' ? `视频那头，${ctx.far}看了半天分数，说了你一顿，又让你把错题一道一道念给${ta(ctx.far)}听。` : `${ctx.w}看了一眼分数，脸就沉了下来。骂完了，饭也凉了，${ta(ctx.w)}又拉着你把错题过了一遍。`; }
      if (k === 'grand') { eff({ h: 1, kn: -0.5 }); return `${ctx.gp}戴上老花镜，在分数旁边一笔一画地签了个「阅」。那张卷子上的错题，后来谁也没再看过。`; }
      eff({ kn: -0.5 }); shape({ c: -0.1, n: 0.06 });
      return `你照着作业本上的签名，在草稿纸上练了二十遍，才敢签上去。第二天交卷子的时候，你的手心全是汗。`;
    }),
  },
  kidPet: {
    card: 'itch', cardM: 3, // 「今年」的一张牌（cards.ts）：一季里没理会，按性格顺其自然
    quiet: q('kidPet'),
    build: () => {
      const dog = rural() || chance(0.35), an = dog ? '小狗' : '小猫', w = carer();
      return {
        title: dog ? '跟回家的小狗' : '跟回家的小猫',
        body: `放学路上，一只${an}跟了你一路，${dog ? '你走它就走，你停它就停' : '一直细细地叫'}。${w}${rural() ? '说家里养不起闲嘴' : '说楼里不让养，也没人有空管'}。`,
        choices: [
          { k: 'beg', label: `抱回家，求${w}收下`, sub: '幸福↑ 挨一顿说 以后喂它全归你', w: 1.5, tilt: { r: 0.2, a: 0.2 } },
          { k: 'hide', label: rural() ? '偷偷养在柴房里' : '偷偷养在楼道的纸箱里', sub: '能偷偷养一阵子 被发现了就得送走', w: 1, tilt: { n: 0.2, r: 0.3 } },
          { k: 'leave', label: '摸摸它，把它留在原地', sub: '幸福↓ 回头看了好几次', w: 1.2, tilt: { a: -0.2, c: 0.2 } },
        ], ctx: { dog, an, w },
      };
    },
    apply: lead('kidPet', ctx => `放学路上，一只${ctx.an}跟了你一路。`, (k, ctx) => {
      mark('kidPet', k); const X = kx(); X.dog = ctx.dog ? 1 : 0;
      S.done.pet ??= S.age; // 不再写「家里的狗生了一窝小狗」「养了一只小猫」（events.ts 的 pet，只发生一次）
      if (k === 'leave') { eff({ h: -1 }); shape({ c: 0.04 }); return '你摸了摸它，转身走了。走到路口回头，它还蹲在原地。'; }
      const n = X.pet = pick(ctx.dog ? ['大黄', '小黑', '旺财', '豆豆'] : ['咪咪', '花花', '球球', '小白']);
      if (k === 'beg') { eff({ h: 2, kn: -0.5 }); shape({ r: 0.04, a: 0.04 }); return `你把它抱回了家。${ctx.w}板着脸说了你半天，最后还是松了口，条件是你自己喂。你给它起名叫「${n}」。`; }
      eff({ h: -1 }); shape({ n: 0.06 });
      return `你把它偷偷养在${rural() ? '柴房里' : '楼道的纸箱里'}，起名叫「${n}」，每天从饭桌上省下一点吃的。第十三天，${n}被${ctx.w}发现了，送去了乡下的亲戚家。你哭了一晚上。`;
    }),
  },
  kidWallet: {
    card: 'itch', cardM: 3, // 「今年」的一张牌（cards.ts）：一季里没理会，按性格顺其自然
    quiet: q('kidWallet'),
    build: () => ({
      title: '捡到钱包', body: '放学路上，你在路边捡到一个钱包，里面有两百块钱。',
      choices: [
        { k: 'teacher', label: '交给老师', sub: '人际↑ 可能被全校表扬', w: 3, tilt: { c: 0.4, a: 0.3 } },
        { k: 'keep', label: '偷偷留下来', sub: '多了两百块零花钱 心里发慌（幸福↓）', w: 1, tilt: { c: -0.5, a: -0.3 }, noWhy: true },
        { k: 'back', label: '站在原地等失主回来', sub: '等不来，回家晚了要挨骂', w: 1, tilt: { e: -0.3, a: 0.2 } }, // 失主回不回来（WALLET_BACK）不画成几率：画在「等」上看不出是什么
      ],
    }),
    apply: lead('kidWallet', () => '放学路上，你在路边捡到一个钱包，里面有两百块钱。', k => {
      mark('kidWallet', k);
      shape(k === 'teacher' ? { c: 0.04, e: 0.05, n: -0.04 } : k === 'keep' ? { c: -0.15, a: -0.08, n: 0.1 } : { e: -0.08, a: 0.06 });
      if (k === 'teacher') { eff({ h: 1, so: 1 }); return seedSay('wallet', ['你把钱包交给了老师。失主送来一面锦旗，校长在升旗仪式上念了你的名字。', '你把钱包交给了老师。失主是个卖菜的阿姨，第二天提着一袋橘子找到了学校，非要塞给你。',
        '你把钱包交给了老师。失主找到学校的时候，钱包里的钱一分没少。校长在升旗仪式上念了你的名字。']); }
      if (k === 'keep') { eff({ h: -1, money: 200 }); return '你把钱藏在了书包夹层里。买了几次零食，每次都心里发慌。'; }
      if (chance(WALLET_BACK)) { kx().wait = 1; eff({ h: 2 }); return '你在路边等了快一个小时，一个阿姨急匆匆地跑回来，翻着钱包直说谢谢，塞给你一袋橘子。'; }
      eff({ h: -1 }); return '你在路边等到天黑，也没人来。回家晚了，挨了一顿骂。第二天，你把钱包交给了老师。';
    }),
  },
  kidBully: {
    build: () => ({
      title: '看见同学被欺负', body: '课间，几个高年级的学生把你们班一个瘦小的同学堵在了厕所门口。',
      choices: [
        { k: 'stand', label: '站出来', sub: '可能挨打 人际↑', w: 1, tilt: { r: 0.5, a: -0.3 } },
        { k: 'tell', label: '跑去告诉老师', sub: '人际↑一点 那几个人记住了你', w: 2, tilt: { c: 0.4 } },
        { k: 'ignore', label: '假装没看见', sub: '不惹麻烦 心里过不去（幸福↓）', w: 2, tilt: { r: -0.4, n: 0.3 } },
      ],
    }),
    apply: k => {
      mark('kidBully', k);
      shape(k === 'stand' ? { r: 0.15, a: -0.12, n: -0.06 } : k === 'tell' ? { c: 0.03, a: 0.06, n: -0.04 } : { n: 0.08, r: -0.08 });
      if (k === 'stand') { if (chance(0.4)) { eff({ hl: -1, so: 1 }); return '你冲上去，被推倒在地上，膝盖破了。那个同学后来成了你的好朋友。'; } eff({ so: 1, h: 1 }); return '你冲上去大喊了一声，那几个人骂骂咧咧地走了。'; }
      if (k === 'tell') { eff({ so: 1 }); return '老师来了，把那几个学生带去了办公室。第二天放学，他们在校门口瞪了你好一会儿。'; }
      eff({ h: -2 }); return '你低着头走开了。那天晚上，你一直想着那个同学的眼神。';
    },
  },
  kidMoney: {
    card: 'itch', cardM: 3, // 「今年」的一张牌（cards.ts）：一季里没理会，按性格顺其自然
    quiet: q('kidMoney'),
    build: () => {
      const w = carer();
      return {
        title: '压岁钱', body: `过年收了${S.q >= 4 ? '一千多' : S.q >= 2 ? '几百' : '一百多'}块压岁钱。这一次，${w}说让你自己做主。`,
        choices: [
          { k: 'save', label: '存起来', sub: '钱还在 每次摇一摇存钱罐都很踏实', w: 2, tilt: { c: 0.5, r: -0.2 } },
          { k: 'buy', label: '买那个想要很久的东西', sub: '幸福↑ 钱一下子花光', w: 2, tilt: { c: -0.4, r: 0.2 } },
          { k: 'give', label: `交给${w}`, sub: `${w}帮你存着 以后交学费`, w: 1, tilt: { a: 0.4 } },
        ],
      };
    },
    apply: lead('kidMoney', () => `过年收了${S.q >= 4 ? '一千多' : S.q >= 2 ? '几百' : '一百多'}块压岁钱。`, k => {
      mark('kidMoney', k);
      shape(k === 'save' ? { c: 0.1, r: -0.06 } : k === 'buy' ? { c: -0.1, r: 0.06 } : { a: 0.08, c: -0.08 });
      if (k === 'save') { eff({ h: 1 }); return '你把钱存进了一个小猪存钱罐，每隔几天就摇一摇听听响。'; }
      if (k === 'buy') { const t = kx().toy = pick(['一套乐高', '一个游戏机', '一双新球鞋', '一大堆漫画书']); eff({ h: 2 }); return `你拿它买了${t}，高兴了一整个寒假。`; }
      const w = kx().gave = carer(); eff({ so: 1 }); if (isPar(w)) nearPar(2);
      return `你把钱交给了${w}。${ta(w)}说帮你存着，以后给你交学费。`;
    }),
  },
  kidCopy: {
    card: 'itch', cardM: 3, // 「今年」的一张牌（cards.ts）：一季里没理会，按性格顺其自然
    quiet: q('kidCopy'),
    build: () => ({
      title: '抄作业', body: '同桌把作业本推过来：「快抄，课代表马上要收了。」',
      choices: [
        { k: 'copy', label: '抄', sub: '省事 学识↓ 可能被老师看出来', w: 2, tilt: { c: -0.5 } },
        { k: 'self', label: '不抄，自己写', sub: '学识↑ 交得最晚', w: 1.5, tilt: { c: 0.5, a: -0.2 } },
        { k: 'look', label: '只看看思路', sub: '学识↑一点', w: 1.5 },
      ],
    }),
    apply: lead('kidCopy', () => '同桌把作业本推过来，让你快抄。', k => {
      mark('kidCopy', k);
      shape(k === 'copy' ? { c: -0.12, a: 0.05 } : k === 'self' ? { c: 0.12, a: -0.08 } : {});
      if (k === 'copy') { eff({ kn: -1, h: 1 }); return chance(0.3) ? '你们俩错得一模一样，被老师一眼看了出来，罚抄了十遍。' : '你飞快地抄完，交了上去。'; }
      if (k === 'self') { eff({ kn: 1, h: -1 }); return '你埋头自己写完，交得最晚，对的却最多。'; }
      eff({ kn: 0.5 }); return '你看了看同桌的思路，自己算了一遍，才明白那道题是怎么回事。';
    }),
  },
  kidCrush: {
    build: () => ({
      title: '喜欢的人', body: `你发现自己总是忍不住看班里的${meetCrush().name}。`,
      choices: [
        // 几率：对方回了「我也是」（没回的，纸条落在班主任手里）。朋友替不替你保守秘密（CRUSH_FRIEND）不画：画在「告诉」上看不出是什么
        { k: 'note', label: '递一张纸条', w: 1, tilt: { r: 0.5, e: 0.3 }, p: CRUSH_NOTE },
        { k: 'secret', label: '藏在心里', sub: '谁也不知道', w: 3, tilt: { e: -0.3, n: 0.3 } },
        { k: 'friend', label: '告诉最好的朋友', w: 1, tilt: { e: 0.4 } },
      ],
    }),
    apply: k => {
      mark('kidCrush', k);
      if (k === 'note') { if (chance(CRUSH_NOTE)) { S.flags.crushOk = 1; shape({ r: 0.1, e: 0.1 }); eff({ h: 1 }); return '对方回了一张纸条，只有三个字：「我也是。」你把它夹在了日记本里。'; } shape({ r: 0.1, n: 0.08 }); eff({ h: -2 }); return '纸条被传到了一半，落在了班主任手里。'; }
      if (k === 'secret') { shape({ e: -0.04, r: -0.05 }); return '你什么都没说。毕业那天，你看着那个人的背影，想了很久。'; }
      if (chance(1 - CRUSH_FRIEND)) { shape({ n: 0.1, e: -0.05 }); eff({ h: -2 }); return '第二天，全班都知道了。'; }
      shape({ e: 0.1, a: 0.06 }); eff({ so: 1 }); return '最好的朋友帮你保守了秘密，还帮你打听到了对方喜欢什么。';
    },
  },
};

// ===== 回响 =====
// 每道题至少一条，落在 12–55 岁（60 岁以后的晚年回响在别处）。窄的窗口（孩子三岁、初一那年）权重高或者按月判定，宽的窗口权重低一些
const pw0 = () => homeWord();
const TOY_THAT: Record<string, string> = { 一套乐高: '那套乐高', 一个游戏机: '那个游戏机', 一双新球鞋: '那双球鞋', 一大堆漫画书: '那套漫画书' };
/** 压岁钱当年买的是什么（kidMoney 选了 buy 的），说成「那套乐高」「那双球鞋」；没记下的是 null。晚年孙辈问起来也用它（content/late.ts） */
export const toyThat = () => TOY_THAT[S.flags.kidX?.toy || ''] || null;
const working = () => isWorking() && S.indep;
/** 自己干、没有单位的：种地、开店、跑车、打零工、上工地 */
const SOLO = new Set(['farmer', 'shop', 'boss', 'rider', 'driver', 'migrant', 'build']);
export const KID_ECHOES: any[] = [
  { id: 'echoOut', a: [22, 45], once: 1, w: 2.5, c: () => !!kp('kidOut') && working(), run: () => {
    const k = kp('kidOut'), where = kx().out || '广场上';
    // 没有单位的（种地、开店、跑车的）没有团建、没有「新单位」「同事」：换成村里的酒席、同行的饭局
    const solo = SOLO.has(S.job), feast = S.job === 'farmer' ? '村里有人办酒席' : S.job === 'migrant' || S.job === 'build' ? '换了个新的活，头一回和工友们一起喝酒' : '跟着人去了一回同行的饭局';
    if (k === 'run') { eff({ so: 2 }); return `${solo ? `${feast}，一桌子不认识的人，你第一个站起来敬酒` : '公司团建，一屋子不认识的人，你第一个站起来拉人玩游戏'}。${pw0() ? `${pw0()}说你从小就这样：${atAge('kidOut')}岁那年在${where}，一挣开手就跑没影了。` : ''}`; }
    if (k === 'hide') { eff({ so: 1 }); return `${solo ? `${feast}，你坐在角落里听了一晚上。快散的时候，有个人端着杯子过来跟你碰了一下` : '新单位第一次聚餐，你坐在角落里听了一晚上。快散的时候，有个同事端着杯子过来跟你碰了一下'}。小时候在${where}，你也是这样等到有人来拉你。`; }
    eff({ h: -1 }); return `你还是怕狗。${pt() ? pt().name + '家' : '朋友家'}的狗一开门就扑上来，你僵在门口不敢动，一屋子人都笑了。你说这是${atAge('kidOut')}岁那年落下的毛病。`;
  } },
  // 自己的孩子上幼儿园（窗口窄，权重高）；没有孩子的，上大学那年、上第一份班那年
  { id: 'echoKg', a: [16, 50], once: 1, w: () => kidAt(3, 3) || firstJob() || inUni() ? 12 : 3, c: () => !!kp('kidKg') && (!!kidAt(3, 3) || inUni() || firstJob()), run: () => {
    const k = kp('kidKg'), kd = kidAt(3, 3), who = kx().kg || '大人';
    if (kd) {
      const t = taK(kd); eff({ h: 2 });
      if (k === 'cry') return { t: `送${kd.name}去幼儿园，${t}抱着门框哭得撕心裂肺。你转身就走，走到拐角才停下来。当年${who}在窗外站了一上午，你现在知道是什么滋味了。`, k: 'good' };
      if (k === 'teacher') return { t: `${kd.name}第一天上幼儿园，拉着老师的手就进去了，一次也没回头。倒是你在门口站了好一会儿。${pw0() ? `${pw0()}在电话里笑：「跟你小时候一个样。」` : ''}`, k: 'good' };
      return { t: `${kd.name}上幼儿园了，看见一屋子玩具，书包都没放下就跑了进去。你在门口喊${t}，${t}头也不回，跟你当年一模一样。`, k: 'good' };
    }
    const w = pw0() || who;
    if (!inUni()) {
      if (k === 'cry') return `第一天上班，你在门口站了好一会儿才进去。你想起幼儿园门口那个门框，那时候还有${who}在窗外看着。`;
      if (k === 'teacher') return '第一天上班，你一直跟在带你的师傅身后，递东西、记笔记。下班的时候，师傅说你这孩子眼里有活。';
      return '第一天上班，你看什么都新鲜，到了下班的点还不想走。';
    }
    if (k === 'cry') return `大学报到那天，${w}把你送到宿舍楼下，转身要走。你想起幼儿园门口那个门框。这一回，先红了眼睛的是${w}。`;
    if (k === 'teacher') return '大学报到，你第一个去辅导员那里登了记，又帮着给新同学发表格。室友问你是不是学生会的。';
    return `大学报到那天，${w}还在帮你铺床，你已经跟着新室友逛校园去了。晚上${w}发来一句：「玩得开心，有空打电话。」`;
  } },
  { id: 'echoClass2', a: [20, 50], once: 1, w: 2.5, c: () => !!kp('kidClass') && (working() || !!kidAt(4, 10)), run: () => {
    const k = kp('kidClass'), kd = kidAt(4, 10); eff({ h: 2 });
    if (k === 'draw') return kd ? `${kd.name}在墙上画了一个太阳，带着一张笑脸。你愣了一下：你小时候在画画班里画的太阳，也都是笑的。` : JOBS[S.job]?.blue ? '午休的时候，你拿记号笔在纸箱上画了一个带笑脸的太阳。旁边的工友凑过来看：「你学过画画？」' : '开会的时候，你在笔记本的边角上画了一个带笑脸的太阳。旁边的同事凑过来看：「你学过画画？」';
    if (k === 'piano') return working() ? '公司年会，有人起哄让会弹琴的上去。你在钢琴前坐下，手指自己动了起来，还是小时候练的那首，只记得前半段。' : `${kd.name}学钢琴的第一天，你坐到琴前给${taK(kd)}弹了一段，还是小时候练的那首，只记得前半段。`;
    if (k === 'swim') return '去海边玩，朋友们在浅水区扑腾，你一口气游到了浮标那里。上岸时有人问你在哪学的，你说是六岁那年，呛了好几口水学会的。';
    return kd ? `${kd.name}在兴趣班门口哭着不肯进去。你想起自己当年什么班都不肯上，周末在楼下玩到天黑，就说：「不想学就不学了。」` : '同事说孩子周末要上四个班。你说你小时候一个班都没上过，大家都不信。';
  } },
  // 当年交给老师、等失主的（偷偷留下的那条在 echoes.ts 的 echoWallet）
  { id: 'echoWallet2', a: [22, 50], once: 1, w: 2.5, c: () => ['teacher', 'back'].includes(kp('kidWallet')) && working(), run: () => {
    eff({ so: 1, h: 1 });
    if (kp('kidWallet') === 'teacher') return seedSay('wallet2', ['在公司楼下捡到一张工牌，你送去了前台。第二天，那个人特意找过来道谢。你想起小学的升旗仪式上，校长念到你名字的时候，你的脸一直红到了耳朵根。',
      `在${S.loc.city}的车站捡到一个钱包，你交给了值班的工作人员。走出站的时候，你想起小学那回，校长在升旗仪式上念你的名字，你的脸一直红到了耳朵根。`,
      '在楼下的快递柜旁边捡到一部手机。你等到机主打过来，送下楼去。那人谢了半天，你说没事。小时候那个钱包交给老师以后，你就一直是这样。']);
    // 有地铁的是大城市和省会；别处坐的是公交
    const sub = S.loc.kind === 'big' || S.loc.kind === 'capital', on = sub ? '在地铁上' : '在公交车上';
    return kx().wait ? `${on}捡到一个钱包。你在原地等了一会儿，失主果然跑了回来，跟当年那个塞给你橘子的阿姨一样，翻着钱包直说谢谢。` : `${on}捡到一个钱包。你想起小时候在路边傻等到天黑的那一回，这次直接交给了${sub ? '站务员' : '司机'}。`;
  } },
  { id: 'echoMoney', a: [18, 40], once: 1, w: 3, c: () => !!kp('kidMoney') && (kp('kidMoney') !== 'save' || S.indep && !(S.debt > 0) && S.money > placeInc() * 0.3) && // 存定期要手上有闲钱、不欠债
    (kp('kidMoney') !== 'give' || !pw0() || S.age <= 26), run: () => {
    const k = kp('kidMoney');
    if (k === 'save') return '你办了人生第一张定期存单。柜员问你存多久，你说先存三年。你从小就这样，钱存着才踏实。小时候那个小猪存钱罐，一直没舍得砸。';
    if (k === 'buy') return `在二手平台上刷到当年用压岁钱买的${toyThat() || '那套乐高'}，同一款，标价比当年还贵。你看了很久，没有买。`;
    // 交给的是爸爸或妈妈：还在世的那一位还给你；交给的是带你的老人：老人包好了托爸妈转交
    const g = kx().gave, w = g && isPar(g) ? (g === '爸妈' ? pw0() : (g === '妈妈' ? S.fam.mom : S.fam.dad).alive ? g : null) : pw0(), x = S.q >= 4 ? 8000 : S.q >= 2 ? 3000 : 1200;
    if (w && g && !isPar(g)) { eff({ money: x, h: 3 }); return { t: `${w}转交给你一个手绢包，是${g}让带来的：「你小时候交给${g}的压岁钱，${ta(g)}一分没动。」里面是${wan(x)}，一沓一沓用皮筋扎着。`, k: 'good' }; }
    if (w) { eff({ money: x, h: 3 }); return { t: `${w}把一张银行卡交给你：「你小时候交给我的压岁钱，都在这儿了。」里面有${wan(x)}，密码是你的生日。`, k: 'good' }; }
    eff({ h: -2 }); return '收拾老屋的时候，你翻出一个旧本子，一笔一笔记着你每年交上去的压岁钱。最后一页写着：「留着给孩子交学费。」';
  } },
  // 抄作业的回响按这一行写：坐办公室的是「去年的报告」，厂里的是「上个月的记录」，种地、开店、跑车的没有同事和领导（原来个体户也读到「同事把报告发过来」）
  { id: 'echoCopy', a: [21, 42], once: 1, w: 2.5, c: () => !!kp('kidCopy') && working(), run: () => {
    const k = kp('kidCopy'), j = S.job, blue = !!JOBS[j]?.blue, self = ['farmer', 'shop', 'boss', 'rider', 'driver'].includes(j);
    if (k === 'copy') return j === 'farmer' ? '村里要报种植面积，你照着邻居家那张表抄了一份，改了改数字就交了。你想起小时候抄的那些作业，一道题也没记住。'
      : j === 'boss' ? '店里的账，你照着去年的本子抄了一遍，改了改数字就交给了会计。你想起小时候抄的那些作业，一道题也没记住。'
      : j === 'shop' ? '报税的时候，你照着去年那张表抄了一遍，改了改数字就交了上去。你想起小时候抄的那些作业，一道题也没记住。' // 个体户没有会计
      : j === 'rider' || j === 'driver' ? '平台的安全考试，群里有人发了答案，你照着点完就过了。你想起小时候抄的那些作业，一道题也没记住。'
      : blue ? '班组长让你照着上个月的记录把表填了：「抄一份就行。」你抄完交了上去，没人细看。你想起小时候抄的那些作业，一道题也没记住。'
      : `同事把一份去年的${j === 'teacher' ? '教案' : j === 'civil' ? '材料' : '报告'}发过来：「照着改改就行。」你改了改日期就交了上去，领导说写得不错。你想起小时候抄的那些作业，一道题也没记住。`;
    if (k === 'self') { eff({ h: 1 }); return `${blue || self ? '考技能证书' : '单位的资格考试'}，考场后排有人在传答案。你没接，自己一道一道做完，交得最晚。`; }
    eff({ so: 1 });
    if (j === 'farmer') return '村里的年轻人来问你地该怎么种，你从不直接说种什么，只说「你先看看土」。他们私下说你像个老师。';
    if (j === 'rider' || j === 'driver') return '带刚入行的新人跑了几天，你从不直接告诉他走哪条路，只说「你先看看地图」。新人私下说你像个老师。';
    return `${j === 'shop' || j === 'boss' ? '店里新来的伙计有事来问' : '带新人的时候'}，你从不直接给答案，只说「你先看看思路」。${j === 'shop' || j === 'boss' ? '伙计' : '新人'}私下说你像个老师。`;
  } },
  // 自己的孩子上小学（权重高）；没有孩子的，上班以后
  { id: 'echoSign', a: [24, 52], once: 1, w: () => kidAt(7, 13) ? 8 : 1.5, c: () => !!kp('kidSign') && (!!kidAt(7, 13) || working()), run: () => {
    const k = kp('kidSign'), kd = kidAt(7, 13), who = kx().sign || '大人';
    if (kd) {
      const t = taK(kd); eff({ h: 2 });
      if (k === 'forge') return `${kd.name}拿回来一张卷子，家长签名那一栏签着你的名字，签得歪歪扭扭。你一眼就看出来了：你当年也这么干过。你没拆穿，在下面又签了一个，说：「下次考砸了，直接拿给我。」`;
      if (k === 'honest') return `${kd.name}考砸了，攥着卷子在门口站了半天。你想起当年那顿骂，接过卷子签了字，拉着${t}把错题过了一遍，一句重话也没说。`;
      return `${kd.name}的卷子要家长签字。你签完名，顺手在旁边写了个「阅」，跟当年${who}签的一模一样。${kd.name}问你这是什么意思。`;
    }
    if (k === 'forge') return `这些年${JOBS[S.job]?.blue ? '在工资条、考勤表上签过的名字，数都数不清' : '签过的合同、报销单，摞起来有一人高'}。你的签名还是小时候模仿${who}的那个样子，最后一笔往上一挑。`;
    if (k === 'honest') { eff({ so: 1 }); return seedSay('honest', ['季度汇报，你把没做完的那一项放在了第一页。领导愣了一下，说你倒是实在。你从小就这样，考砸的卷子也是自己拿回家的。',
      '工作上出了个差错，是你经手的。你第一个举了手。散会以后，同事说你傻，你说：「早晚要查出来的。」你从小就这样，考砸的卷子也是自己拿回家的。',
      `年终总结，别人写的都是做成了什么，你把没做成的也一条一条写上了。领导在${JOBS[S.job]?.blue ? '班组会' : '会'}上说，就喜欢你这样的。你想起小时候，考砸的卷子是你自己拿回家的。`]); }
    eff({ h: 1 }); return '回老家收拾老屋，从柜子里翻出一沓你小学的卷子，每一张的分数旁边都签着一个歪歪扭扭的「阅」。';
  } },
  { id: 'echoPet', a: [15, 45], once: 1, w: 3, c: () => {
    const k = kp('kidPet'), at = decAge('kidPet'); if (!k || at == null) return false;
    return k === 'beg' ? S.age - at >= 9 : k === 'hide' ? S.age >= 20 : S.indep && S.age >= 23 && S.flags.pet == null;
  }, run: () => {
    const k = kp('kidPet'), X = kx(), n = X.pet || '它', an = X.dog ? '狗' : '猫';
    if (k === 'beg') {
      eff({ h: -3 });
      return { t: farFromParents() && pw0() ? `${pw0()}打电话来，说${n}走了，走之前一直趴在你房间的门口。你在电话这头半天没说话。` : `${n}老了。那年冬天，它趴在窝里再没起来。你把它埋在了${homeRural() ? '后山的桃树下' : '小区花坛边上'}。`, k: 'loss' };
    }
    if (k === 'hide') return `刷到一段视频，一只小${an}从纸箱里探出头来，跟${n}长得一模一样。你看了好几遍。那年它只在你身边待了十三天，你一天一天数着的。`;
    S.flags.pet = S.age; eff({ h: 3 }); // 养了一只（actions.ts 的「养宠物」就不再有）
    return { t: `你租的房子楼下有一只流浪${an}。你每天下班喂它，喂了半年，有一天它跟着你上了楼，就不走了。你想起小时候路口那只，回头看它的时候它还蹲在原地。`, k: 'good' };
  } },
  { id: 'echoFight', a: [20, 45], once: 1, w: 3, c: () => !!kp('kidFight') && (!!S.flags.parDiv || anyParent()), run: () => {
    const k = kp('kidFight'), F = S.flags, W = F.parDivWith === 'dad' ? '爸爸' : '妈妈';
    if (F.parDiv) {
      if (k === 'none') { eff({ h: -1 }); return '爸妈后来还是离了。你到现在都受不了别人吵架，隔壁一吵，你就把耳机戴上。'; }
      const said = k === 'dad' ? '爸爸' : '妈妈';
      if (said === W) { eff({ h: 1 }); return `那年你说「跟${said}」，后来真的跟着${said}过了这些年。有一回${said}喝了点酒，说：「那天晚上你要是说了别的，我也不知道能不能撑下来。」`; }
      return `那年半夜，你说的是「跟${said}」。后来爸妈离了，你跟的是${W}。这件事，你们谁都没再提过。`;
    }
    const p = pt();
    if (k === 'none') return p ? `你和${p.name}第一次吵架，吵到一半，你突然停下来，去把卧室的门关上了。${p.name}问你干什么，你说：「别让人听见。」` : '爸妈到底没离。有一年过年，他们又为一点小事拌起嘴来，你下意识地站起来，去关上了房门。';
    const when = p && S.age - p.marriedAt <= 1 ? '你结婚那天' : '有一年过年';
    if (k === 'mom' && S.fam.dad.alive) { eff({ h: 1 }); return `爸妈到底没离，吵吵闹闹过了这么多年。${when}，爸爸喝多了，拉着你说：「那天晚上你说跟你妈，我在门外都听见了。」说完自己先笑了。`; }
    if (k === 'dad' && S.fam.mom.alive) { eff({ h: 1 }); return `爸妈到底没离，吵吵闹闹过了这么多年。${when}，妈妈说起那天晚上：「你说跟你爸，我在阳台上哭了一宿。」说完她自己先笑了。`; }
    if (k === 'dad' && S.fam.dad.alive) return '妈妈走了以后，爸爸有一回喝多了，说起那个半夜：「你说跟我。你妈在阳台上坐了一宿，第二天照样给你做了早饭。」';
    if (k === 'mom' && S.fam.mom.alive) return '爸爸走了以后，妈妈说起那个半夜：「你说跟我。你爸在门外站了好久，第二天一早出去给你买了油条。」';
    return '爸妈到底没离，吵吵闹闹过了一辈子。小时候那个半夜，后来谁都没再提过。';
  } },
  // 奥数：初一那年秋天（按月判定）；当了父母以后
  { id: 'olyZk', a: [11, 14], once: 1, mo: [9, 10, 11], pm: () => 0.8, c: () => !!kp('kidOly') && S.school === '初中' && calYear() === S.schoolEnd - 3, run: () => {
    const k = kp('kidOly'), w = pw0() || '家里';
    if (k === 'all') { eff({ kn: 1, h: 1 }); return `小升初，凭着几张杯赛的证书，你进了${S.loc.city}最好的那所初中。开学第一次月考，你排在中间：这里的人，个个都上过奥数。`; }
    if (k === 'one') return '小升初按片区派位，你去了家门口的那所初中。奥数班的同学，有一半去了重点。';
    eff({ h: -1 }); return `小升初，班上好几个同学凭奥数证书进了重点初中。${w}在家长群里看了一晚上消息，什么都没说。`;
  } },
  { id: 'olyKid', a: [28, 52], once: 1, w: () => kidAt(8, 10) ? 8 : 0, c: () => !!kp('kidOly') && !!kidAt(8, 10), run: () => {
    const k = kp('kidOly'), kd = kidAt(8, 10), t = taK(kd), w = pw0();
    if (k === 'all') return `${kd.name}上了三年级，你给${t}报了奥数班。周六早上七点，你站在培训机构门口，排在一群家长中间。${w ? `当年${w}也是这样等你的。` : ''}`;
    if (k === 'one') return `${kd.name}的老师建议报个奥数班。你想了想，只报了一个，周日留给${t}自己玩。`;
    return `同事们都在给孩子报奥数。你想起那个哭着不去的周六，一个班也没给${kd.name}报。${w ? `${w}急了，说你心太大。` : ''}`;
  } },
  // 补习班：只有自己拿过主意的（抽到了、弹出来问过的）
  { id: 'echoTutor', a: [22, 45], once: 1, w: 2, c: () => kidDeck().includes('tutor') && !!kp('tutor') && working(), run: () => {
    if (kp('tutor') === 'yes') return `路过当年那家补习机构，招牌换了，还在原来的楼层。门口坐着一排等孩子下课的家长，低着头刷手机。当年${pw0() || '家里人'}也是这么等你的。`;
    return '同事聊起孩子的补习班，一年好几万。你说你当年一节都没补过。同事说：「那时候不一样。」';
  } },
  // 第一份工资
  { id: 'echoShoes', a: [16, 32], once: 1, w: 6, c: () => !!kp('kidShoes') && working() && firstPay(), run: () => {
    const k = kp('kidShoes'), w = pw0(); eff({ h: 3 });
    if (k === 'want') { const was = kx().shoes || w; return w ? `领到第一个月工资，你给${w}买了一部新手机。${ta(w)}嘴上说浪费，转头就发了朋友圈。你想起那年${was === w ? ta(w) : was}给你买的那双球鞋，那个月家里的菜里很少见到肉。` : `领到第一个月工资，你想起那年${was || '家里'}给你买的那双球鞋。现在你买得起了，却没人可以买给了。`; }
    // 隔了十来年，店里不会还有库存。几种完全不同的走法（原来一种，六局里两局一字不差）
    if (k === 'skip') return seedSay('shoesSkip', ['领到第一个月工资，你想买那双鞋。它早就停产了，你在网上翻了半天，才找到一双复刻的，尺码比当年大了好几号。你还是买了。',
      `领到第一个月工资，你给${w || '家里'}买了一双新鞋。${w ? ta(w) + '问你自己的呢' : '有人问你自己的呢'}，你说不缺。那双球鞋，你后来一直没买。`,
      '领到第一个月工资，你走进商场的运动鞋店，一双一双看过去。当年那一款早就没有了，你试了一双新的，站在镜子前看了半天，又放了回去。']);
    return `领到第一个月工资那天，你想起那双自己攒钱买的鞋。鞋底磨平了也没扔，现在还在${homeRural() ? '老家' : '家里'}的鞋柜里。`;
  } },
  { id: 'echoFarm', a: [22, 50], once: 1, w: 3, c: () => !!kp('kidFarm') && S.indep && (kp('kidFarm') !== 'study' || !!pw0()), run: () => {
    const k = kp('kidFarm'), X = kx(), c = X.crop || '收稻子', w = X.farm || '家里人';
    if (k === 'help') return isWorking() ? `在${S.loc.city}加班到半夜，你揉着肩膀，想起那年农忙跟着${w}在地里${c}，手上磨出了血泡。现在比那时候累吗？你说不上来。` : `又到了${c}的时候。你想起小时候农忙，跟着${w}在地里从天亮干到天黑。`;
    if (k === 'study') { const p = pw0(); eff({ h: -1 }); return `${p}老了，腰直不起来了。你回家帮着${c}，干了半天就直不起腰。你这才知道，当年你在家写作业的那几天，地里是怎么过的。`; }
    return firstPay() ? `领到第一份工资，你想起那年农忙帮邻居家干活挣的${X.earn || 50}块钱，压在枕头底下，一个月都没舍得花。` : `又到了${c}的时候，村里的小孩在帮人家干活挣零花钱。你想起自己当年挣的那${X.earn || 50}块。`;
  } },
  { id: 'echoCounty', a: [24, 45], once: 1, w: 3, c: () => !!kp('kidCounty'), run: () => {
    const k = kp('kidCounty'), s = S.fam.sibs[kx().csib ?? -1], sib = s && s.alive ? s : null;
    if (k === 'county') return sib ? `过年喝酒，${sib.rel}喝多了，说起那年家里只供得起一个去县城读书。「去的要是我……」话没说完，又给你倒满了。` : '县城初中的同学建了个群，四十多个人，一半在外地。你翻着群成员，想起每个星期天下午，背着一罐咸菜坐中巴车回学校的那条山路。';
    if (sib) { eff({ h: 1 }); return `${sib.rel}给你敬了一杯酒：「那年家里的钱，是你让给我的。」你说早忘了。其实没忘。`; }
    return '镇上初中的同学，大多留在了附近。每次回老家，总能在镇上碰见一两个，站在路边一聊就是半天。';
  } },
  // 弟弟妹妹长大了
  { id: 'echoSib', a: [15, 45], once: 1, w: 4, c: () => { const s = S.fam.sibs[kx().sib ?? -1]; return !!kp('kidSib') && !!s && s.alive && s.age >= 18 && s.age <= 30; }, run: () => {
    const k = kp('kidSib'), s = S.fam.sibs[kx().sib], t = s.sex === 'M' ? '他' : '她';
    if (k === 'hold') { eff({ h: 2, so: 1 }); return `${s.rel}第一次领工资，给你买了一件衣服，尺码大了一号。「小时候你老抱着我，」${t}说，「我总觉得你比我高好多。」`; }
    if (k === 'sulk') { eff({ so: -1 }); return `你和${s.rel}一直不太亲。过年回家，两个人坐在沙发两头，各玩各的手机。${pw0() || '亲戚们'}看着你们，叹了口气。`; }
    eff({ h: 2 }); return `${s.rel}搬家，收拾东西的时候翻出了${kx().gift || '那只旧小熊'}，掉了一只眼睛。${t}拍了照片发给你：「这是你给我的吧？」`;
  } },
  { id: 'echoTongue', a: [24, 50], once: 1, w: 3, c: () => !!kp('kidTongue'), run: () => {
    const k = kp('kidTongue'), X = kx(), lang = X.lang || '家乡话', g = X.gma || '奶奶', kd = kidAt(3, 10);
    if (k === 'both') {
      eff({ h: 2 });
      if (kd) return `你教${kd.name}说${lang}。${kd.name}学得怪腔怪调，${pw0() || '家里的老人'}笑得眼泪都出来了。`;
      if (S.loc.p !== S.home.p) return `在${S.loc.city}的街上，你听见有人说${lang}，忍不住回头，用${lang}问了一句路。对方一下子笑开了，非要请你喝一杯。`;
      // 一直住在老家那座城市的，不是「回老家」
      return `${S.loc.city === S.home.city ? '亲戚家办酒席' : '回老家吃酒席'}，满桌的老人都说${lang}。你接得上每一句话，一个老人拍着你的肩膀说：「这孩子没忘本。」`;
    }
    eff({ h: -2 });
    return { t: `${g}走的时候，嘴里一直念叨着一句${lang}。你没听懂，后来问了${pw0() || '亲戚'}，才知道是你的小名。`, k: 'loss' };
  } },
  // 腊月里（十二月、一月，春节前；二月多半已经过完年）
  { id: 'echoNY', a: [24, 50], once: 1, mo: [12, 1], w: 4, c: () => !!kp('kidNY'), run: () => {
    const k = kp('kidNY'), w = pw0(), city = kx().city || '城里';
    if (k === 'fine') {
      if (w && farFromParents() && S.done.springHome !== S.age) {
        eff({ h: -3 }); S.flags.nyStay = calMonth() === 12 ? calYear() + 1 : calYear();
        const why = ['factory', 'skilled', 'migrant'].includes(S.job) ? '厂里赶订单' : S.job === 'build' ? '工地赶工期' : S.job === 'rider' || S.job === 'driver' ? '过年单价高' : S.job === 'shop' || S.job === 'boss' ? '店里走不开' : isWorking() ? '项目忙' : '票没抢到';
        return `腊月里，你给${w}打电话，说今年${why}，过年不回去了。电话那头停了一下：「没事，你好好挣钱。」是你当年说过的话。`;
      }
      return '每年过年，你都一定回家。有人问你为什么，你说小时候有一年，爸妈没回来。';
    }
    if (k === 'back') { const was = kx().ny || '爸妈'; eff({ h: 2 }); return w ? `那年你在电话里一哭，${was}就请假回来了。后来每年腊月，${w}都早早问你哪天到家。今年你提前一个月就抢好了票。` : `腊月里，你又想起那年在电话里哭着要${was}回来，${ta(was)}真的回来了。`; }
    eff({ h: -1 }); return `今年你在${S.loc.city}过年，窗外的烟花一直放到半夜。你想起那年在${city}的出租屋里过年，一家人挤在一张床上，${kx().gma || '奶奶'}一个人在老家。`;
  } },
  { id: 'echoSummer', a: [24, 50], once: 1, w: 3, c: () => !!kp('kidSummer'), run: () => {
    const g = kx().gma || '奶奶';
    if (kp('kidSummer') === 'go') return `出差路过一片城中村，晾衣绳横过窄巷，楼下的小卖部开着电视。你想起那年暑假，一个人在出租屋里看电视，等${pw0() || '爸妈'}下班。`;
    eff({ h: 1 }); return `回老家，院子里那把竹椅还在。那年暑假你没去城里，留下来陪${g}，每天晚上坐在这里乘凉，${g}摇着蒲扇给你赶蚊子。`;
  } },
  { id: 'echoGoCity', a: [22, 45], once: 1, w: 4, c: () => !!kp('kidGoCity'), run: () => {
    const g = kx().gma || '奶奶', kd = kidAt(0, 3); eff({ h: 2 });
    if (kp('kidGoCity') === 'go') return S.house ? `你在${S.loc.city}有了自己的家。${g}第一次来，进了电梯不敢动，扶着扶手问你几楼。你想起那年夏天，${ta(g)}在站台上站了很久。` : `${g}打来视频，眯着眼睛看了半天你租的房子：「比当年你们住的那间亮堂。」`;
    if (kd && pw0()) return `孩子满了一岁，你要回城里上班。${pw0()}说：「孩子放老家，我们带。」你想起自己在${g}身边长大的那些年，没答应，把孩子带在了身边。`;
    return `回老家，${g}把你小时候的作业本翻了出来，每一本的封皮都是${ta(g)}用旧挂历纸包的。`;
  } },
  { id: 'echoMigBack', a: [22, 45], once: 1, w: 4, c: () => !!kp('kidMigBack'), run: () => {
    const city = kx().city || '城里';
    if (kp('kidMigBack') === 'home') return `老家初中的同学在群里抢红包，满屏的家乡话。那年你从${city}回来，口音被笑了一整个学期，后来你也说得跟他们一样了。`;
    return `你在${S.loc.city}待了这么多年，户口还在${placeName(S.home)}。每次填表，「籍贯」那一栏你都要停一下。`;
  } },
];
// 回响属于哪个领域（events.ts 的 EV_DOM）：格子放在那里，这类事更容易遇到
export const KID_DOM: Record<string, string> = {
  echoOut: 'social', echoKg: 'family', echoClass2: 'leisure', echoWallet2: 'social', echoMoney: 'family', echoCopy: 'work', echoSign: 'family', echoPet: 'leisure',
  echoFight: 'family', olyKid: 'family', echoTutor: 'study', echoShoes: 'family', echoFarm: 'family', echoCounty: 'family', echoSib: 'family', echoTongue: 'family',
  echoNY: 'family', echoSummer: 'family', echoGoCity: 'family', echoMigBack: 'family',
};
