// 另一个你：引擎是确定的（同样的种子 + 同样的输入 = 同一个人生），所以可以真的回到一个岔路口，换另一条路重走一遍。
// 用这一局的种子和输入从头重放到那一次抉择，换成另一个选项；之后的抉择全部自动、之后的玩家输入都不要，不开界面跑完这一生，
// 再从那一生里挑几项和这一生对照着说（学历、城市和工作、婚姻、孩子、钱、寿命），只说不一样的。
// 跑的时候把引擎的全局 S 换成那一生，跑完换回来（和 lifecycle.ts 的 runCompanion 一样）：当前这一生一位都不动。
// 一生大约 0.05–0.1 秒，结局页打开以后在空闲的时候一个一个算（ui/End.tsx）
import { CAUSE, JOBS, S, autoPick, birth, decHook, resolveDec, setS, tickTo, wan, type Fork, type Life } from '../engine';
import { applyInput, reach } from './replay';
import type { Input, RunLog } from './runlog';

/** 另一个你的一生，说成一行。k、label：换成的那个选项；diff：和这一生有几处不一样（挑最不一样的那条路先给人看） */
export interface AltLife { k: string; label: string; line: string; diff: number }

/** 回到岔路口 f，改选 k，走完另一个你的一生。对不上的（这一局是旧版本玩的、记录不全）返回 null */
export function altRun(run: RunLog, f: Fork, k: string): Life | null {
  if (f.t == null) return null;
  const me = S;
  const here = () => S.age === f.a && S.t === f.t;
  const atFork = () => { const P = S.pending; return !!P && P.type === 'dec' && P.id === f.id && here(); };
  const isFork = (inp: Input) => inp.type === 'decide' && inp.id === f.id && inp.a === f.a && inp.t === f.t;
  // 顺其自然定下的岔路口（f.q）没有弹窗，也就没有那一条输入：让它这一次停下来
  decHook.stop = id => id === f.id && here();
  try {
    birth(run.seed); S.auto = false;
    let found = false;
    for (const inp of run.inputs) {
      if (inp.a > f.a || inp.a === f.a && inp.t > f.t) break;
      reach(inp.a, inp.t);
      if (S.phase !== 'life') return null;
      // 到了那个抉择：弹窗开着时做的别的事（改格子、抽签）照做，等到选的那一下换掉
      if (atFork() && (isFork(inp) || inp.a !== f.a || inp.t !== f.t)) { found = true; break; }
      applyInput(inp, true);
    }
    if (!found) { reach(f.a, f.t); if (!atFork()) return null; }
    applyInput({ a: S.age, t: S.t, type: 'decide', id: f.id, k });
    // 从这里开始是自动的人生：抉择、格子、一年里的行动都按这个人的性格和处境来
    S.auto = true;
    for (let g = 0; S.phase === 'life'; g++) {
      if (g > 2e5) return null;
      const P = S.pending;
      if (P && P.type === 'dec') resolveDec(P.id, P.d, autoPick(P.d));
      else if (P) S.pending = null;
      else tickTo(1);
    }
    return S;
  } catch {
    return null;
  } finally {
    decHook.stop = undefined;
    setS(me);
  }
}

// ===== 和这一生对照 =====
const firstWed = (L: Life) => (L.loves || []).filter(l => l.kind === 'love' && l.wed != null).sort((x, y) => x.wed - y.wed)[0];
/** 做得最久的那份工作和它在哪座城市（和 career.ts 的 mainJob 挑同一段） */
function mainWork(L: Life) {
  let job = '', city = '', span = -1;
  L.jobs.forEach((j, i) => { const end = L.jobs[i + 1] ? L.jobs[i + 1].age : (L.death?.age ?? L.age); if (end - j.age > span && JOBS[j.job].m > 0) { span = end - j.age; job = j.job; city = j.city; } });
  return { job, city };
}
// 说成「在哪里干什么」：「在南宁做进城务工」不通，这几样换成动词
const DO: Record<string, string> = { farmer: '种地', migrant: '打工', shop: '开小店', boss: '当老板', rider: '送外卖', driver: '跑网约车', civil: '当公务员', teacher: '当老师', doctor: '当医生', nurse: '当护士' };
const doing = (w: { job: string; city: string }) => `在${w.city}${DO[w.job] || '做' + JOBS[w.job].n}`;
function school(L: Life) {
  const u = L.flags.uni, worked = L.jobs.length > 0;
  if (u && L.edu >= 5) return L.edu >= 7 ? `考上了${u.name}，又读了研究生` : `考上了${u.name}`;
  if (L.edu === 2) return worked ? '初中毕业就去工作了' : '初中毕业就不读了';
  if (L.edu === 3) return worked ? '高中毕业就去工作了' : '读完了高中';
  return ['没上过学', '小学毕业就不读了', '', '', '读了职高', '读了大专', '读了本科', '读了研究生'][L.edu] || '';
}
// 衰老、说不清的病不写原因；自杀也不写（只说几岁走的）
const NO_CAUSE = new Set(['old', 'other', 'suicide']);
const deathWord = (L: Life) => `${L.death.age}岁${NO_CAUSE.has(L.death.cause) ? '' : '因为' + CAUSE[L.death.cause]}离世`;
/** 另一个你的一行：只写和这一生不一样的几项，最后是几岁、因为什么走的 */
export function altLine(alt: Life, me: Life): { line: string; diff: number } {
  const out: string[] = [];
  if (alt.death.age >= 16 && (alt.edu !== me.edu || alt.flags.uni?.name !== me.flags.uni?.name)) out.push(school(alt));
  const w1 = mainWork(alt), w2 = mainWork(me);
  if (w1.job && (w1.job !== w2.job || w1.city !== w2.city)) out.push(doing(w1));
  const w = firstWed(alt), w0 = firstWed(me);
  if (alt.death.age >= 30) {
    if (!w && w0) out.push('一辈子没有结婚');
    else if (w && w0 && w.name === w0.name) { if (Math.abs(w.wed - w0.wed) >= 2) out.push(`${w.wed}岁还是和${w.name}结了婚`); }
    else if (w) out.push(`${w.wed}岁和${w.name}结婚`);
    const div = alt.flags.divorced != null, div0 = me.flags.divorced != null;
    if (div && !div0) out.push('后来离了婚');
    else if (!div && div0 && w) out.push('没有离婚');
  }
  const n = alt.fam.kids.length, n0 = me.fam.kids.length;
  if (n !== n0 && alt.death.age >= 30) out.push(n ? `有${n}个孩子` : '没有孩子');
  const m = alt.stats.maxMoney, m0 = me.stats.maxMoney;
  if (m >= 1e5 && (m > m0 * 2.5 || m < m0 * 0.4)) out.push(`存款最多时有${wan(m)}`);
  const diff = out.length;
  const tail = deathWord(alt);
  return { line: diff ? [...out.slice(0, 5), tail].join('，') + '。' : `日子和这一生差不多，${tail}。`, diff };
}

/** 岔路口 f 上没走的第 i 条路，走一遍、说成一行 */
export function altOne(run: RunLog, f: Fork, i: number, me: Life): AltLife | null {
  const k = f.ks?.[i], L = k != null ? altRun(run, f, k) : null;
  if (!L) return null;
  return { k, label: f.alt[i], ...altLine(L, me) };
}
/** 最多走几条没走的路 */
export const ALT_MAX = 3;
/** 一个岔路口上没走的路：每一条都走一遍（最多 ALT_MAX 条），最不一样的排在前面 */
export const byDiff = (xs: AltLife[]) => xs.slice().sort((x, y) => y.diff - x.diff);
export function altLives(run: RunLog, f: Fork, me: Life, max = ALT_MAX): AltLife[] {
  const out: AltLife[] = [];
  for (let i = 0; i < Math.min(max, f.ks?.length || 0); i++) { const x = altOne(run, f, i, me); if (x) out.push(x); }
  return byDiff(out);
}
