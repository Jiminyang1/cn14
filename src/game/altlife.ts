// 另一个你：引擎是确定的（同样的种子 + 同样的输入 = 同一个人生），所以可以真的回到一个岔路口，换另一条路重走一遍。
// 用这一局的种子和输入从头重放到那一次抉择，换成另一个选项；之后的抉择全部自动、之后的玩家输入都不要，不开界面跑完这一生。
// 说的时候先说那一步：那次抉择在这条路上的结果，和之后三年里顺着它发生的一件大事（altStep）；再和这一生对照
// （学历、城市和工作、婚姻、孩子），只说不一样的；结婚的那个人在这一生里是谁（早遇见了、晚遇见了、分过手）接在最后。
// 寿命不写：换了选项以后随机数就分岔了，活到几岁多半是运气（只写和那条路有关的，送外卖的路上出了车祸）。
// 跑的时候把引擎的全局 S 换成那一生，跑完换回来（和 lifecycle.ts 的 runCompanion 一样）：当前这一生一位都不动。
// 一生大约 0.05–0.1 秒，结局页打开以后在空闲的时候一个一个算（ui/End.tsx）
import { EDU_LV, FORK_W, JOBS, S, autoPick, mainWork, birth, decHook, resolveDec, setS, tickTo, type Fork, type Life, type LogEntry } from '../engine';
import { applyInput, reach } from './replay';
import type { Input, RunLog } from './runlog';

/** 另一个你的一生。k、label：换成的那个选项；step：那一步后来怎么样了（一句，可能是空的）；line：step 接上一生的对照；
 *  diff：和这一生有几处不一样（挑最不一样的那条路先给人看） */
export interface AltLife { k: string; label: string; step: string; line: string; diff: number; thin?: boolean; labels?: string[]; core?: string }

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
  const { res, next } = stepParts(alt, f), xs = [res, next].filter(Boolean);
  return xs.length ? xs.join('；') + '。' : '';
}
/** 那一步的两截：res 是那次抉择本身的结果（「托朋友、托家里帮忙留意」），next 是之后三年里顺着它发生的大事 */
function stepParts(alt: Life, f: Fork): { res: string; next: string } {
  const log = alt.log.slice().reverse(); // 时间线是新的在前
  const i = log.findIndex(e => e.k === 'choice' && e.a === f.a && e.t.startsWith(f.title + ' —— '));
  if (i < 0) return { res: '', next: '' };
  const c = log[i];
  // 结果有分量的才记成岔路口（forks），「再处处看」这种没有下文的不说；结果前面可能先写了一条顺带的事（公积金封存），下一次抉择之前找
  const g = (alt.forks || []).find(x => x.id === f.id && x.a === f.a && x.t === f.t);
  let j = -1;
  for (let n = i + 1; g?.res && n < log.length && log[n].k !== 'choice'; n++) if (log[n].id === 'dec_' + f.id) { j = n; break; }
  const res = j >= 0 ? log[j] : null;
  const after = log.slice(j >= 0 ? j + 1 : i + 1), nx = nextStep(after, f, c.y);
  let next = '';
  if (nx) {
    // 只有「没考上」三个字的，带上当时选的是什么：「三年后考公务员或事业编，没考上」
    let t = briefOf(nx, alt);
    const pick = t.length <= 4 ? after.slice(0, after.indexOf(nx)).reverse().find(e => e.k === 'choice')?.t.split(' —— ')[1] : null;
    if (pick) t = pick + '，' + t;
    if (t) next = WHEN[Math.max(0, nx.y - c.y)] + t;
  }
  return { res: res ? briefOf(res, alt) : '', next };
}

// ===== 和这一生对照 =====
const firstWed = (L: Life) => (L.loves || []).filter(l => l.kind === 'love' && l.wed != null).sort((x, y) => x.wed - y.wed)[0];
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
// 寿命：换了一条路以后随机数就分了岔，活到几岁多半是运气，写出来像在抽寿命签（「留在这里」，四十九岁癌症走了）。
// 只写和那条路直接有关的：送外卖、跑车的路上出了车祸，在工地上出了事
const ON_ROAD = new Set(['rider', 'driver']);
function pathDeath(alt: Life, job: string) {
  const a = alt.death.age, c = alt.death.cause;
  if (c === 'traffic' && ON_ROAD.has(job)) return `${a}岁那年，在${job === 'rider' ? '送外卖' : '跑车'}的路上出了车祸`;
  if (c === 'accident' && job === 'build') return `${a}岁那年，在工地上出了事`;
  return '';
}
const ta = (sex: string) => sex === 'M' ? '他' : '她';
/** 另一条路上结婚的那个人，在这一生里是谁（一句，接在那一行后面）：后来才结婚的、谈过又分了的、一直在一起没领证的、相亲没选的。
 *  这是「另一个你」固定的钩子：在另一条路上，你二十五岁就和王景琛结了婚——这一生，你们七十八岁才走到一起 */
function knownAs(me: Life, name: string, wed: number): string {
  const ls = (me.loves || []).filter(l => l.name === name);
  const w = ls.find(l => l.kind === 'love' && l.wed != null), lv = ls.filter(l => l.kind === 'love'), ms = ls.find(l => l.kind === 'missed');
  if (w) return w.wed > wed ? `这一生，你们${w.wed}岁才走到一起。` : `这一生，你们${w.wed}岁就结了婚。`;
  if (lv.length) return lv.some(l => l.end == null) ? '这一生，你们在一起，一直没有领证。' : `这一生，你们${Math.max(...lv.map(l => l.end))}岁就分开了。`;
  if (ms) return ms.with ? `这一生，相亲时你没选${ta(ms.sex)}。` : `这一生，你们很聊得来，你没有追${ta(ms.sex)}。`;
  return '';
}
// 那一步里已经说到了最后的学历：报了职高、考上了高职、考上了研究生、没有再读书
const SAID_EDU: Record<number, RegExp> = { 0: /不读|没有再读书|去工作/, 1: /不读|没有再读书|去工作/, 2: /不读|没有再读书|去工作/, 3: /不读|没有再读书|去工作/, 4: /职业高中|职高/, 5: /高职|大专/, 7: /研究生/ };
/** 到 a 岁为止拿到的毕业证里最高的学历（职高毕业、大学毕业的那个岔路口上，毕业证已经发了） */
const eduAt = (L: Life, a: number) => Math.max(-1, ...(L.docs || []).filter(d => d.k === 'grad' && d.a <= a).map(d => EDU_LV.indexOf(d.rows.find(r => r[0] === '学历')?.[1] ?? '')));
// 岔路口本身就是在问婚姻、孩子的：另一条路上这件事怎么样了一定要说，哪怕和这一生一样（「还是和谁结了婚」「还是有了两个孩子」）
const WED_FORKS = new Set(['marry', 'single']);
const DIV_FORKS = new Set(['split', 'nest']);
/** 另一个你的一行：先说那一步（step），再说一生里和这一生不一样的几项。那一步里说过的（同一座城市的工作、同一个人）不再重复。
 *  有孩子的先交代婚姻；什么都一样的，说清楚一样在哪里（还在哪座城市做什么、和谁过了一辈子） */
export function altLine(alt: Life, me: Life, step = '', f?: Fork): { line: string; diff: number; thin: boolean } {
  const out: string[] = [];
  if (alt.death.age >= 16 && (alt.edu !== me.edu || alt.flags.uni?.name !== me.flags.uni?.name)) {
    const s = school(alt, me), u = alt.flags.uni?.name;
    const said = (u && step.includes(u)) || (SAID_EDU[alt.edu]?.test(step) ?? false);
    // 职高、大学毕业那个岔路口上换了一条路：学历还是岔路口那时候的，「读了职高」是旧事，那一步已经说了没再读
    const old = !!f && alt.edu < me.edu && alt.edu >= 4 && eduAt(alt, f.a) >= alt.edu;
    if (old) { if (!step) out.push('没有再读书'); }
    else if (s && !said) out.push(s);
  }
  const w1 = mainWork(alt), w2 = mainWork(me);
  const workSaid = !!w1.job && step.includes(w1.city) && (step.includes(JOBS[w1.job].n) || !!DO[w1.job] && step.includes(DO[w1.job]));
  if (w1.job && (w1.job !== w2.job && !(MANUAL.has(w1.job) && MANUAL.has(w2.job)) || w1.city !== w2.city) && !workSaid) out.push(doing(w1));
  const w = firstWed(alt), w0 = firstWed(me);
  const n = alt.fam.kids.length, n0 = me.fam.kids.length;
  const wedFork = !!f && WED_FORKS.has(f.id), divFork = !!f && DIV_FORKS.has(f.id);
  // 那一步是「不打算结婚了」「以后就一个人过」：后来结了婚的是改了主意，没结的是真的一个人过了下来
  const solo = /不打算结婚|一个人过/.test(step);
  const wedSaid = !!w && step.includes(w.name);
  // 和这一生一样的那几句（「还是和谁结了婚」「也一直没有结婚」）不算不一样
  let same = 0, tail = '';
  // 这一生的那个人，在这条路上没遇见：成年以后、离这一生认识 Ta 不远（三年以内）的岔路口才说，中考那年换条路，本来就不会是同一个人
  const w0at = w0 ? Math.min(...(me.loves || []).filter(l => l.name === w0.name).map(l => l.at)) : 99;
  const missW0 = !!w0 && !!f && f.a >= 18 && f.a >= w0at - 3 && !alt.loves?.some(l => l.name === w0.name);
  if (w && wedSaid && (!w0 || w.name !== w0.name)) tail = knownAs(me, w.name, w.wed);
  // 求婚的那个岔路口：另一条路上没和那个人结婚的，先说和 Ta 后来怎么样了（等买了房再说，五年后分了手）。
  // 选的就是「分手」、当年就分了的不用说（选项上写着）
  if (f?.id === 'marry') {
    const cur = (L: Life) => (L.loves || []).filter(l => l.kind === 'love' && l.at <= f.a && (l.end == null || l.end >= f.a)).sort((x, y) => y.at - x.at)[0];
    const pt = cur(me), gone = pt && w?.name !== pt.name ? cur(alt) : null;
    if (gone && gone.name === pt.name && gone.end != null && gone.end > f.a && !step.includes(pt.name)) out.push(`${gone.end}岁和${pt.name}分了手`);
  }
  if (w && !wedSaid) {
    if (w0 && w.name === w0.name) {
      // 还是那个人：早了、晚了几年说出来；差不多的年纪，只在岔路口问的就是结婚、或者后面要说孩子的时候说
      const d = w.wed - w0.wed;
      if (d <= -2) out.push(`${w.wed}岁就和${w.name}结了婚，比这一生早了${-d}年`);
      else if (d >= 2) out.push(`${w.wed}岁才和${w.name}结婚，比这一生晚了${d}年`);
      else if (wedFork || solo || n !== n0 && n > 0) { out.push(`${w.wed}岁还是和${w.name}结了婚`); same++; }
    } else {
      // 换了一个人：这一生里认识的（后来才结婚的、分了手的、没选的），说清楚是谁；这一生的那个人在这条路上没遇见的，也说出来
      tail = knownAs(me, w.name, w.wed);
      const early = /才走到一起/.test(tail);
      if (me.ppl?.crush?.name === w.name && !tail) out.push(`${w.wed}岁和少年时喜欢的${w.name}结了婚`);
      else if (solo) out.push(`${w.wed}岁遇到了${w.name}，还是结了婚`);
      else if (missW0 && !tail) out.push(`没有遇见${w0.name}，${w.wed}岁和${w.name}结婚`);
      else out.push(`${w.wed}岁${early ? '就' : ''}和${w.name}结了婚`);
    }
  } else if (!w && alt.death.age >= 30) {
    if (w0) out.push(solo ? '一直一个人' : missW0 ? `没有遇见${w0.name}，一辈子没有结婚` : '一辈子没有结婚');
    else if (wedFork) { out.push('也一直没有结婚'); same++; }
  }
  const wedTold = wedSaid || out.some(x => !!w && x.includes(w.name));
  const div = alt.flags.divorced != null, div0 = me.flags.divorced != null;
  if (w && divFork) {
    // 岔路口问的就是离不离：那一步已经说了没离，接着说这段婚姻最后怎么样了
    const cur = (alt.loves || []).filter(l => l.kind === 'love' && l.wed != null && l.wed <= f.a).sort((x, y) => y.wed - x.wed)[0];
    if (cur && cur.div == null) out.push(cur.died != null ? `${cur.died}岁那年，${cur.name}先走了` : `和${cur.name}一起走到了最后`);
    else if (cur && cur.div > f.a) out.push(`${cur.div}岁还是离了婚`);
  } else if (w && div && !div0) out.push(w.div == null ? '后来离了婚' : w.div === w.wed ? '同一年就离了婚' : `${w.div}岁离了婚`);
  else if (w && !div && div0) {
    // 「没有离婚」只对这一生离了婚的那个人说：还是和张欣然结了婚，过了这一生离婚的那个岁数也没离。换了一个人的，没有离婚不算一件事
    const ex = (me.loves || []).find(l => l.kind === 'love' && l.div != null);
    if (ex && ex.name === w.name && alt.death.age > ex.div && (w.died == null || w.died > ex.div)) {
      if (wedSaid) out.push('两个人一直没有分开');
      else { if (!wedTold) { out.push(`${w.wed}岁还是和${w.name}结了婚`); same++; } out.push('这一次没有离婚'); }
    }
  }
  // 孩子：没结过婚的不说「没有孩子」（不言自明）；岔路口问的就是要不要孩子的，一样也要说
  if (alt.death.age >= 30 && (w || n)) {
    if (n !== n0) { if (n && w && !wedTold) { out.push(`和${w.name}结了婚`); same++; } out.push(n ? `有${n}个孩子` : '没有孩子'); }
    else if (f?.id === 'baby') { out.push(n ? `还是有了${n}个孩子` : '也没有孩子'); same++; }
  }
  const death = pathDeath(alt, w1.job);
  const diff = out.length - same + (death ? 1 : 0) + (tail ? 1 : 0);
  // 空的：那一步没有下文，一生里除了在哪儿做什么以外没有一处不一样（「在杭州做销售。」），结局页不列
  const thin = !step && diff - (out.some(x => x === doing(w1)) ? 1 : 0) <= 0;
  const xs = [...out.slice(0, 4), death].filter(Boolean);
  // 那一步之后头一项不是从几岁说起的，加个「后来」接上
  if (step && xs.length && !/^\d/.test(xs[0]) && !xs[0].startsWith('后来')) xs[0] = '后来' + xs[0];
  if (xs.length) return { line: step + xs.join('，') + '。' + tail, diff, thin };
  // 一样的：一样在哪里（还在哪座城市做什么、和谁过了一辈子）。那一步已经说了不一样的地方、剩下的只有孩子的，就只说那一步
  const together = w && w.div == null && (w.died == null || w.died >= 60);
  const alike = [w1.job && !workSaid ? doing(w1) : '', w && !wedSaid ? (together ? `和${w.name}过了一辈子` : `和${w.name}结了婚`) : ''].filter(Boolean);
  if (step && !alike.length) return { line: step + tail, diff, thin };
  const head = step ? '后来的日子和这一生差不多' : '日子和这一生差不多';
  return { line: step + head + (alike.length ? '：' + alike.join('，') : '') + '。' + tail, diff, thin };
}

/** 岔路口 f 上没走的第 i 条路，走一遍、说成一行 */
export function altOne(run: RunLog, f: Fork, i: number, me: Life): AltLife | null {
  const k = f.ks?.[i], L = k != null ? altRun(run, f, k) : null;
  if (!L) return null;
  const { res } = stepParts(L, f), step = altStep(L, f), x = altLine(L, me, step, f);
  return { k, label: f.alt[i], labels: [f.alt[i]], step, ...x, core: res ? x.line.slice(res.length + 1) : x.line };
}
/** 最多走几条没走的路 */
export const ALT_MAX = 3;
/** 一个岔路口上没走的路，最不一样的排在前面。
 *  · 空的不要：那一步没有下文、一生里也没有一处和这一生不一样的（「日子和这一生差不多」「在杭州做销售」这种）；
 *  · 走出来一样的合成一条（「托朋友帮忙留意」和「遇到了再说」都是三年后和林安琪结了婚）：两个选项写在一起，只说后来那一截 */
export function byDiff(xs: AltLife[]): AltLife[] {
  const keep = xs.filter(x => !x.thin);
  const out: AltLife[] = [];
  for (const x of keep) {
    const y = out.find(o => (o.core ?? o.line) === (x.core ?? x.line));
    if (!y) { out.push({ ...x, labels: x.labels || [x.label] }); continue; }
    y.labels = [...(y.labels || [y.label]), ...(x.labels || [x.label])];
    y.label = y.labels.join(' / ');
    if (y.line !== x.line) { y.line = (y.core ?? y.line).replace(/^后来的日子/, '日子').replace(/^后来/, ''); y.step = ''; }
  }
  return out.sort((x, y) => y.diff - x.diff);
}
export function altLives(run: RunLog, f: Fork, me: Life, max = ALT_MAX): AltLife[] {
  const out: AltLife[] = [];
  for (let i = 0; i < Math.min(max, f.ks?.length || 0); i++) { const x = altOne(run, f, i, me); if (x) out.push(x); }
  return byDiff(out);
}
