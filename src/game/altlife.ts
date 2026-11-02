// 另一个你：引擎是确定的（同样的种子 + 同样的输入 = 同一个人生），所以可以真的回到一个岔路口，换另一条路重走一遍。
// 用这一局的种子和输入从头重放到那一次抉择，换成另一个选项；之后的抉择全部自动、之后的玩家输入都不要，不开界面跑完这一生。
// 说的时候先说那一步：那次抉择在这条路上的结果，和之后三年里顺着它发生的一件大事（altStep）；再和这一生对照
// （学历、城市和工作、婚姻、孩子），只说不一样的。寿命只在差得多的时候提：换了选项以后随机数就分岔了，活到几岁多半是运气。
// 跑的时候把引擎的全局 S 换成那一生，跑完换回来（和 lifecycle.ts 的 runCompanion 一样）：当前这一生一位都不动。
// 一生大约 0.05–0.1 秒，结局页打开以后在空闲的时候一个一个算（ui/End.tsx）
import { CAUSE, FORK_W, JOBS, S, autoPick, birth, decHook, resolveDec, setS, tickTo, type Fork, type Life, type LogEntry } from '../engine';
import { applyInput, reach } from './replay';
import type { Input, RunLog } from './runlog';

/** 另一个你的一生。k、label：换成的那个选项；step：那一步后来怎么样了（一句，可能是空的）；line：step 接上一生的对照；
 *  diff：和这一生有几处不一样（挑最不一样的那条路先给人看） */
export interface AltLife { k: string; label: string; step: string; line: string; diff: number }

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

// ===== 那一步 =====
// 时间线上的原话压短：第一句、开头的「你」去掉、「九月开学」这种不要；「去了佛山，做了进城务工」说成「去了佛山打工」
const DO: Record<string, string> = { farmer: '种地', migrant: '打工', shop: '开小店', boss: '当老板', rider: '送外卖', driver: '跑网约车', civil: '当公务员', teacher: '当老师', doctor: '当医生', nurse: '当护士' };
const JOB_BY_N = new Map(Object.entries(JOBS).map(([k, j]) => [j.n, k]));
const jobDo = (n: string) => { const k = JOB_BY_N.get(n); return k ? DO[k] || '做' + n : '做' + n; };
const NOISE = new Set(['九月开学']);
/** 时间线上的一条，压成半句（不带句号） */
export function brief(t: string) {
  // 「考上了！在长沙当了公务员。」：感叹的那一下太短，和后一句连起来
  const ss = t.split('。')[0].split('！');
  let s = (ss[0].length <= 4 && ss[1] ? ss[0] + '，' + ss[1] : ss[0]).replace(/^你们?/, '');
  s = s.replace(/(去了|回到|到了)([^，。]{1,10})，(?:做了|成了一名|成了|当了)([^，。！]+)/g, (_, v, city, job) => `${v}${city}${jobDo(job)}`);
  const parts = s.split('，').filter(x => x && !NOISE.has(x));
  // 太长的只留前两截
  return (parts.join('，').length > 26 ? parts.slice(0, 2) : parts).join('，');
}
// 结婚的那一条写法太多（「从相亲那天算起2年，你和…」「相亲认识的…，成了你的妻子」），从这一生的记录里说
function briefOf(e: LogEntry, alt: Life) {
  const l = e.id === 'dec_marry' ? (alt.loves || []).find(x => x.kind === 'love' && x.wed === e.a) : null;
  return l ? `和${l.name}结了婚` : brief(e.t);
}
// 过了多久：按公历年算
const WHEN = ['同一年', '第二年', '两年后', '三年后'];
/** 之后三年里顺着这一步发生的大事：先找同一个抉择又来了一次（复读以后的第二次高考），再找分量够的岔路口（FORK_W 3 以上：升学、去大城市、结婚……）。
 *  亲人去世、车祸、裁员这种和那一步无关、只是随机数分了岔的不算 */
function nextStep(log: LogEntry[], f: Fork, y0: number) {
  const near = log.filter(e => e.x && e.id?.startsWith('dec_') && e.y - y0 < WHEN.length);
  return near.find(e => e.id === 'dec_' + f.id) || near.find(e => (FORK_W[e.id.slice(4)] ?? 0) >= 3) || null;
}
/** 那一步后来怎么样了：那次抉择在另一条路上的结果，接上之后三年里的一件大事，一句话 */
export function altStep(alt: Life, f: Fork): string {
  const log = alt.log.slice().reverse(); // 时间线是新的在前
  const i = log.findIndex(e => e.k === 'choice' && e.a === f.a && e.t.startsWith(f.title + ' —— '));
  if (i < 0) return '';
  const c = log[i];
  // 结果有分量的才记成岔路口（forks），「再处处看」这种没有下文的不说；结果前面可能先写了一条顺带的事（公积金封存），下一次抉择之前找
  const g = (alt.forks || []).find(x => x.id === f.id && x.a === f.a && x.t === f.t);
  let j = -1;
  for (let n = i + 1; g?.res && n < log.length && log[n].k !== 'choice'; n++) if (log[n].id === 'dec_' + f.id) { j = n; break; }
  const res = j >= 0 ? log[j] : null;
  const after = log.slice(j >= 0 ? j + 1 : i + 1), nx = nextStep(after, f, c.y);
  const out: string[] = [];
  if (res) out.push(briefOf(res, alt));
  if (nx) {
    // 只有「没考上」三个字的，带上当时选的是什么：「三年后考公务员或事业编，没考上」
    let t = briefOf(nx, alt);
    const pick = t.length <= 6 ? after.slice(0, after.indexOf(nx)).reverse().find(e => e.k === 'choice')?.t.split(' —— ')[1] : null;
    if (pick) t = pick + '，' + t;
    out.push(WHEN[Math.max(0, nx.y - c.y)] + t);
  }
  return out.filter(Boolean).length ? out.filter(Boolean).join('；') + '。' : '';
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
// 进城打工、进厂、上工地，读起来是同一种日子：同一座城市里换着做的不算不一样
const MANUAL = new Set(['migrant', 'factory', 'build']);
const doing = (w: { job: string; city: string }) => `在${w.city}${DO[w.job] || '做' + JOBS[w.job].n}`;
function school(L: Life, me: Life) {
  const u = L.flags.uni, worked = L.jobs.length > 0;
  // 同一所大学，只是多读了研究生：只说多出来的那一截
  if (u && L.edu >= 7 && me.flags.uni?.name === u.name) return '又读了研究生';
  if (u && L.edu >= 5) return L.edu >= 7 ? `考上了${u.name}，又读了研究生` : `考上了${u.name}`;
  if (L.edu === 2) return worked ? '初中毕业就去工作了' : '初中毕业就不读了';
  if (L.edu === 3) return worked ? '高中毕业就去工作了' : '读完了高中';
  return ['没上过学', '小学毕业就不读了', '', '', '读了职高', '读了大专', '读了本科', '读了研究生'][L.edu] || '';
}
// 衰老、说不清的病不写原因；自杀也不写（只说几岁走的）
const NO_CAUSE = new Set(['old', 'other', 'suicide']);
/** 寿命：差得不多的不提（多半是运气）；走得早得多的说几岁就走了，长寿得多的说活到了几岁 */
const EARLY = 8, LONG = 10;
function lifespan(alt: Life, me: Life) {
  const a = alt.death.age, d = a - me.death.age;
  if (a < 18 || d <= -EARLY) return `${a}岁${a < 60 ? '就' : ''}${NO_CAUSE.has(alt.death.cause) ? '' : '因为' + CAUSE[alt.death.cause]}走了`;
  if (d >= LONG) return `活到了${a}岁`;
  return '';
}
// 那一步里已经说到了最后的学历：报了职高、考上了高职、考上了研究生、没有再读书
const SAID_EDU: Record<number, RegExp> = { 0: /不读|没有再读书|去工作/, 1: /不读|没有再读书|去工作/, 2: /不读|没有再读书|去工作/, 3: /不读|没有再读书|去工作/, 4: /职业高中|职高/, 5: /高职|大专/, 7: /研究生/ };
/** 另一个你的一行：先说那一步（step），再说一生里和这一生不一样的几项。那一步里说过的（同一座城市的工作、同一个人）不再重复 */
export function altLine(alt: Life, me: Life, step = ''): { line: string; diff: number } {
  const out: string[] = [];
  if (alt.death.age >= 16 && (alt.edu !== me.edu || alt.flags.uni?.name !== me.flags.uni?.name)) {
    const s = school(alt, me), u = alt.flags.uni?.name;
    const said = (u && step.includes(u)) || (SAID_EDU[alt.edu]?.test(step) ?? false);
    if (s && !said) out.push(s);
  }
  const w1 = mainWork(alt), w2 = mainWork(me);
  if (w1.job && (w1.job !== w2.job && !(MANUAL.has(w1.job) && MANUAL.has(w2.job)) || w1.city !== w2.city) && !(step.includes(w1.city) && (step.includes(JOBS[w1.job].n) || !!DO[w1.job] && step.includes(DO[w1.job])))) out.push(doing(w1));
  const w = firstWed(alt), w0 = firstWed(me);
  if (alt.death.age >= 30) {
    if (!w && w0) { if (!step.includes('不打算结婚')) out.push('一辈子没有结婚'); }
    else if (w && step.includes(w.name)) { /* 那一步里已经说了和谁结的婚 */ }
    else if (w && w0 && w.name === w0.name) { if (Math.abs(w.wed - w0.wed) >= 2) out.push(`${w.wed}岁还是和${w.name}结了婚`); }
    else if (w) out.push(`${w.wed}岁和${w.name}结婚`);
    const div = alt.flags.divorced != null, div0 = me.flags.divorced != null;
    if (div && !div0) out.push(w?.div == null ? '后来离了婚' : w.div === w.wed ? '同一年就离了婚' : `${w.div}岁离了婚`);
    else if (!div && div0 && w) out.push('没有离婚');
  }
  const n = alt.fam.kids.length, n0 = me.fam.kids.length;
  if (n !== n0 && alt.death.age >= 30) out.push(n ? `有${n}个孩子` : '没有孩子');
  const span = lifespan(alt, me);
  const diff = out.length + (span ? 1 : 0);
  const xs = [...out.slice(0, 4), span].filter(Boolean);
  // 那一步之后头一项不是从几岁说起的，加个「后来」接上
  if (step && xs.length && !/^\d/.test(xs[0]) && !xs[0].startsWith('后来')) xs[0] = '后来' + xs[0];
  const rest = xs.length ? xs.join('，') + '。' : step ? '后来的日子和这一生差不多。' : '日子和这一生差不多。';
  return { line: step + rest, diff };
}

/** 岔路口 f 上没走的第 i 条路，走一遍、说成一行 */
export function altOne(run: RunLog, f: Fork, i: number, me: Life): AltLife | null {
  const k = f.ks?.[i], L = k != null ? altRun(run, f, k) : null;
  if (!L) return null;
  const step = altStep(L, f);
  return { k, label: f.alt[i], step, ...altLine(L, me, step) };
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
