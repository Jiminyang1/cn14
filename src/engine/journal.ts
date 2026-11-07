// 一生的记录：时间线上的文字、档案里的证件。

import { S } from './state';
import type { LogEntry } from './types';
import { calMonth, calYear } from './monthly';
import { pick } from './rng';

declare module './types' {
  // y、m：写下时是公历哪年哪月（和页头的「X年X月」一致）
  interface Doc { m: number }
  // x：人生大事（见 major）；id：是哪个事件、抉择（抉择是 dec_ 加抉择名）、行动（act_ 加行动名）写下的，小传挑少见的时刻用（story.ts 的 MOMENTS）
  interface LogEntry { y: number; m: number; x?: 1; id?: string }
  interface Life {
    vary?: Record<string, number>; // 反复发生的事已经用过哪几种说法（位掩码，见 vary）
    nth?: Record<string, number>;  // 反复发生的事已经发生过几次（见 nth）
    evN?: Record<string, number>;  // 每个随机事件这一生发生过几次（lifecycle.ts 的 fire 记，事件的 max 看它）
    moves?: Move[];                // 大笔进出（账本里那个月写来源，见 noteMoney）
  }
}

const curM = () => S.month;

// ===== 证件：人生每个关口往档案里放一份 =====
// k: 证件类型（决定样式），title: 名称，rows: [[栏目, 内容]...]
export function addDoc(k: string, title: string, rows: [string, string][], v?: string) {
  if (!S.docs) S.docs = [];
  const m = curM();
  S.docs.push({ k, title, a: S.age, y: calYear(m), m: calMonth(m), rows: rows.filter(r => r && r[1] != null && r[1] !== ''), ...(v ? { v } : {}) });
}

// ===== 记录 =====
// pic：给这条记录配一张像素插画（场景名见 ui/pixel/scenes.ts），只在人生的几个关口用
// f：脚注（一条真实的统计、规定）。同一条脚注一生只挂一次：第二次再读到「高血压患病率」「心理援助热线」就是噪音了。
// 抉择下面的脚注是自动抉择的理由（「性子内向」），每次都写
const footKey = (f: string) => f.replace(/[\d.,]+/g, '#');
export function log(t, k = 'ev', f = null, pic: string | null = null, x = false) {
  if (f && k !== 'choice') { const fk = footKey(f); if (S.log.some(e => e.f && e.k !== 'choice' && footKey(e.f) === fk)) f = null; }
  const m = curM(), y = calYear(m), cm = calMonth(m);
  const e: LogEntry = pic ? { a: S.age, y, m: cm, t, k, f, pic } : { a: S.age, y, m: cm, t, k, f };
  if (x) e.x = 1;
  S.log.unshift(e);
}
// ===== 人生大事 =====
// 升学、毕业、结婚、孩子出生、亲人去世、大病、失业、买房、拆迁、继承、退休、离世：一生里分量最重的那些事。
// 界面上突出显示、停一下；「下一件大事」只停在这些上；结局回顾里按时间列出来（见 AGENTS.md「轻重」）
export function major(t: string, k = 'ev', pic: string | null = null, f: string | null = null) { log(t, k, f, pic, true); }
// 事件、抉择里顺带发生的事（例如换工作时公积金封存）先记在这里，等事件本身的文字写完再写，时间线上的先后才对
let later: [string, string][] = [];
export function logLater(t: string, k = 'ev') { later.push([t, k]); }
/** 把事件、抉择的结果写进时间线。x：记成人生大事（事件的 big、抉择的 fork，或者结果自己带 x）；id：写在条目上，见 LogEntry.id */
export function out(r, kind = 'ev', x = false, id: string | null = null) {
  if (r) {
    if (typeof r === 'string') log(r, kind, null, null, x); else log(r.t, r.k || kind, r.f || null, r.pic || null, x || !!r.x);
    if (id) S.log[0].id = id;
  }
  const l = later; later = [];
  for (const [t, k] of l) log(t, k);
}

// ===== 换着说 =====
/** 反复发生的事换着说：从这件事还没用过的说法里挑一句，都用过了再从头来（见 AGENTS.md「不重复」） */
export function vary(id: string, xs: string[]) {
  const V = (S.vary ||= {}), all = (1 << xs.length) - 1;
  if ((V[id] & all) === all) V[id] = 0;
  const free = xs.map((_, i) => i).filter(i => !(V[id] & (1 << i)));
  const i = pick(free); V[id] = (V[id] || 0) | (1 << i);
  return xs[i];
}
/** 换着说，只从此刻说得通的几句里挑（[条件, 文字]，比如「陪孩子写作业」要孩子上了学）。
 *  每句一生只用一次，位置是固定的，用过的记号不会错位；说得通的都用过了是 null（这一回不写，宁可不写也不重复） */
export function varyIf(id: string, xs: [unknown, string][]) {
  const V = (S.vary ||= {});
  const free = xs.map((x, i) => x[0] && !(V[id] & (1 << i)) ? i : -1).filter(i => i >= 0);
  if (!free.length) return null;
  const i = pick(free); V[id] = (V[id] || 0) | (1 << i);
  return xs[i][1];
}
/** 同 vary，每句可以带条件 [条件, 文字]：只从此刻说得通的几句里挑（一句的位置固定，记过的还是那一位）。
 *  说得通的都用过了，就只把这几句重新放开；一句都说不通是 null（这一次不写） */
export function varyOk(id: string, xs: (string | [unknown, string])[]): string | null {
  const V = (S.vary ||= {}), ok = xs.map((x, i) => typeof x === 'string' || x[0] ? i : -1).filter(i => i >= 0);
  if (!ok.length) return null;
  let free = ok.filter(i => !(V[id] & (1 << i)));
  if (!free.length) { for (const i of ok) V[id] &= ~(1 << i); free = ok; }
  const i = pick(free), x = xs[i]; V[id] = (V[id] || 0) | (1 << i);
  return typeof x === 'string' ? x : x[1];
}
/** varyOk 的说法里，还有没有此刻说得通、又没用过的（事件的权重用它：说法用完了就不再发生，宁少勿重复） */
export const varyLeft = (id: string, xs: (string | [unknown, string])[]) => xs.some((x, i) => (typeof x === 'string' || x[0]) && !((S.vary?.[id] ?? 0) & (1 << i)));
/** 第几次：这件事这是第几次发生（从 1 起），并记下这一次。不耗随机数，引擎的结算（档位变了、失业登记）里也能用。
 *  第二次起就写「又」「这次」，让后一次接着前一次（见 AGENTS.md「不重复」） */
export function nth(id: string) { const N = (S.nth ||= {}); return N[id] = (N[id] || 0) + 1; }
/** 按次数挑说法：第 n 次用第 n 句；都用过了是 null（这件事不再写，宁可不写也不一字不差地重复） */
export const nthOf = (id: string, xs: string[]): string | null => xs[nth(id) - 1] ?? null;
/** 随机事件这一次是这一生里的第几次（从 1 起，lifecycle.ts 的 fire 在 run 之前记好） */
export const evTimes = (id: string) => S.evN?.[id] || 0;

// ===== 按这一生挑说法 =====
// 结构性的句子（上小学、毕业、亲人去世、退休、升职、日子宽裕了……）每一生都要写，原来一件事只有一句：
// 连着玩，局局都是「上小学了。开学第一天，门口挤满了拍照的家长。」读第二局最先发现「和上一局一样」的就是这些。
// 现在按处境写几种说法（城乡、家境、谁带大的、之前发生过什么），再按这一生的种子挑一句；一句话拆成几截各挑一截
// （谁送你去的、那天是什么样子），拼出来的就更像这个人自己的。
// 不耗随机数：按种子和名目哈希（FNV-1a，再过一遍 murmur3 的收尾，相邻的名目才互不相干），改了说法不牵动这一生的走向；
// 同一个种子永远挑同一句（重放、「另一个你」都一样）
const seedHash = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return h >>> 0;
};
/** 按这一生的种子和名目掷一次 [0, 1)：不耗随机数，同一个种子、同一个名目永远是同一个数（换了规则也不牵动别的随机数） */
export const seedRoll = (key: string) => seedHash(`${S.seed}|roll|${key}`) / 4294967296;
export type SayOpt = string | [unknown, string] | null | undefined | false;
/** 从此刻说得通的几句里按这一生的种子挑一句（[条件, 文字] 或直接文字；null、false 跳过）。一句都说不通是 ''。
 *  同一件事一生里有好几回的（爸爸、妈妈先后去世），key 要分开写 */
export function seedSay(key: string, xs: SayOpt[]): string {
  const ok: string[] = [];
  for (const x of xs) if (typeof x === 'string') ok.push(x); else if (Array.isArray(x) && x[0]) ok.push(x[1]);
  return ok.length ? ok[seedHash(`${S.seed}|say|${key}`) % ok.length] : '';
}
/** 一生里会有好几回的事（几趟旅行、两场丧事）换着说：按种子从此刻说得通、这一生还没写过的几句里挑一句。
 *  seedSay 同一个 key 永远挑同一句，第二回就一字不差；vary 要耗随机数。这里不耗随机数，一句一生只写一次
 *  （记在 S.vary[key]，和 vary 共用一张表，key 别重名；最多 31 句），都写过了是 ''（宁可不写也不重复） */
export function seedFresh(key: string, xs: SayOpt[]): string {
  const V = (S.vary ||= {}), had = V[key] || 0, ok: number[] = [];
  xs.forEach((x, i) => { if (i < 31 && !(had & (1 << i)) && (typeof x === 'string' ? x : Array.isArray(x) && x[0] && x[1])) ok.push(i); });
  if (!ok.length) return '';
  let n = 0; for (let b = had; b; b &= b - 1) n++; // 已经写过几句：第几回挑的不一样
  const i = ok[seedHash(`${S.seed}|fresh|${key}|${n}`) % ok.length], x = xs[i];
  V[key] = had | (1 << i);
  return typeof x === 'string' ? x : (x as [unknown, string])[1];
}
/** 旅行里下雨的那一句（约会、旅游、带家人出去玩：「赶上下雨，在旅馆里打了一下午的牌」）一生只写一回：写过了就是 false */
export const noRain = () => S.done.tripRain == null;
/** 写下的这一句要是下雨的那一句，记一笔 */
export const rainSaid = <T extends string | null>(t: T): T => { if (t && t.includes('雨')) S.done.tripRain ??= S.age; return t; };
/** 按种子挑一项，带权重（[值, 权重]）：不耗随机数。出身定下的、一辈子的走向（发小后来怎么样、初恋哪年再见）用它，
 *  同一个种子永远是同一条路（重放、「另一个你」都一样），改了别处的规则也不跟着变 */
export function seedPick<T>(key: string, xs: [T, number][]): T {
  const tot = xs.reduce((t, x) => t + Math.max(0, x[1]), 0);
  let u = seedHash(`${S.seed}|pick|${key}`) / 0x100000000 * tot;
  for (const [v, w] of xs) { if (w <= 0) continue; if ((u -= w) < 0) return v; }
  return xs[xs.length - 1][0];
}

// ===== 大笔进出 =====
// 账本（ui/Year.tsx）写清楚那个月钱的大进大出是哪来的（公积金提取、继承、买房、陪嫁……），不然现金突然多了、少了一大块，看不出原因。
// 事件和抉择发生时自动记（lifecycle.ts 的 fire、resolveDec），不经过事件的（退休提公积金、继承）在各自的地方记。无界面的人生不记
export interface Move { a: number; y: number; m: number; t: string; x: number } // 几岁、公历年月、来源、金额（正是进、负是出）
/** 手上的钱：现金减欠款（借钱付的也算花出去了） */
export const netCash = () => (S.money || 0) - (S.debt || 0);
/** 算不算大笔：一万块以上，而且超过两个月的收入 */
const bigLine = () => Math.max(1e4, (S.net || 0) / 6);
export function noteMoney(t: string, x: number) {
  if (S.headless || !S.indep || Math.abs(x) < bigLine()) return;
  const m = curM();
  (S.moves ||= []).push({ a: S.age, y: calYear(m), m: calMonth(m), t, x: Math.round(x) });
}
/** 一件事前后：手上的钱变了多少，扣掉这件事里已经单独记过的，剩下的记在 t 名下 */
export function moneyAround<T>(t: () => string, run: () => T): T {
  const c0 = netCash(), n0 = S.moves?.length || 0;
  const r = run();
  let d = netCash() - c0;
  for (const mv of (S.moves || []).slice(n0)) d -= mv.x;
  if (Math.abs(d) >= 1) noteMoney(t(), d);
  return r;
}
/** 事件的来源名：取那句话开头的一截（到第一个逗号或句号） */
export const moveLabel = (r: any) => { const t = typeof r === 'string' ? r : r?.t || ''; const s = t.split(/[，。：]/)[0]; return s.length > 16 ? s.slice(0, 15) + '…' : s; };
