// 生活开销：你自己和父母家用同一套规则。
// 一家人一个月的日常开销（吃穿、交通、教育、看病……；房租、房贷另算）＝ 当地每人日常开销 × 家里算几个人 × 每人花当地的几倍。
// 每人花当地的几倍看每个「算的人」的收入是当地人均的几倍（r）：r 在 1 以下按 √r（钱都花在刀刃上），1 以上按 r^LIVE_E。
// 意思是：家里算的人越多花得越多（但比人头省）；收入越高花得越多，花掉的比例慢慢变低，但多挣的钱大半跟着花出去，不会攒下一大半。
// 原来一律是 √r：挣得多的人家只花掉三四成，中年以后存款一路涨到几百万上千万，买房、孩子、老人生病都压不住，
// 钱对选择没有分量（2026-11 改，见 docs/finance.md「钱的分量」）。
// 一个人过、两口子、有孩子、退休，比例各不一样：两口子都上班最能存钱，有了孩子钱就紧了，只有一个人挣钱的更紧。
// 收入每年过生日的时候看一次：月供、房租先扣掉，剩下的才按收入过日子（finance.ts），加上存款能贴补的一点；收入一下子少了，日子也是慢慢紧下来的。
// 档位（拮据……富足）是这一家每个人花的钱相当于当地的几倍，只是个说法。
// 过得好坏的增减益（liveFx）按实际花的钱连续变化：多花一点就好一点，省一点就差一点，生活方式的每个选项都看得出来（stats.ts 的 drift、离婚风险）。
// 日子长期紧巴巴的伤得更重。
import { MONTHS } from './monthly';
import { planOf } from './plans';
import { clamp } from './rng';
import { flog, fpow } from './fmath';

const LN2 = flog(2);

// from：每人花的钱达到当地每人日常开销的几倍算这一档。
// 照常过的人家比原来多花了，档位整体往上挪了一成（原来 0.9 / 1.35 / 1.9 / 2.7）：一般的人家还是普通、小康，挣得多的才宽裕、富足
// 2026-11 又往上挪了一截（原来 1.0 / 1.5 / 2.1 / 3.0）：「当地每人日常开销」是按人头的平均，一家三口只算 2.4 个人，
// 一家人花得和当地一般人家一样多，每个算的人就是当地的 1.2–1.3 倍。原来的界下，花得比当地一般人家还少一截的也算普通，
// 二十五到六十岁拮据的年份只有百分之二，富足的一成多（见 docs/finance.md「日子的压力」）
export const TIERS = [
  { n: '拮据', from: 0 },
  { n: '普通', from: 1.45 },
  { n: '小康', from: 2.05 },
  { n: '宽裕', from: 2.8 },
  { n: '富足', from: 3.9 },
];
// 过得好坏的增减益：每人实际花的钱是当地每人日常开销的 x 倍，以一般人家的 LIVE_MID 为零，按 log2(x / LIVE_MID) 算。
// 往下陡、往上缓：省掉的是吃穿和人情往来，多花的是锦上添花。h、so、hl：幸福、人际、健康的目标值；div：离婚风险的倍数（为钱吵架）。
// 零点原来 1.65、往下每少一半幸福 −11：一般的人家过得比零点还好一点，四十岁幸福中位 81。现在一般的人家在零点下面一点，钱紧读得出来
export const LIVE_MID = 2.0;
const FX = { h: [13, 16, -16, 10], so: [8, 9, -10, 6], hl: [4, 5, -5, 3] }; // 往下每翻一倍、往上每翻一倍，下限、上限
export function liveFx(x: number) {
  const l = flog(Math.max(0.3, x) / LIVE_MID) / LN2;
  const f = (k: keyof typeof FX) => { const [dn, up, lo, hi] = FX[k]; return clamp(l < 0 ? l * dn : l * up, lo, hi); };
  return { h: f('h'), so: f('so'), hl: f('hl'), div: l < 0 ? 1 - 0.5 * l : 1 - Math.min(0.15, 0.15 * l) };
}
// 一家三口算 2.4 个人，比人头少，所以照常过的时候每个「算的人」要比当地人均花得多一些。
// 原来 1.2（让一般的人家花掉的比例对上全国的平均，约五成半）；现实里省下来的钱大多又流进了房子、孩子、老人，游戏里只有一部分写成了事件，
// 所以多花一些（估计：60 岁存款的中位数几十万、p90 三四百万，见 docs/finance.md「钱的分量」）。
// 2026-11 从 1.45 提到 1.6：多出来的钱原来攒着，挣得一般的人家到老也有一百来万；现在大多花在吃穿用度上，月光的多了（「日子的压力」）
export const LIVE_K = 1.6;
// 每人的收入在当地人均以上的，每人花的钱按收入的 LIVE_E 次方涨（估计：上千万的只有百分之二左右，多是家境好、读得好、拆迁的）
export const LIVE_E = 0.75;
// 存款也撑着日子：每年按存款的 4% 算进收入（存款多的人家花得也多，钱不会只攒不花）
const SAVE_USE = 0.04;
// 吃穿的底线：每人至少花当地日常开销的六成，再穷也省不过这条线
export const FLOOR = 0.6;
// 收入少了，日子每年最多紧一成半（习惯了的日子不会一下子变）
const HABIT = 0.85;
// 拮据的月份（大致连续）攒到这么多，就是「长期拮据」：幸福、健康再低一截
export const POOR_LONG = 36;
// 拮据不只是目标值低：每年还直接扣掉这么多幸福、健康（吃不好、为钱发愁、小病拖着），长期拮据的翻倍（stats.ts 的 drift）
// 原来 4、1.5：拮据的年份只有百分之二的时候不显；现在近两成，四十岁拮据的人幸福中位只剩 35，像苦情戏。紧，但还有盼头
export const POOR_HURT = { h: 2, hl: 1 };
// 生活方式（plans/style.ts）。照常、过好一点：照常花的几倍。
// 省着过不按收入打折：过当地普通人家的日子（每人花当地日常开销的 SAVE_LV 倍，在「普通」这一档中间），收入再高也是这个数——
// 一个月挣三万的人省着过，就是和当地一般人一样过，不是照样宽裕。照常过本来就比这还省的人家，再紧一紧，少花 SAVE_CUT
export const STYLE_K: Record<string, number> = { normal: 1, more: 1.3 };
export const SAVE_LV = 1.7, SAVE_CUT = 0.25;
export const styleOf = () => planOf('style') || 'normal';

/** 家里算几个人：第一个大人 1，别的大人各 0.6（住在一起很多东西共用）；孩子 6 岁前 0.5，上学的 0.8（学费、课外班、生活费） */
export const familySize = (adults: number, children: number[]) =>
  Math.max(1, 1 + 0.6 * Math.max(0, adults - 1) + children.reduce((t, a) => t + (a < 6 ? 0.5 : 0.8), 0));

/** 这一年的收入相当于当地几个人的。inc：一个月的收入；cash：存款；y0：当地人均收入（一年）；prev：上一年的；habit：最多比上一回少到几成 */
export function incUnits(inc: number, cash: number, y0: number, prev?: number, habit = HABIT) {
  const q = (inc + Math.max(0, cash) * SAVE_USE / MONTHS) / (y0 / MONTHS);
  return prev != null ? Math.max(q, prev * habit) : q;
}
/** 吃穿的底线（一个月）。c：当地每人日常开销（一年） */
export const floorCost = (c: number, size: number) => c / MONTHS * size * FLOOR;
/** 每个「算的人」的收入是当地人均的 r 倍，每人花当地日常开销的几倍（LIVE_K 倍之前）：平均以下 √r，平均以上 r^LIVE_E（在 r = 1 接上） */
export const spendUnits = (r: number) => r <= 1 ? Math.sqrt(Math.max(0, r)) : fpow(r, LIVE_E);
/** 一个月的日常开销。q：收入相当于当地几个人的；c：当地每人日常开销（一年）；style：生活方式（plans/style.ts） */
export function livingCost(q: number, c: number, size: number, style = 'normal') {
  const usual = c / MONTHS * LIVE_K * size * spendUnits(q / size);
  const v = style === 'save' ? Math.min(c / MONTHS * size * SAVE_LV, usual * (1 - SAVE_CUT)) : usual * (STYLE_K[style] || 1);
  return Math.max(v, floorCost(c, size));
}
/** 一个月花了 spend，每人是当地每人日常开销的几倍 */
export const liveX = (spend: number, c: number, size: number) => spend / (c / MONTHS * size);
/** 一个月花了 spend，算哪一档 */
export function tierOf(spend: number, c: number, size: number) {
  const x = liveX(spend, c, size);
  for (let i = TIERS.length - 1; i > 0; i--) if (x >= TIERS[i].from) return i;
  return 0;
}
/** 拮据的月份：拮据的月份加一，不拮据的月份减二（日子缓过来了，慢慢就忘了） */
export const poorStep = (n: number | undefined, t: number) => t === 0 ? (n || 0) + 1 : Math.max(0, (n || 0) - 2);
