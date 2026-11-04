// 大病：治疗、医保报销、存活，以及死亡。

import { illDoc, markDoc } from './docs';
import { CAUSE, DIAG, deathProb, pickCause } from './mortality';
import { JOBS } from './career';
import { S } from './state';
import { chance } from './rng';
import { fpow } from './fmath';
import { eff } from './stats';
import { log, major } from './journal';
import { MONTHS, calMonth, calYear, perMonth } from './monthly';
import { deathScene } from './farewell';

declare module './types' {
  // am：确诊在第几个月（年龄 × 12 + 月份，下同）；mo：开始治疗以后过了几个月
  // early：定期体检时发现得早（plans/health.ts），治疗中的死亡率乘 ILL_EARLY
  interface Illness { am?: number; mo?: number; early?: number }
  interface Death { month?: number }                // 离世是公历几月（year 是公历哪一年）
}
/** 这一生的第几个月：年龄 × 12 + 这一年的第几个月 */
export const lifeMonth = (m = S.month) => S.age * MONTHS + m;

// ===== 大病：存活、费用、医保（来源见 research/health.json） =====
// 每年死亡概率按 5 年生存率换算：癌症全国 43.7%（城市 46.7%、农村 33.6%，国家癌症中心 2019–2021）；
// 去三甲约为平均的 1.1 倍、本地医院约 0.8 倍（按城乡差距推算，估计）；不治疗约为 0.2 倍。
// 心梗：院内死亡约 4%，出院后一年约 2.8%；脑卒中：一年死亡 3.3%–13.4%，13%–33% 留下较重残疾。
export const ILL = {
  cancer: { die: { big: 0.135, local: 0.19, none: 0.38 }, cost: { big: 120000, local: 55000, none: 10000 } },
  // 心脏病和中风原来是同一个价钱。放支架：2021 年冠脉支架集采以后，PCI 住院一次约三四万（估计）；
  // 中风：大医院取栓、神经内科住一个月再做康复要七八万，本地医院住院加康复约三万，不住院在家养着也要买药、做康复（估计）
  heart: { die: { big: 0.04, local: 0.06, none: 0.2 }, cost: { big: 40000, local: 22000, none: 3000 } },
  stroke: { die: { big: 0.05, local: 0.09, none: 0.2 }, cost: { big: 75000, local: 30000, none: 8000 }, disable: 0.25 },
  liver: { die: { big: 0.15, local: 0.2, none: 0.4 }, cost: { big: 60000, local: 35000, none: 8000 } },
  resp: { die: { big: 0.07, local: 0.09, none: 0.16 }, cost: { big: 20000, local: 10000, none: 3000 } },
};
// 医保：职工医保（正式工作）还是城乡居民医保。住院费用的实际报销比例（含目录外自费）：
// 肺癌研究里职工约 49%、居民约 37%；居民医保在三级医院的目录内报销比例（61.7%）明显低于基层（79.4%）；异地就医再低一些。
export const empIns = () => !!(S.hpfOn || S.flags.empIns || (JOBS[S.job] && (JOBS[S.job].stable || JOBS[S.job].priv)));
export function reimburse(where) {
  const emp = empIns();
  let r = emp ? (where === 'big' ? 0.47 : 0.55) : (where === 'big' ? 0.33 : 0.45);
  if (where === 'big' && S.loc.kind !== 'big' && S.loc.kind !== 'capital') r -= 0.08; // 异地就医
  return { r: Math.max(0.2, r), emp };
}
export const oop = (k, where) => Math.round(ILL[k].cost[where] * (1 - reimburse(where).r) / 1e3) * 1e3;
// 治疗按月判定：上面的年死亡率按 perMonth 换成每月；复查、吃药的钱从第二年起每月记 1/12；治满 5 年（60 个月）算挺过来。
// 原来按年时，治疗从年中开始，到年底才第一次判定，5 次判定实际只覆盖约 4.6 年；按月以后是完整的 5 年
export const ILL_SURVIVE_MO = 60;
// 确诊了却一直没有开始治疗（抉择没来得及做）：约一年后离世
export const ILL_UNTREATED_MO = 12;
// 发现得早（定期体检开着时确诊）：治疗中的死亡率减半（估计；早期癌症的生存率远高于晚期）。
// illHook.early 由 plans/health.ts 设上：发现得早就返回确诊时写的那句话，否则是 null
export const ILL_EARLY = 0.5;
export const illHook: { early?: (k: string) => string | null } = {};
/** 这样治，这一年死于这场病的概率（illMonth 按月判定用它） */
const illDieY = (k: string, treat: string, early?: number) => (ILL[k] || ILL.cancer).die[treat] * (S.rural && k === 'cancer' ? 1.15 : 1) * (early ? ILL_EARLY : 1);
/** 挺过这场病的几率：治满五年、每年都没死于这场病（每月按 perMonth 判定，五年下来正好是这个数）。抉择「治疗」的选项上画成几率；
 *  别的死因照常，不算在里面 */
export const illSurviveP = (k: string, treat: 'big' | 'local') => fpow(1 - illDieY(k, treat, S.flags.ill?.early), ILL_SURVIVE_MO / MONTHS);
export function illMonth() {
  const il = S.flags.ill;
  il.mo++;
  const p = illDieY(il.k, il.treat, il.early);
  if (il.mo > MONTHS && il.treat !== 'none') eff({ money: -oop(il.k, il.treat) * 0.3 / MONTHS });
  if (chance(perMonth(p))) { die(il.k); return true; }
  if (il.mo >= ILL_SURVIVE_MO && il.treat !== 'none') { S.flags.ill = null; S.flags.survivor = 1; markDoc('ill', '痊愈', 'green'); log('复查结果一直稳定。医生说，可以算是挺过来了。', 'good'); eff({ h: 8 }); }
  return false;
}
export function die(k) {
  S.phase = 'end'; S.pending = null; S.queue = [];
  // 长到 110 岁（endYear 里）离世时已经过了生日，S.month 也已经归零
  S.death = { age: S.age, cause: k, year: calYear(), month: calMonth() };
  major(deathScene(k), 'death');
}
/** 离世那一幕：时间线上的那一条（结局页最上面也是它）。没有的时候（不该发生）退回一句话 */
export const deathText = (L = S) => L.log.find(e => e.k === 'death')?.t || (L.death ? `${L.death.age}岁，你因为${CAUSE[L.death.cause]}离开了这个世界。` : '');

// ===== 每个月月底 =====
const MAJOR = ['cancer', 'heart', 'stroke', 'liver', 'resp'];
/** 生病和死亡，每个月判定一次（年概率按 perMonth 换算）：在治疗中的按治疗结果算；没生病的按生命表判定会不会出事（大病先确诊、给一次治疗的机会）；
 *  确诊了却一直没开始治疗的，约一年后离世。返回这个月是否离世 */
export function healthMonth(m: number): boolean {
  const a = S.age, il = S.flags.ill;
  if (il) {
    if (il.treat) { if (illMonth()) return true; }
    else if (lifeMonth(m) - (il.am ?? il.at * MONTHS + MONTHS - 1) >= ILL_UNTREATED_MO) { die(il.k); return true; }
    // 生病期间（治疗中，或确诊后还没决定怎么治）：大病本身的风险之外，其他死因照常存在（否则高龄时确诊反而更安全）
    if (chance(perMonth(deathProb()))) { die(pickCause()); return true; }
    return false;
  }
  if (chance(perMonth(deathProb()))) {
    const k = pickCause();
    if (MAJOR.includes(k) && a >= 35 && chance(0.55)) {
      const early = illHook.early?.(k) || null;
      S.flags.ill = early ? { k, at: a, am: lifeMonth(m), mo: 0, early: 1 } : { k, at: a, am: lifeMonth(m), mo: 0 };
      illDoc(k, m);
      major(early || DIAG[k], 'bad'); // 大病是人生大事；后面跟着治疗的抉择
      return false;
    }
    die(k); return true;
  }
  return false;
}
