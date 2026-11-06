// 家里的担子：二十五到四十五岁最紧的那几年，压在身上的不只是房贷。孩子的补习班、兴趣班、学杂费，老家爸妈那头要寄的钱，
// 每个月发了工资先要拿出来，剩下的才是过日子的钱（和月供、房租一样，finance.ts 的 incQ 先扣掉它们）。
// 原来这些都折在「上学的孩子算 0.8 个人」里，一般的人家月月有结余，拮据的年份只有百分之二：日子没有压力，也看不出家境（2026-11 改，见 docs/finance.md「日子的压力」）。
// 都只从余钱里出：钱不够的那几个月就交不上，孩子的班停了、给家里的钱少寄了，时间线上写一句（不借钱去交）。
import { S } from './state';
import { MONTHS } from './monthly';
import { placeInc } from './place';
import { clamp } from './rng';
import { homeIncome, homeParents } from './parents';
import { sibsAlive } from './family';
import { LIVE_MID } from './budget';
import { log, nthOf, seedSay } from './journal';
import { wan } from './format';

declare module './types' {
  interface Life {
    kidCostOff?: number; // 连着几个月孩子的班交不上了
    parGiveA?: number;   // 第一次给爸妈寄钱是几岁（写一句）
    parAidA?: number;    // 第一次是爸妈贴补你（写一句）
  }
}

// 每个孩子一年的补习、兴趣班、学杂费，按当地人均可支配收入的几成（估计：一线城市一个孩子一年的课外班一两万，县城几千；
// 高中三年的学费、资料费、补课最贵）。上幼儿园以前、读完高中以后不算（大学另交，finance.ts 的 uniMonth）
const KID_COST: [number, number][] = [[3, 0.06], [6, 0.1], [12, 0.16], [15, 0.24]];
const kidK = (a: number) => { let k = 0; for (const [from, x] of KID_COST) if (a >= from) k = x; return a >= 18 ? 0 : k; };
/** 孩子的补习班、学杂费（一年）。家里过得宽的报得多一些、贵一些（0.8–1.5 倍，估计） */
export function kidCostY() {
  let k = 0;
  for (const c of S.fam.kids) if (c.alive && !c.ex) k += kidK(c.age);
  if (!k) return 0;
  return placeInc() * k * clamp((S.liveX ?? LIVE_MID) / LIVE_MID, 0.8, 1.5);
}

// 给爸妈的钱：爸妈五十五岁以后（或者病了），家里的进项每人不到老家人均收入的这么多（多是种地的、打零工的、只有城乡居民养老金的），
// 在外面挣钱的子女每年往家里寄一些（估计：每位老人一年约老家人均收入的四分之一，成年的兄弟姐妹分摊；农村外出打工的人常把收入的两三成寄回家）。
// 爸妈过得去的不寄；爸妈的积蓄花完了另有贴补（household.ts）
const PAR_POOR = 0.6, PAR_GIVE_K = 0.25, PAR_OLD = 55;
const parentsAll = () => homeParents().filter(w => S.fam[w].alive);
export function parGiveY() {
  if (!S.indep || S.age < 22) return 0;
  const all = parentsAll();
  if (!all.some(w => S.fam[w].age >= PAR_OLD || S.fam[w].ill)) return 0;
  const home = placeInc(S.home);
  if (homeIncome() / all.length >= home * PAR_POOR || S.famMoney > home * 3) return 0;
  return home * PAR_GIVE_K * all.length / (1 + sibsAlive().filter(s => s.age >= 18).length);
}
// 反过来，家里有钱的：你四十五岁以前、成了家、日子过得紧（这一年照计划只够普通以下），爸妈每年贴一些（估计：老家人均收入的四成，
// 不超过爸妈积蓄的二十分之一）。这就是家境的兜底：同样的工资、同样的房贷，有人每个月数着钱过，有人过年爸妈塞一个红包就缓过来了
const AID_RICH = 6, AID_K = 0.4, AID_MAX = 0.05;
export function parAidY() {
  if (!S.indep || S.age >= 45 || !parentsAll().length || S.famDebt > 0) return 0;
  const home = placeInc(S.home);
  if (S.famMoney < home * AID_RICH || (S.tier ?? 1) > 1 || !(S.fam.married || S.fam.kids.some(k => k.alive && !k.ex))) return 0;
  return Math.min(home * AID_K, S.famMoney * AID_MAX);
}

/** 月底：家里有钱的爸妈贴补你；孩子的班、给爸妈的钱，从余钱（spare）里出。返回这个月孩子的花销、和爸妈之间净转出去多少（贴补是负的） */
export function burdenMonth(spare: number) {
  const aid = parAidY() / MONTHS;
  if (aid > 0) { S.famMoney -= aid; aidLine(aid); spare += aid; } // 钱进你的账由 finance.ts 记（和给爸妈的钱抵着算）
  const kidDue = kidCostY() / MONTHS, parDue = parGiveY() / MONTHS;
  if (!kidDue && !parDue) { S.kidCostOff = 0; return { kid: 0, par: -aid }; }
  // 先顾爸妈那头，再是孩子
  const par = Math.min(parDue, Math.max(0, spare));
  const kid = Math.min(kidDue, Math.max(0, spare - par));
  if (par > 0) { S.famMoney += par; if (parDue >= 100) parGiveLine(parDue); } // 写的是每个月该寄的数（这个月余钱不够、少寄了的，不写成「每个月打 0 元」）
  if (kidDue > 0 && kid < kidDue * 0.5) {
    S.kidCostOff = (S.kidCostOff || 0) + 1;
    if (S.kidCostOff === 3) kidOffLine();
  } else if (kid >= kidDue) S.kidCostOff = 0;
  return { kid, par: par - aid };
}
function parGiveLine(m: number) {
  if (S.parGiveA != null) return;
  S.parGiveA = S.age;
  const w = homeParents().length === 1 ? (homeParents()[0] === 'mom' ? '妈妈' : '爸爸') : '爸妈', x = wan(Math.round(m / 100) * 100);
  log(seedSay('parGive', [`${w}老了，家里没什么进项。从这个月起，你每个月给家里打${x}。`, `${w}在电话里说家里什么都不缺。你没多问，每个月发了工资，先给家里转${x}。`,
    `${w}的药钱、人情、过年的年货，都靠你们几个孩子凑。你每个月往家里寄${x}。`, `你给${w}办了一张卡，每个月往里打${x}。${w}说用不着，卡却一直带在身上。`]), 'ev');
}
function aidLine(m: number) {
  if (S.parAidA != null) return;
  S.parAidA = S.age;
  const w = homeParents().length === 1 ? (homeParents()[0] === 'mom' ? '妈妈' : '爸爸') : '爸妈', y = wan(Math.round(m * MONTHS / 1e3) * 1e3);
  log(seedSay('parAid', [`${w}知道你们手头紧，说每年贴你们${y}。你说不用，${w}说：「又不是给你的，是给孩子的。」`, `过年回家，${w}塞给你一张卡，说以后每年往里打${y}。「我们老两口花不了那么多。」`,
    `${w}说，房贷压得紧就说一声，家里还有。从那以后，每年都有${y}打到你卡上。`]), 'ev');
}
function kidOffLine() {
  const k = S.fam.kids.find(c => c.alive && !c.ex && c.age >= 3 && c.age < 18);
  if (!k) return;
  const t = k.sex === 'M' ? '他' : '她';
  const line = nthOf('kidOff', [
    seedSay('kidOff1', [`钱紧，${k.name}的补习班停了。${t}没说什么，晚上自己对着手机上的网课做题。`, `${k.name}的兴趣班交不上钱了，你跟老师说先停一学期。回家的路上，${t}一直没说话。`,
      `${k.name}的辅导班到了续费的时候，你在缴费的页面上看了很久，最后关掉了。`, k.age >= 12 ? `${k.name}说班上的同学都在补课，你说咱们先自己学。${t}点点头，把书包拎回了房间。` : `${k.name}的舞蹈班、画画班，只留了一个。${t}挑了画画。`]),
    `${k.name}的补习班又停了。这一回是${t}自己先开的口：「我不去了，去了也就那样。」`,
  ]);
  if (line) log(line, 'bad');
}
