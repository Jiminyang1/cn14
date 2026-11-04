// 几率：一排五个圆点（和家境的 ●●●●○ 同一套样式）加一个小号数字「约60%」。抉择选项带 p（types.ts 的 Choice）的都画成这样（Modal.tsx），
// 别处要写「成了」的几率也用它：颜色、大小、位置全游戏一致，不加说明文字
import { dots } from './util';

/** 实心几个：round(p×5)，至少 1 个（几率再小也不是零） */
export const oddsDots = (p: number) => Math.max(1, Math.min(5, Math.round(p * 5)));
/** 约多少：取整到 5%，夹在 5% 到 95% 之间（几率不写成「约0%」「约100%」：那就不叫几率了） */
export const oddsPct = (p: number) => Math.round(Math.max(0.05, Math.min(0.95, p)) * 20) * 5;

export function Odds({ p }: { p: number }) {
  const pct = oddsPct(p);
  return <span className="odds" aria-label={`约${pct}%`}><span className="dots">{dots(oddsDots(p))}</span><small>约{pct}%</small></span>;
}
