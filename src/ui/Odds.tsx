// 几率：一排五个圆点（和家境的 ●●●●○ 同一套样式）加一个小号数字「约60%」。抉择选项带 p（types.ts 的 Choice）的都画成这样（Modal.tsx），
// 别处要写「成了」的几率也用它：颜色、大小、位置全游戏一致，不加说明文字
import { dots } from './util';

/** 约多少：取整到 5%，夹在 5% 到 95% 之间（几率不写成「约0%」「约100%」：那就不叫几率了） */
export const oddsPct = (p: number) => Math.round(Math.max(0.05, Math.min(0.95, p)) * 20) * 5;
/** 实心几个：按写出来的那个数算，每满 20% 一个（向下取整），至少 1 个（几率再小也不是零）。
 *  四舍五入的话，50% 画成 ●●●○○ 像六成、90% 五个实心像必成；向下取整，95% 也只有四个，五个实心留给不存在的「一定」。
 *  按 p 本身算的话，0.88 和 0.91 都写「约90%」，点数却不一样 */
export const oddsDots = (p: number) => Math.max(1, Math.min(4, Math.floor(oddsPct(p) / 20)));

export function Odds({ p }: { p: number }) {
  const pct = oddsPct(p);
  return <span className="odds" aria-label={`约${pct}%`}><span className="dots">{dots(oddsDots(p))}</span><small>约{pct}%</small></span>;
}
