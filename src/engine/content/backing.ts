// 家里兜不兜得住：同一个关口，家里有钱的多一条路，没钱的少一条、要借（见 AGENTS.md「命运的冲击」）。
// 原来家境只在前二十年读得出来：二十五岁以后，家境 5 和家境 2 遇到的是同一张选项单。只做最显眼的三处：
// · 毕业去向：本科毕业、爸妈拿得出钱的，多一条出国读一两年硕士的路，钱从家里的账上出；家里穷的，考研写清楚要靠助学贷款；
// · 治疗：爸妈拿得出钱、你自己手上又不宽裕的，去大城市大医院的钱由家里出；手上的钱不够的，写清楚要借多少；
// · 买房：首付里爸妈能出多少写清楚（拆迁款也说出来），一分也拿不出的也写一句。
// 都是写进抉择里的选项和说明，选不选、怎么选还是玩家的事；之后的回响（abroadEcho）在 BACKING_EVENTS。
import { S } from '../state';
import { pick, wpick } from '../rng';
import { wan } from '../format';
import { parentsHelp, parentsWord } from '../parents';
import { admit } from '../education';
import { demolHelp } from '../demol';
import { SCHOOL_COST } from '../household';

declare module '../types' {
  interface Flags {
    abroad?: { n: string; city: string; at: number; cost: number; y: number; back?: number }; // 出国读研：哪个国家、哪座城市、几岁去的、家里花了多少、读几年、几岁读完
  }
}

// 出国读研一共要花多少（学费加生活费，估计）：英国、新加坡一年制，美国、澳大利亚、日本、德国两年
const ABROAD = [
  { n: '英国', city: '伦敦', y: 1, cost: 45e4, w: 3 },
  { n: '澳大利亚', city: '墨尔本', y: 2, cost: 70e4, w: 2 },
  { n: '美国', city: '波士顿', y: 2, cost: 100e4, w: 1.5 },
  { n: '新加坡', city: '新加坡', y: 1, cost: 40e4, w: 1.5 },
  { n: '日本', city: '东京', y: 2, cost: 35e4, w: 1.5 },
  { n: '德国', city: '慕尼黑', y: 2, cost: 25e4, w: 1 },
];
type Dest = typeof ABROAD[number];
/** 毕业去向（本科）：爸妈拿得出钱的，多一条出国读研的路。返回选项和去哪儿；拿不出的是 null */
export function abroadChoice(lv: number) {
  const pw = parentsWord();
  if (lv !== 6 || !pw || S.flags.abroad || S.q < 3) return null;
  const ok = ABROAD.filter(a => a.cost <= parentsHelp());
  if (!ok.length) return null;
  const a: Dest = wpick(ok.map(x => [x, x.w]));
  return { a, c: { k: 'abroad', label: `去${a.n}读研`, sub: `${a.y === 1 ? '一' : '两'}年，学费加生活费约${wan(a.cost)}，${pw}出`, w: [0, 0, 0, 0.5, 1, 1.5][S.q], tilt: { r: 0.3, e: 0.2 } } };
}
export function goAbroad(a: Dest) {
  const pw = parentsWord() || '家里';
  S.famMoney -= a.cost;
  admit('硕士', a.y);
  S.flags.abroad = { n: a.n, city: a.city, at: S.age, cost: a.cost, y: a.y };
  return { t: `${pw}拿出${wan(a.cost)}，送你去${a.n}读研究生。九月，你拖着两个大箱子在${a.city}落了地。${pw}送你到机场，转身的时候，偷偷抹了一把眼泪。`, k: 'good' as const, pic: 'master' };
}
/** 出国读完回来：毕业去向那一问的开头 */
export function abroadHead() {
  const A = S.flags.abroad;
  if (!A || A.back != null || S.school !== '硕士') return null;
  A.back = S.age;
  return `在${A.n}读完了硕士，你拖着同样的两个箱子回了国。`;
}
/** 考研：家里穷的，学费和生活费靠助学贷款（household.ts 的 payTuition 真的会去借） */
export const studyNote = () => S.q <= 2 && parentsHelp() < SCHOOL_COST.硕士 * 3 ? '；家里供不起，学费生活费要靠助学贷款' : '';

/** 治疗：去大医院的钱。fam：爸妈出；note：写在选项下面的那一句 */
export function illBack(cost: number) {
  const pw = parentsWord(), mine = Math.max(0, S.money - (S.debt || 0));
  if (pw && parentsHelp() >= cost && mine < cost * 1.5) return { fam: true, note: `；${pw}说这笔钱家里出` };
  if (mine < cost) return { fam: false, note: `；手上的钱不够，要借约${wan(Math.round((cost - mine) / 1e3) * 1e3)}` };
  return { fam: false, note: '' };
}
/** 爸妈替你出了治病的钱 */
export function famPays(cost: number) {
  S.famMoney -= cost;
  return `${parentsWord() || '家里'}拿出了${wan(cost)}。`;
}

/** 买房：爸妈那一份怎么说（help 是能拿出的钱，0 是拿不出）；pt：结了婚，「你爸妈」 */
export function houseHelpWord(help: number, pt: boolean) {
  const pw = parentsWord(); if (!pw) return '';
  const w = `${pt ? '你' : ''}${pw}`;
  if (help) return `${w}说${demolHelp() ? '当年的拆迁款还在，' : ''}能拿出${wan(help)}`;
  return `${w}帮不上忙`;
}

// ===== 回响 =====
export const BACKING_EVENTS: any[] = [
  // 出国读研那一年，家里花了多少：过了些年才算明白
  { id: 'abroadEcho', a: [30, 60], once: 1, w: 4, c: () => S.flags.abroad?.back != null && S.age - S.flags.abroad.at >= 8, run: () => {
    const A = S.flags.abroad, x = pick(['学生卡', '一张公交卡', '一沓发黄的超市小票']);
    return `收拾旧东西，翻出了在${A.city}读书时的${x}。那${A.y === 1 ? '一' : '两'}年，家里花了${wan(A.cost)}。你后来算过，那差不多是${parentsWord() ? '爸妈' : '爸妈当年'}攒了大半辈子的钱。`;
  } },
];
export const BACKING_DOM: Record<string, string> = { abroadEcho: 'family' };
