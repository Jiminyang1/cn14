// 每一局的日志：局 ID、种子、代码版本、玩家的所有输入（用来精确重放），以及排查用的事件（读档、报错……）。
// 输入记录和存档同时保存，所以两者总是对得上；事件只增不减。

/** 会影响模拟结果的玩家输入，记下发生时的年龄 a 和这一年的进度 t */
export type Input = { a: number; t: number } & (
  | { type: 'draw'; id: string; k: string }   // 弹窗为自动抉择抽了一次签（消耗随机数），k 是抽中的选项
  | { type: 'decide'; id: string; k: string }
  | { type: 'slot'; i: number; k: string | null } // 改第 i 格（focus.ts 的 setSlot）
  | { type: 'act'; k: string } // 做一件行动（actions.ts 的 doAct）
  | { type: 'card'; id: string; k: string } // 「今年」的一张牌，做了哪一项（cards.ts 的 playCard）
  | { type: 'plan'; k: string; v: string } // 改一个持续的计划（plans.ts 的 setPlan）
  | { type: 'auto'; on: boolean }
);
/** 不影响模拟结果、只用来排查的事件 */
export interface RunEvent { at: string; a?: number; t?: number; type: string; [k: string]: unknown }

export interface RunLog {
  id: string;
  seed: number;
  version: string;      // 代码版本（git commit，有未提交的改动时带 -dirty）
  startedAt: string;
  day?: string;         // 今日人生：哪一天的（seed.ts 的 dayKey），往世里标出来
  inputs: Input[];
  events: RunEvent[];
}

const MAX_EVENTS = 1000;
const pad = (n: number) => String(n).padStart(2, '0');

/** 局 ID：开始时间 + 种子（36 进制），例如 20261016-1532-k3x9q1。
 *  同一个种子可以开很多局（今日人生、抄来的档案号、同一个婴儿再过一遍），同一分钟里又开了一局的，后面加 -2、-3，日志不会混在一起 */
export function runId(seed: number, d = new Date(), n = 1) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}-${(seed >>> 0).toString(36)}${n > 1 ? '-' + n : ''}`;
}
export const seedOfRunId = (id: string) => parseInt(id.split('-')[2], 36) | 0;

/** taken：这个局 ID 已经用过了（浏览器里留着的那几局） */
export function newRun(seed: number, version: string, taken: (id: string) => boolean = () => false): RunLog {
  const d = new Date();
  let n = 1;
  while (taken(runId(seed, d, n))) n++;
  return { id: runId(seed, d, n), seed, version, startedAt: d.toISOString(), inputs: [], events: [] };
}

export function pushEvent(run: RunLog, ev: { type: string; [k: string]: unknown }): RunEvent {
  const e = { at: new Date().toISOString(), ...ev };
  run.events.push(e);
  if (run.events.length > MAX_EVENTS) run.events.splice(0, run.events.length - MAX_EVENTS);
  return e;
}
