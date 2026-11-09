// 游戏控制器：在 React 之外推进模拟（requestAnimationFrame），管理速度、暂停、存档、局日志和页面切换。
// 引擎直接修改当前人生对象 S，所以 React 组件通过 useGame() 订阅一个版本号，版本号变了就重新读 S。
// 会影响模拟结果的操作（抉择、改重心、开关自动抉择）一律先记进局日志，再通过 applyInput 生效，这样每一局都能精确重放。
import { useSyncExternalStore } from 'react';
import { CAUSE, S, autoPick, leOf, lifeLine, lifeTags, newLife, placeName, setS, tick, type Life, type LogEntry, type Pending } from '../engine';
import { sink } from './devsink';
import { applyInput } from './replay';
import { YEAR_SEC, ageK, lifeMin, paceK } from './pace';
import { newRun, pushEvent, type Input, type RunLog } from './runlog';
import { dayKey, daySeed, randomSeed, seedOfFileNo } from './seed';
import { clearSave, keepRun, loadPast, loadRuns, loadSave, savePast, writeSave } from './storage';

export type Screen = 'home' | 'birth' | 'life' | 'end';
// 节奏（pace.ts）：1× 时一年 40 秒；没什么事的那一段自动快一些，快到有事、刚有过大事的时候恢复正常；6 岁以前、60 岁以后再快一点。
// 只是界面推进的快慢，不影响模拟。活到平均寿命约 32 分钟，不算做抉择的时间（原来一年一直 40 秒，约 50 分钟）
export { YEAR_SEC, ageK };
export const yearSecOf = (_L: Life) => YEAR_SEC;
// 活到这个人的预期寿命大约要几分钟（出生登记表上显示）
const lifeMinOf = (L: Life) => lifeMin(leOf(L.born, L.sex, L.rural));
// 倍数变化时平滑地跟上（约半秒），进度条不会一下子跳快、跳慢
const PACE_EASE = 0.5;
let paceNow = 1;
export const SPEEDS = [1, 2, 4, 16];
// 快进：到下一件人生大事为止（遇到抉择本来就会停）
export type FF = false | 'big';
// 人生大事（journal.ts 的 major）：「下一件大事」停在这里；正常速度下画面在这里停一会儿，让人看清楚（只是界面停，不影响模拟）
const MAJOR_HOLD = 2200; // 毫秒
let holdUntil = 0;
const RENDER_MS = 120;   // 推进中界面最多每 120 毫秒刷新一次
const END_DELAY = 1500;  // 离世后停留在时间线上的时间
export const VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';

const listeners = new Set<() => void>();
let version = 0;
let lastEmit = 0;
function emit() { version++; lastEmit = performance.now(); for (const f of listeners) f(); }
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

// ===== 局日志 =====
let run: RunLog | null = null;
// 随机数只应该在引擎调用里消耗；两次引擎调用之间如果变了，说明界面上有代码动了它（会让重放对不上）
let lastRs: number | null = null;
function engine<T>(what: string, fn: () => T): T {
  if (S && lastRs != null && S.rs !== lastRs) event('warn', { message: `随机数在引擎之外被改动了（${what} 之前）` });
  try { return fn(); } finally { lastRs = S ? S.rs : null; }
}
function event(type: string, data: Record<string, unknown> = {}) {
  if (!run) return;
  sink.event(run.id, pushEvent(run, { type, a: S?.age, t: S?.t, ...data }));
}
// 记下一条输入并让它生效
function input(inp: Input) {
  run.inputs.push(inp);
  sink.event(run.id, { at: new Date().toISOString(), ...inp, type: 'input:' + inp.type });
  engine(inp.type, () => applyInput(inp));
}
const here = () => ({ a: S.age, t: S.t });
/** 选这一项的时候还不知道结果：选项带几率；高考的志愿表（「冲;稳;保」）；两步的抉择第二张带几率的（考研的「kaoyan|学校|专业」） */
export function unsure(d: Pending['d'], k: string) {
  const b = k.split('|')[0], c = d.choices.find(x => x.k === k) || d.choices.find(x => x.k === b);
  return c?.p != null || (d.form === 'zhiyuan' && k.includes(':')) || (k.includes('|') && !!d.ctx?.next?.[b]?.pair);
}


export const game = {
  screen: 'home' as Screen,
  pref: { len: 75 },       // 活到平均寿命大约几分钟（出生时按这个人的预期寿命算，出生登记表上显示）
  speed: 1,
  paused: false,
  ff: false as FF,     // 快进：到下一件人生大事
  yearSec: 45,         // 一年对应多少秒（出生时按平均寿命算）
  ended: false,        // 已经进入结局流程
  get run() { return run; },
  // 抉择的结果：选的时候还不知道成没成的（选项带几率 p：考研、表白；高考的志愿表），结算完弹窗翻到这一页，游戏停着，点「继续」才往下走。
  // 选项本身就是结果的（只做朋友、不办了）不翻。只是界面上的一步，不进局日志、不碰随机数；开着自动抉择的不停
  result: null as { id: string; title: string; es: LogEntry[]; scene: Pending | null } | null,

  /** 出生：随机抽一个种子 */
  bornNow() { this.born(randomSeed()); },
  /** 今日人生：今天所有人都出生成同一个婴儿。day 由首页传进来，和它上面写的是同一个婴儿（过了零点也不会对不上） */
  bornToday(day = dayKey()) { this.born(daySeed(day), day); },
  /** 用档案号出生：别人那一局的同一个婴儿。抄错了返回 false。抄来的正好是今天的婴儿，也算今日人生 */
  bornFile(no: string) {
    const seed = seedOfFileNo(no);
    if (seed == null) return false;
    const day = dayKey();
    this.born(seed, seed === daySeed(day) ? day : undefined);
    return true;
  },
  /** 同一个婴儿再过一遍：结局页「用这个档案号再来一次」。今日人生的那一局，再来一次也还记成那一天的今日人生 */
  again() {
    const seed = run?.seed ?? S.seed;
    this.born(seed, run?.day ?? (seed === daySeed(dayKey()) ? dayKey() : undefined));
  },
  /** 用这个种子出生。day：今日人生是哪一天的（记在局日志上，往世里标出来） */
  born(seed: number, day?: string) {
    const old = loadSave(); // 没跑完的上一局要被覆盖了：先留一份
    if (old && old.life.phase === 'life') keepRun({ run: { ...old.run, events: [...old.run.events, { at: new Date().toISOString(), type: 'abandoned' }] }, life: old.life });
    // 同一个种子可以开很多局：局 ID 不和浏览器里留着的那几局重复，局日志才分得开
    const ids = new Set(loadRuns().map(r => r.run.id));
    if (run) ids.add(run.id);
    run = newRun(seed, VERSION, id => ids.has(id));
    if (day) run.day = day;
    engine('newLife', () => newLife(seed));
    this.yearSec = yearSecOf(S); this.pref = { len: lifeMinOf(S) };
    this.speed = 1; S.auto = false;
    event('start', { yearSec: this.yearSec, ua: navigator.userAgent });
    this.show('birth');
  },
  startLife() {
    this.ended = false; this.paused = false; this.ff = false;
    this.show('life');
    this.save();
  },
  resume() {
    const sv = loadSave(); if (!sv) return;
    setS(sv.life);
    run = sv.run;
    lastRs = S.rs;
    this.speed = SPEEDS.includes(sv.ui.speed) ? sv.ui.speed : 1; this.yearSec = yearSecOf(S);
    event('resume', { version: VERSION });
    this.startLife();
  },
  quit() { event('quit'); this.save(); this.paused = true; this.show('home'); },
  togglePause() {
    // 收起来的抉择还没定：按 ▶ 就把它重新打开（没定之前一生走不下去）
    if (S?.pending && this.hidden === this.pendingKey()) { this.showDec(); return; }
    this.paused = !this.paused; event(this.paused ? 'pause' : 'play'); emit();
  },
  setSpeed(v: number) { this.speed = v; event('speed', { v }); emit(); },
  fastForward() { this.ff = 'big'; this.paused = false; event('ff', { to: 'big' }); emit(); },
  setAuto(on: boolean) { input({ ...here(), type: 'auto', on }); emit(); },
  // 抉择单「先看看再定」：只是把弹窗收起来（抉择没定，模拟本来就停着），记下收起的是哪一张；新的抉择照常弹出
  hidden: null as string | null,
  pendingKey() { const P = S?.pending; return P ? P.id + '@' + S.age + '@' + S.t : ''; },
  hideDec() { this.hidden = this.pendingKey(); emit(); },
  showDec() { this.hidden = null; emit(); },
  setSlot(i: number, k: string | null) { input({ ...here(), type: 'slot', i, k }); emit(); },
  act(k: string) { input({ ...here(), type: 'act', k }); this.save(); emit(); },
  card(id: string, k: string) { input({ ...here(), type: 'card', id, k }); this.save(); emit(); },
  plan(k: string, v: string) { input({ ...here(), type: 'plan', k, v }); this.save(); emit(); },

  /** 自动抉择要选哪个。抽签会消耗随机数，所以每个弹窗只抽一次，并记成一条输入（和存档一起保存，刷新后不会重抽） */
  autoChoice(P: Pending): string {
    if (P.type !== 'dec') return '';
    const lastIn = run.inputs[run.inputs.length - 1];
    if (lastIn && lastIn.type === 'draw' && lastIn.id === P.id && lastIn.a === S.age && lastIn.t === S.t) return lastIn.k;
    const k = engine('autoPick', () => autoPick(P.d));
    input({ ...here(), type: 'draw', id: P.id, k });
    this.save(); // 抽签改变了随机数状态：马上和输入记录一起存下来
    return k;
  },
  /** 抉择结算（弹窗里盖完章以后调用） */
  decide(k: string) {
    const P = S.pending; if (!P || P.type !== 'dec') return;
    const n0 = S.log.length;
    input({ ...here(), type: 'decide', id: P.id, k });
    // 这一下写进时间线的（选了什么那一行不算），按先后
    const es = S.log.slice(0, S.log.length - n0).reverse().filter(e => e.k !== 'choice');
    this.result = !S.auto && S.phase === 'life' && es.length && unsure(P.d, k) ? { id: P.id, title: P.d.title, es, scene: P } : null;
    this.afterModal();
  },
  closeResult() { this.result = null; emit(); },
  afterModal() {
    this.save(); emit();
    if (S.phase === 'end') this.finish();
  },

  save() {
    if (!S || S.headless || !run) return;
    if (S.phase === 'life') writeSave(S, { speed: this.speed }, run);
    sink.snapshot(run, S);
  },
  show(s: Screen) { this.screen = s; window.scrollTo(0, 0); emit(); },
  finish() {
    if (this.ended) return;
    this.ended = true;
    const d = S.death;
    event('end', { age: d.age, cause: d.cause });
    clearSave();
    keepRun({ run, life: S });
    sink.snapshot(run, S);
    savePast([{ name: S.name, place: placeName(S.home), y0: S.birthYear, y1: d.year, age: d.age, cause: CAUSE[d.cause], tags: lifeTags(S).map(t => t.k), line: lifeLine(S), seed: S.seed, day: run.day }, ...loadPast()]);
    setTimeout(() => this.show('end'), END_DELAY);
  },
  /** 结局页：最后想说的话 */
  saveLastWords(text: string) {
    if (!text) return;
    const past = loadPast();
    if (past[0]) { past[0].words = text; savePast(past); }
  },
  /** 下载这一局的日志（局 ID、种子、输入、事件、完整状态），反馈问题时附上 */
  exportRun() {
    if (!run || !S) return;
    const blob = new Blob([JSON.stringify({ run, life: S }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cn14-${run.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

// ===== 每一帧都要更新的东西（进度条）=====
// 界面每 RENDER_MS 才重绘一次，进度条要是跟着重绘就会一格一格地跳；所以它们直接挂在主循环上，每帧改一次样式
const frameFns = new Set<() => void>();
export function onFrame(f: () => void) { frameFns.add(f); return () => { frameFns.delete(f); }; }

// ===== 主循环 =====
let last = 0;
function loop(ts: number) {
  const dt = Math.min(0.25, last ? (ts - last) / 1000 : 0);
  last = ts;
  if (game.screen === 'life' && S && S.phase === 'life' && !game.paused && !S.pending && !game.result && ts >= holdUntil) {
    paceNow += (paceK(S) - paceNow) * Math.min(1, dt / PACE_EASE);
    const sp = game.speed * (game.ff ? 40 : 1) * paceNow;
    const age0 = S.age, n0 = S.log.length, statement0 = S.statement;
    engine('tick', () => tick(dt * sp / game.yearSec));
    const majorNow = S.log.slice(0, S.log.length - n0).some(e => e.x);
    if (majorNow && game.ff === 'big') { game.ff = false; emit(); }
    if (majorNow && !game.ff && game.speed <= 4) holdUntil = ts + MAJOR_HOLD;
    if (S.age !== age0 || S.statement !== statement0) game.save();
    if (S.pending) { game.ff = false; emit(); }
    else if (S.phase !== 'life') { emit(); game.finish(); } // tick 里离世了
    else if (ts - lastEmit > RENDER_MS) emit();
  }
  for (const f of frameFns) f();
  requestAnimationFrame(loop);
}
let started = false;
export function startLoop() {
  if (started) return;
  started = true;
  requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.save(); });
  // 报错记进当前这一局的日志，并立刻存一次
  const onError = (message: string, stack?: string) => { event('error', { message, stack, screen: game.screen }); game.save(); };
  window.addEventListener('error', e => onError(e.message, e.error && e.error.stack));
  window.addEventListener('unhandledrejection', e => onError(String(e.reason && e.reason.message || e.reason), e.reason && e.reason.stack));
}

/** 订阅游戏状态；返回的版本号只用来触发重新渲染 */
export const useGame = () => useSyncExternalStore(subscribe, () => version);
export const hasSave = () => { const sv = loadSave(); return sv && sv.life.phase === 'life' ? sv.life : null; };
