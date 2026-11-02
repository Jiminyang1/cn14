// 种子从哪来：随机抽一个；今日人生（按本地日期，今天所有人都出生成同一个婴儿）；档案号（种子的可逆写法，
// 朋友之间分享「你也来过一遍这个人」）。还有只出生、不过这一生的预览：首页上先看看这个婴儿是谁。
// 种子只决定出生那一刻，后面怎么过还看玩家的输入（同样的种子 + 同样的输入 = 一模一样的一生）。
import { S, birth, placeName, setS, type Life } from '../engine';

/** 随机抽一个种子（界面上的随机，不是引擎的随机数流） */
export const randomSeed = () => (Date.now() ^ Math.floor(Math.random() * 2 ** 31)) | 0;

// ===== 档案号 =====
// 种子当作无符号 32 位数写成 10 位数字，末尾加一位 Damm 校验码：抄错一位、相邻两位写颠倒都认得出来，
// 不会悄悄变成另一个婴儿。4-4-3 分组：0412-7839-052。不带年份：出生年现在都一样，带上只是更长、更难抄
const DAMM = ['0317598642', '7092154863', '4206871359', '1750983426', '6123045978', '3674209581', '5869720134', '8945362017', '9438617205', '2581436790'];
function damm(d: string) {
  let c = 0;
  for (const ch of d) c = +DAMM[c][+ch];
  return c;
}
/** 种子 → 11 位数字（10 位种子 + 1 位校验） */
export function fileCode(seed: number) {
  const d = String(seed >>> 0).padStart(10, '0');
  return d + damm(d);
}
/** 种子 → 档案号 */
export function fileNoOf(seed: number) {
  const c = fileCode(seed);
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
}
/** 抄来的档案号里的数字：全角数字（中文输入法）换成半角，分隔符、空格都去掉 */
export const fileDigits = (s: string) => s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\D/g, '');
/** 档案号 → 种子。位数不对、校验不过返回 null */
export function seedOfFileNo(s: string): number | null {
  const d = fileDigits(s);
  if (d.length !== 11 || damm(d) !== 0) return null;
  const u = Number(d.slice(0, 10));
  return u > 0xFFFFFFFF ? null : u | 0;
}

// ===== 今日人生 =====
const pad = (n: number) => String(n).padStart(2, '0');
/** 本地日期，例如 2026-11-02 */
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** 这一天的种子：日期的 FNV-1a 哈希再搅一遍（murmur3 的 fmix32），相邻两天的婴儿毫不相干 */
export function daySeed(key: string) {
  let h = 0x811c9dc5;
  for (const ch of 'cn14|' + key) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h | 0;
}

// ===== 只出生，不过这一生 =====
export interface Baby { name: string; sex: Life['sex']; place: string; rural: boolean; q: number }
/** 这个种子会出生成什么样的婴儿。和 newLife 走的是同一个 birth，所以和真的出生一模一样；
 *  像 runCompanion 那样借用 S，算完放回去：当前这一生（没过完的、已经离世的）一位都不变 */
export function babyOf(seed: number): Baby {
  const keep = S;
  try {
    birth(seed);
    return { name: S.name, sex: S.sex, place: placeName(), rural: S.rural, q: S.q };
  } finally {
    setS(keep);
  }
}
