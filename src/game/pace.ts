// 节奏：界面上一年走多快。只决定每一帧往前推多少，不碰模拟：tickTo 的结果只取决于在哪些时刻做了什么（见 lifecycle.ts），
// 所以快一点慢一点，同一个种子、同样的输入过出来的一生一模一样。这里只读这一生的状态（队列、年龄、进度），不改它，也不用随机数。
// 1× 时一年 40 秒；没什么事的那一段自动快 QUIET_K 倍，快到有事（抉择、里程碑、人生大事、回响）的时候恢复正常，
// 刚发生过人生大事、刚做完抉择的那个月也按正常速度走（让人看清楚结果）；6 岁以前、60 岁以后整体再快一点，读大学的那几年慢一些。
// 「有事」的时候不多（约一成的时间），没事时快得太多一生就太短：快 1.6 倍时一生约 32 分钟，2.5 倍只有 23 分钟
import { ECHO_EVENTS, EVMAP, LATE_EVENTS, type Life, type QueueItem } from '../engine';

export const YEAR_SEC = 40;
export const KID_AGE = 6, KID_K = 2;    // 6 岁以前快一倍
export const OLD_AGE = 60, OLD_K = 1.1; // 60 岁以后快一成
// 读大学的那几年慢三成：一生里时间最多、事也最多的几年（content/campus.ts），体感上要长一些
export const UNI_K = 0.7;
const UNI_SCHOOL = new Set(['本科', '大专', '硕士']);
export const QUIET_K = 1.6;             // 没什么事的时候
export const MAX_K = 3.5;               // 最多快这么多（小时候没事的时候）
export const NEAR = 1 / 12;             // 一个月以内有事，就按正常速度走
export const LINGER = 1;                // 上个月、这个月有过人生大事或抉择，也按正常速度走
/** 年龄的倍数（大事记上「1年≈X秒」按它算） */
export const ageK = (a: number) => a < KID_AGE ? KID_K : a >= OLD_AGE ? OLD_K : 1;
/** 人生阶段的倍数：在读大学的时候慢一些 */
export const stageK = (L: Life) => L.school && UNI_SCHOOL.has(L.school) ? UNI_K : 1;

let ECHO: Set<string> | null = null;
const echo = () => ECHO ||= new Set([...ECHO_EVENTS, ...LATE_EVENTS].map(e => e.id));
/** 队列里这一条算不算「有事」：抉择、里程碑、人生大事（事件的 big）、回响。日常片段和一般的随机事件不算 */
export function notable(e: QueueItem) {
  if (e.type === 'dec' || e.type === 'ms') return true;
  return e.type === 'ev' && (!!EVMAP[e.id]?.big || echo().has(e.id));
}
/** 接下来一个月里有没有事（队列按 at 排好了；只排到这个月，下个月的事月初才排进来） */
export function ahead(L: Life) {
  for (const e of L.queue) {
    if (e.at - L.t > NEAR) break;
    if (notable(e)) return true;
  }
  return false;
}
/** 刚发生过人生大事、刚做完抉择（时间线上最新的几条，记的是公历年月） */
export function after(L: Life) {
  const now = (L.birthYear + L.age) * 12 + L.birthMonth - 1 + L.month;
  for (const e of L.log) {
    if (now - (e.y * 12 + e.m - 1) > LINGER) break;
    if (e.x || e.k === 'choice') return true;
  }
  return false;
}
export const busy = (L: Life) => ahead(L) || after(L);
/** 这一刻的时间倍数 */
export const paceK = (L: Life) => Math.min(MAX_K, ageK(L.age) * stageK(L) * (busy(L) ? 1 : QUIET_K));

// 测出来的：按这个节奏跑完整的一生（npm run calib -- pace），每个年龄段里一年平均实际走几秒。
// 出生登记表上「活到平均寿命大约几分钟」按它估计。原来一年一直 40 秒，一生约 50 分钟；现在约 32 分钟
export const SEC_KID = 13, SEC_MID = 26.7, SEC_OLD = 23.5;
/** 活到 le 岁大约要几分钟（不算做抉择的时间） */
export const lifeMin = (le: number) => Math.round((Math.min(le, KID_AGE) * SEC_KID + Math.max(0, Math.min(le, OLD_AGE) - KID_AGE) * SEC_MID + Math.max(0, le - OLD_AGE) * SEC_OLD) / 60);
