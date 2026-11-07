// 另一个你：引擎是确定的（同样的种子 + 同样的输入 = 同一个人生），所以可以真的回到一个岔路口，换另一条路重走一遍。
// 用这一局的种子和输入从头重放到那一次抉择，换成另一个选项；之后的抉择全部自动、之后的玩家输入都不要，不开界面跑完这一生。
// 说的时候先说那一步：那次抉择在这条路上的结果，和之后三年里顺着它发生的一件大事（altStep）；再和这一生对照
// （学历、城市和工作、婚姻、孩子），只说不一样的；结婚的那个人在这一生里是谁（早遇见了、晚遇见了、分过手）接在最后。
// 寿命不写：换了选项以后随机数就分岔了，活到几岁多半是运气（只写和那条路有关的，送外卖的路上出了车祸）。
// 跑的时候把引擎的全局 S 换成那一生，跑完换回来（和 lifecycle.ts 的 runCompanion 一样）：当前这一生一位都不动。
// 一生大约 0.05–0.1 秒。结局页列哪几个岔路口，要先把每个岔路口没走的路都走一遍、看另一个你和这一生差得多不多（forkPlan），
// 结局页打开以后在空闲的时候一条一条算（ui/End.tsx）
import { EDU_LV, FORK_W, JOBS, PBY, S, autoPick, mainWork, birth, decHook, forkW, forksOf, resolveDec, setS, tickTo, wan, type Decision, type Fork, type Life, type LogEntry } from '../engine';
import { applyInput, reach } from './replay';
import type { Input, RunLog } from './runlog';

/** 另一个你的一生。k、label：换成的那个选项；step：那一步后来怎么样了（一句，可能是空的）；line：step 接上一生的对照，最后是那一生最后的样子；
 *  head：line 去掉最后那一句；ends：最后那一句可以说的几样（一页上同一句只用一次，挑定了岔路口再分，settle）；
 *  diff：和这一生有几处不一样；score：差得有多大（和那一步有关的不一样才算足数），挑岔路口、把最不一样的那条路排在前面都按它 */
export interface AltLife { k: string; label: string; step: string; line: string; diff: number; score?: number; real?: number; thin?: boolean; bare?: boolean; labels?: string[]; core?: string; head?: string; ends?: string[]; end?: string }

/** 回到岔路口 f，改选 k，走完另一个你的一生。对不上的（这一局是旧版本玩的、记录不全）返回 null。
 *  seen：停在那个抉择上时看一眼弹出来的单子（不是岔路口的抉择没记下别的选项叫什么，重逢那一问） */
export function altRun(run: RunLog, f: Fork, k: string, seen?: (d: Decision) => void): Life | null {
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
    const P = S.pending;
    if (seen && P?.type === 'dec') seen(P.d);
    if (P?.type === 'dec' && !P.d.choices.some(c => c.k === k || k.startsWith(c.k + '|'))) return null; // 记下的那个选项这一次没有（两步的抉择 k 是「第一步|第二步」）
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

// ===== 那条路上的人 =====
// 另一条路上结婚的那个人，这一生里没出现过：一个陌生的名字读不出意思（「33岁和黄艺萱结了婚」），
// 说成怎么认识的、做什么的、哪里人：「一个相亲认识的护士」「一个在社交软件上认识的四川姑娘」。这一生里见过的（谈过、相亲没选、少年时喜欢的）照旧写名字
const known = (me: Life, n: string) => (me.loves || []).some(l => l.name === n) || [me.ppl?.crush, me.ppl?.pal, me.fam.partner].some(p => p?.name === n);
const NOUN: Record<string, string> = { teacher: '老师', doctor: '医生', nurse: '护士', civil: '公务员', engineer: '工程师', tech: '程序员', skilled: '技术工人', boss: '做生意的', shop: '开店的' };
const HOW_W: Record<string, string> = { blind: '相亲认识的', app: '在社交软件上认识的', friends: '在朋友聚会上认识的', wedding: '在同学婚礼上认识的', hobby: '在兴趣小组里认识的' };
function stranger(alt: Life, l: { name: string; how?: string; sex: string }) {
  if (l.how === 'work') return '一个同事';
  if (l.how === 'school') return '一个同学';
  if (l.how === 'reunion') return '一个老同学';
  // 做什么的、哪里人只有最后那一位记着（S.fam.partner）
  const p = alt.fam.partner?.name === l.name ? alt.fam.partner : null;
  const from = p && p.home !== alt.home.p && PBY[p.home] ? PBY[p.home].n + (l.sex === 'F' ? '姑娘' : '小伙子') : '';
  return `一个${HOW_W[l.how] || '后来认识的'}${(p?.job && NOUN[p.job]) || from || '人'}`;
}
/** 那个人在另一个你的那一行里怎么称呼 */
const whoOf = (alt: Life, me: Life, l: { name: string; how?: string; sex: string }) => known(me, l.name) ? l.name : stranger(alt, l);
/** 时间线上的原话里出现的、这一生没有的人：结婚的那个人说成「一个相亲认识的人」，那条路上才有的孩子说成「儿子」「女儿」；再出现就是「他」「她」 */
function scrub(t: string, alt: Life, me?: Life) {
  if (!me || !t) return t;
  const ps = [...(alt.loves || []).filter(l => !known(me, l.name)).map(l => ({ n: l.name, sex: l.sex, w: stranger(alt, l) })),
    ...alt.fam.kids.filter(k => !me.fam.kids.some(x => x.name === k.name)).map(k => ({ n: k.name, sex: k.sex, w: k.sex === 'M' ? '儿子' : '女儿' }))];
  for (const p of ps) {
    const i = t.indexOf(p.n);
    if (i < 0) continue;
    t = t.slice(0, i) + p.w + t.slice(i + p.n.length).split(p.n).join(p.sex === 'M' ? '他' : '她');
  }
  return t;
}
// 过了多久：按公历年算
const WHEN = ['同一年', '第二年', '两年后', '三年后'];
/** 之后三年里顺着这一步发生的大事：先找同一个抉择又来了一次（复读以后的第二次高考），再找分量够的岔路口（FORK_W 3 以上：升学、去大城市、结婚……）。
 *  亲人去世、车祸、裁员这种和那一步无关、只是随机数分了岔的不算 */
function nextStep(log: LogEntry[], f: Fork, y0: number) {
  const near = log.filter(e => e.x && e.id?.startsWith('dec_') && e.y - y0 < WHEN.length);
  return near.find(e => e.id === 'dec_' + f.id) || near.find(e => (FORK_W[e.id.slice(4)] ?? 0) >= 3) || null;
}
/** 那一步后来怎么样了：那次抉择在另一条路上的结果，接上之后三年里的一件大事，一句话。me：这一生（给了的话，这一生没有的人不写名字） */
export function altStep(alt: Life, f: Fork, me?: Life): string {
  const { res, next } = stepParts(alt, f, me), xs = [res, next].filter(Boolean);
  return xs.length ? xs.join('；') + '。' : '';
}
/** 那一步的两截：res 是那次抉择本身的结果（「托朋友、托家里帮忙留意」），next 是之后三年里顺着它发生的大事 */
function stepParts(alt: Life, f: Fork, me?: Life): { res: string; next: string } {
  const log = alt.log.slice().reverse(); // 时间线是新的在前
  const i = log.findIndex(e => e.k === 'choice' && e.a === f.a && e.t.startsWith(f.title + ' —— '));
  if (i < 0) return { res: '', next: '' };
  const c = log[i];
  // 结果有分量的才记成岔路口（forks），「再处处看」这种没有下文的不说；结果前面可能先写了一条顺带的事（公积金封存），下一次抉择之前找
  const g = (alt.forks || []).find(x => x.id === f.id && x.a === f.a && x.t === f.t);
  let j = -1;
  for (let n = i + 1; g?.res && n < log.length && log[n].k !== 'choice'; n++) if (log[n].id === 'dec_' + f.id) { j = n; break; }
  // 不是岔路口的抉择（重逢那一问）没记成岔路口：结果是紧跟着的那一条
  if (!g && SYN.has(f.id) && log[i + 1]?.id === 'dec_' + f.id && log[i + 1].a === f.a) j = i + 1;
  const res = j >= 0 ? log[j] : null;
  const after = log.slice(j >= 0 ? j + 1 : i + 1), nx = nextStep(after, f, c.y);
  let next = '';
  if (nx) {
    // 只有「没考上」三个字的，带上当时选的是什么：「三年后考公务员或事业编，没考上」
    let t = briefOf(nx, alt);
    const pick = t.length <= 4 ? after.slice(0, after.indexOf(nx)).reverse().find(e => e.k === 'choice')?.t.split(' —— ')[1] : null;
    if (pick) t = pick.startsWith(t) ? pick : pick + '，' + t; // 「不读了，在家待到16岁再出去打工」那一条的结果就是「不读了」，不再说一遍
    // 出国读研回来又到了毕业去向那一问：「两年后留在了福州」读着像没出过国（留下的是本科那座城市），说成回国以后去了哪儿
    if (t && f.id === 'graduate' && nx.id === 'dec_graduate' && alt.flags.abroad) t = '回了国，' + brief(t.replace(/^留在了/, '去了'));
    if (t) next = WHEN[Math.max(0, nx.y - c.y)] + t;
  }
  // 「考上了研究生；三年后考上了，在杭州当了公务员」：考上了说了两遍
  if (next && res && res.t.startsWith('考上了')) next = next.replace(/^(同一年|第二年|两年后|三年后)考上了，/, '$1');
  // 求婚的那个岔路口上求 Ta 再等等、Ta 那一年还是走了：这就是那一步的结果（「那一年李一宁还是走了；三年后和……结了婚」）。
  // 选的就是「分手」的不用说（选项上写着）
  let r = res ? briefOf(res, alt) : '';
  if (!r && f.id === 'marry' && g?.k !== 'no') {
    const l = (alt.loves || []).filter(x => x.kind === 'love' && x.at <= f.a && x.end === f.a && x.wed == null).sort((x, y) => y.at - x.at)[0];
    if (l) r = `那一年${l.name}还是走了`;
  }
  return { res: scrub(r, alt, me), next: scrub(next, alt, me) };
}

// ===== 和这一生对照 =====
const firstWed = (L: Life) => (L.loves || []).filter(l => l.kind === 'love' && l.wed != null).sort((x, y) => x.wed - y.wed)[0];
// 说成「在哪里干什么」：「在南宁做进城务工」不通，这几样换成动词
// 进城打工、进厂、上工地，读起来是同一种日子：同一座城市里换着做的不算不一样
const MANUAL = new Set(['migrant', 'factory', 'build']);
const doWord = (job: string) => DO[job] || '做' + JOBS[job].n;
const doing = (w: { job: string; city: string }) => `在${w.city}${doWord(w.job)}`;
/** 那个岁数上人在哪座城市：那时候（或者以前）最后一份工作在哪儿，还没工作过的是老家 */
const cityAt = (L: Life, a: number) => [...L.jobs].reverse().find(j => j.age <= a)?.city ?? L.home.city;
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
  const c = me.ppl?.crush;
  if (c?.name === name) return `这一生，${ta(c.sex)}只是你少年时喜欢过的人。`;
  return '';
}
// 那一步里已经说到了最后的学历：报了职高、考上了高职、考上了研究生、没有再读书
const WORKED = /不读|没有再读书|去工作|打工|进了一家工厂|进厂/;
const SAID_EDU: Record<number, RegExp> = { 0: WORKED, 1: WORKED, 2: WORKED, 3: WORKED, 4: /职业高中|职高/, 5: /高职|大专/, 7: /研究生/ };
/** 到 a 岁为止拿到的毕业证里最高的学历（职高毕业、大学毕业的那个岔路口上，毕业证已经发了） */
const eduAt = (L: Life, a: number) => Math.max(-1, ...(L.docs || []).filter(d => d.k === 'grad' && d.a <= a).map(d => EDU_LV.indexOf(d.rows.find(r => r[0] === '学历')?.[1] ?? '')));
// 岔路口本身就是在问婚姻、孩子的：另一条路上这件事怎么样了一定要说，哪怕和这一生一样（「还是和谁结了婚」「还是有了两个孩子」）
const WED_FORKS = new Set(['marry', 'single']);
const DIV_FORKS = new Set(['split', 'nest']);

// ===== 差得有多大 =====
// 换了一条路以后随机数就分了岔：三十岁借不借钱给发小，后来换了一行、少生了一个孩子，多半是运气，不是那一步带来的。
// 算差得有多大的时候，和那一步有关的不一样才算足数，别的打四折。e 读书、w 工作和城市、l 婚姻、k 孩子：
// 没写的（中考、高考、毕业去向……）看读书、工作；晚年的（退休以后、养老、老伴走后）只看那一生最后的样子。
// 还没结婚时的岔路口，换了一条路、真的去了别处读书做事的，遇见的就是别人，婚姻、孩子也算足数；
// 读的、做的和这一生一样（初中在镇上读还是县城读，后来照样初中毕业去打工），娶的是谁、生了几个，就只是运气
const REL: Record<string, string> = {
  bigcity: 'w', homeback: 'w', wedMove: 'wlk', ldr: 'wlk', midjob: 'w', jobhop: 'w', layofflist: 'w', venture: 'w', crisis: 'w', house: 'w', demolish: 'w', parentcare: 'wl',
  marry: 'lk', single: 'lk', split: 'lk', nest: 'lk', romance: 'lk', custody: 'k', baby: 'k', kidstay: 'k', kidschool: 'k', kidcollege: 'k', kidhome: 'k',
  widow: 'l', palloan: '', sibloan: '', heritage: '', retireplan: '', oldcare: '', oldhome: '', lasttrip: '', illness: '',
};
function relOf(f: Fork | undefined, me: Life, out: Item[]) {
  if (!f) return 'ewlk';
  const r = REL[f.id] ?? 'ew';
  const moved = out.some(x => (x.d === 'e' || x.d === 'w') && x.w >= 2);
  return moved && f.a < (firstWed(me)?.wed ?? 35) && !r.includes('l') ? r + 'lk' : r;
}
/** 只看那一生最后样子的岔路口（退休以后、养老……）：别的都算完了还凑不够三个才走 */
const LATE = (f: Fork) => REL[f.id] === '';
type Item = { t: string; w: number; d: string; same?: 1; job?: 1; hide?: 1 }; // hide：那一步里已经说了，不再写，差得多少照样算
// 孩子的岔路口（带在身边？上初中）问的是孩子在不在身边：另一条路上那个孩子是跟着你长大的，还是在老家长大的（content/kids.ts 的 awayY）
// 去哪儿读大学问的是孩子以后在哪儿：另一条路上那个孩子留在了哪座城市
const KID_FORK: Record<string, 'stay' | 'sch'> = { kidstay: 'stay', kidschool: 'sch' };
function kidAway(alt: Life, me: Life, step: string, f?: Fork): Item | null {
  if (f?.id === 'kidcollege') {
    // 问的是哪个孩子：那一步的结果里写着名字（「张小满的志愿全填在了东莞」）
    const a = alt.fam.kids.find(k => step.startsWith(k.name)), m = a && me.fam.kids.find(k => k.name === a.name);
    const c = a?.city, c0 = m?.city;
    return c && c0 && c !== c0 && a.alive ? { t: `${a.sex === 'M' ? '他' : '她'}留在了${c}`, w: 3, d: 'k' } : null;
  }
  const K = f && KID_FORK[f.id] ? me.kids2?.[KID_FORK[f.id]] : null;
  if (!K || K.at !== f.a) return null;
  const n0 = K.kid, a = alt.fam.kids.find(k => k.name === n0), m = me.fam.kids.find(k => k.name === n0);
  if (!a || !m) return null;
  const ya = a.awayY || 0, ym = m.awayY || 0, n = step.includes(n0) ? (a.sex === 'M' ? '他' : '她') : n0; // 那一步里已经写了名字的，说「他」「她」
  if (ym >= 2 && ya < 1) return { t: `${n}一直跟在你身边长大`, w: 3, d: 'k' };
  if (ya >= 2 && ym < 1) return { t: `${n}在老家长大，${Math.round(ya)}年不在你身边`, w: 3, d: 'k' };
  if (ya - ym >= 2) return { t: `${n}在老家多待了${Math.round(ya - ym)}年`, w: 2, d: 'k' };
  if (ym - ya >= 2) return { t: `${n}早${Math.round(ym - ya)}年回到了你身边`, w: 2, d: 'k' };
  return null;
}

/** 另一个你的一行：先说那一步（step），再说一生里和这一生不一样的几项。那一步里说过的（同一座城市的工作、同一个人）不再重复；
 *  岔路口以前就定了的事（岔路口以前结的婚）不说，不往回说。有孩子的先交代婚姻；什么都一样的，说清楚一样在哪里（还在哪座城市做什么、和谁过了一辈子）。
 *  real：差得有多大（和那一步有关的足数，别的打四折）；ends：最后那一句能说的几样，seen 给了就按它挑一句接在 line 后面 */
export function altLine(alt: Life, me: Life, step = '', f?: Fork, seen?: Set<string>): { line: string; head: string; ends: string[]; end: string; endW: number; diff: number; real: number; thin: boolean; bare: boolean } {
  const out: Item[] = [];
  const push = (t: string, w: number, d: string, x: Partial<Item> = {}) => { out.push({ t, w, d, ...x }); };
  const fa = f?.a ?? -1;
  if (alt.death.age >= 16 && (alt.edu !== me.edu || alt.flags.uni?.name !== me.flags.uni?.name)) {
    const s = school(alt, me), u = alt.flags.uni?.name;
    const said = (u && step.includes(u)) || (SAID_EDU[alt.edu]?.test(step) ?? false);
    // 职高、大学毕业那个岔路口上换了一条路：学历还是岔路口那时候的，「读了职高」是旧事，那一步已经说了没再读
    const old = !!f && alt.edu < me.edu && alt.edu >= 4 && eduAt(alt, f.a) >= alt.edu;
    const ew = Math.abs(alt.edu - me.edu) >= 2 || (alt.edu >= 5) !== (me.edu >= 5) ? 3 : alt.edu !== me.edu ? 2 : 1;
    // 那一步里已经说了的（「考上了杭州的一所高职」），不再写一遍，差得多少照样算
    if (old) { if (!step) push('没有再读书', ew, 'e'); }
    else if (s) push(s, ew, 'e', said ? { hide: 1 } : {});
  }
  const w1 = mainWork(alt), w2 = mainWork(me);
  const did = DO[w1.job], didLe = did && did.slice(0, 1) + '了' + did.slice(1);
  const workSaid = !!w1.job && step.includes(w1.city) && (step.includes(JOBS[w1.job].n) || !!did && (step.includes(did) || step.includes(didLe)));
  const otherJob = w1.job !== w2.job && !(MANUAL.has(w1.job) && MANUAL.has(w2.job));
  if (w1.job && (otherJob || w1.city !== w2.city)) {
    // 那一步以后去了别的城市：「回家乡找份工作」、后来「在北京做工厂工人」读着前后不搭，说成「去了北京」
    const moved = !!f && !!step && w1.city !== cityAt(alt, fa) && !step.includes(w1.city);
    push(moved ? `${w1.city === alt.home.city ? '回到' : '去了'}${w1.city}${doWord(w1.job)}` : doing(w1), otherJob ? 2 : 1, 'w', workSaid ? { job: 1, hide: 1 } : { job: 1 });
  }
  const w = firstWed(alt), w0 = firstWed(me);
  const n = alt.fam.kids.length, n0 = me.fam.kids.length;
  const wedFork = !!f && WED_FORKS.has(f.id), divFork = !!f && DIV_FORKS.has(f.id);
  // 那一步是「不打算结婚了」「以后就一个人过」：后来结了婚的是改了主意，没结的是真的一个人过了下来
  const solo = /不打算结婚|一个人过/.test(step);
  // 结婚的那个人这一生里没见过的，不写名字（whoOf）
  const ww = w ? whoOf(alt, me, w) : '', wedSaid = !!w && step.includes(ww);
  const altK = (alt.forks || []).find(x => !!f && x.id === f.id && x.a === f.a && x.t === f.t)?.k || '';
  // 岔路口以前就和同一个人结了婚：婚姻不用说（「26岁那年要不要孩子」的另一个你，「24岁还是和徐妍结了婚」是在往回说）
  const pre = !!w && !!w0 && w.name === w0.name && w.wed === w0.wed && w.wed < fa;
  let tail = '';
  // 这一生的那个人，在这条路上没遇见：成年以后、离这一生认识 Ta 不远（三年以内）的岔路口才说，中考那年换条路，本来就不会是同一个人
  const w0at = w0 ? Math.min(...(me.loves || []).filter(l => l.name === w0.name).map(l => l.at)) : 99;
  const missW0 = !!w0 && !!f && f.a >= 18 && f.a >= w0at - 3 && !alt.loves?.some(l => l.name === w0.name);
  if (w && wedSaid && (!w0 || w.name !== w0.name)) { tail = knownAs(me, w.name, w.wed); push('', w0 ? 3 : 4, 'l', { hide: 1 }); }
  else if (w && wedSaid && w0 && Math.abs(w.wed - w0.wed) >= 2) push('', 1 + Math.min(2.5, Math.abs(w.wed - w0.wed) / 4), 'l', { hide: 1 });
  // 求婚的那个岔路口：另一条路上没和那个人结婚的，先说和 Ta 后来怎么样了（等买了房再说，五年后分了手；求 Ta 再等等，Ta 那年还是走了）。
  // 选的就是「分手」的不用说（选项上写着）
  let wedTold = pre;
  if (f?.id === 'marry') {
    const cur = (L: Life) => (L.loves || []).filter(l => l.kind === 'love' && l.at <= f.a && (l.end == null || l.end >= f.a)).sort((x, y) => y.at - x.at)[0];
    const pt = cur(me), gone = pt && w?.name !== pt.name ? cur(alt) : null;
    // 那一步里提到了 Ta、却没说后来（「刘若汐的爸妈说，没有房子不能结婚」）：后来哪一年分的手照样说
    if (gone && gone.name === pt.name && gone.end != null && (gone.end > f.a || altK !== 'no') && (gone.end > f.a || !step.includes(pt.name))) push(gone.end > f.a ? `${gone.end}岁和${pt.name}分了手` : `那一年${pt.name}还是走了`, 2, 'l');
  }
  if (w && !wedSaid && !pre) {
    if (w0 && w.name === w0.name) {
      // 还是那个人：早了、晚了几年说出来；差不多的年纪，只在岔路口问的就是结婚、或者后面要说孩子的时候说
      const d = w.wed - w0.wed, dw = 1 + Math.min(2.5, Math.abs(d) / 4);
      wedTold = true;
      if (d <= -2) push(`${w.wed}岁就和${w.name}结了婚，比这一生早了${-d}年`, dw, 'l');
      else if (d >= 2) push(`${w.wed}岁才和${w.name}结婚，比这一生晚了${d}年`, dw, 'l');
      else if (wedFork || solo || n !== n0 && n > 0) push(`${w.wed}岁还是和${w.name}结了婚`, 0, 'l', { same: 1 });
      else wedTold = false;
    } else {
      // 换了一个人：这一生里认识的（后来才结婚的、分了手的、没选的），说清楚是谁；这一生的那个人在这条路上没遇见的，也说出来。
      // 这一生里没出现过的人不写名字：「一个相亲认识的护士」
      tail = knownAs(me, w.name, w.wed);
      const early = /才走到一起/.test(tail);
      wedTold = true;
      if (me.ppl?.crush?.name === w.name && !tail) push(`${w.wed}岁和少年时喜欢的${w.name}结了婚`, 3.5, 'l');
      else if (solo) push(`${w.wed}岁遇到了${ww}，还是结了婚`, 3, 'l');
      else if (missW0 && !tail) push(`没有遇见${w0.name}，${w.wed}岁和${ww}结了婚`, 3.5, 'l');
      else push(`${w.wed}岁${early ? '就' : ''}和${ww}结了婚`, w0 ? 3 : 4, 'l');
    }
  } else if (!w && alt.death.age >= 30) {
    if (w0) push(solo ? '一直一个人' : missW0 ? `没有遇见${w0.name}，一辈子没有结婚` : '一辈子没有结婚', solo ? 3.5 : 4, 'l');
    else if (wedFork) push('也一直没有结婚', 0, 'l', { same: 1 });
  }
  wedTold ||= wedSaid;
  const div = alt.flags.divorced != null, div0 = me.flags.divorced != null;
  if (w && divFork) {
    // 岔路口问的就是离不离：那一步已经说了没离，接着说这段婚姻最后怎么样了
    const cur = (alt.loves || []).filter(l => l.kind === 'love' && l.wed != null && l.wed <= f.a).sort((x, y) => y.wed - x.wed)[0];
    if (cur && cur.div == null) push(cur.died != null ? `${cur.died}岁那年，${cur.name}先走了` : `和${cur.name}一起走到了最后`, cur.died != null ? 1 : 2, 'l');
    else if (cur && cur.div > f.a) push(`又过了${cur.div - f.a}年，${cur.div}岁还是离了婚`, 1.5, 'l');
    // 那一年就离了的：离了以后又和谁结了婚，还是一直一个人（「后来的日子和这一生差不多」读着像没离）
    else if (cur && cur.div === f.a) {
      const nx = (alt.loves || []).filter(l => l.kind === 'love' && l.wed != null && l.wed > f.a).sort((x, y) => x.wed - y.wed)[0];
      if (nx) push(`${nx.wed}岁又和${whoOf(alt, me, nx)}结了婚`, 2.5, 'l');
      else if (alt.death.age - f.a >= 5) push('后来一直一个人', 2, 'l');
    }
  } else if (w && div && !div0) push(w.div == null ? '后来离了婚' : w.div === w.wed ? '同一年就离了婚' : `${w.div}岁离了婚`, 3, 'l');
  else if (w && !div && div0) {
    // 「没有离婚」只对这一生离了婚的那个人说：还是和张欣然结了婚，过了这一生离婚的那个岁数也没离。换了一个人的，没有离婚不算一件事
    const ex = (me.loves || []).find(l => l.kind === 'love' && l.div != null);
    if (ex && ex.name === w.name && alt.death.age > ex.div && (w.died == null || w.died > ex.div)) {
      if (wedSaid) push('两个人一直没有分开', 3, 'l');
      // 名字和「没有离婚」写在同一句里：分开写时前一句分量是 0，句子多了会被删掉，只剩一句没头没尾的「这一次没有离婚」
      else push(wedTold ? `和${w.name}这一次没有离婚` : `${w.wed}岁还是和${w.name}结了婚，这一次没有离婚`, 3, 'l');
    }
  }
  // 孩子：没结过婚的不说「没有孩子」（不言自明）；岔路口问的就是要不要孩子的，一样也要说
  if (alt.death.age >= 30 && (w || n)) {
    // 要不要孩子的那个岔路口：孩子还是那几个，早了、晚了几年有的说出来（「暂时不要」，三年后还是要了）
    const first = (L: Life) => Math.min(...L.fam.kids.map(k => k.bornAt));
    const late = n && n === n0 ? first(alt) - first(me) : 0, kw = !n || !n0 ? 3 : 1.5;
    if (n !== n0) {
      if (n && w && !wedTold) push(`和${ww}结了婚`, 0, 'l', { same: 1 });
      // 岔路口以前就结了婚的：孩子比这一生少的说「只有」
      push(n ? `${pre && n < n0 ? '只' : ''}有${n}个孩子` : '没有孩子', kw, 'k');
    }
    else if (f?.id === 'baby' && late >= 2) push(`${first(alt)}岁才有了第一个孩子`, 1 + Math.min(2, late / 4), 'k');
    else if (f?.id === 'baby' && late <= -2) push(`${first(alt)}岁就有了第一个孩子`, 1 + Math.min(2, -late / 4), 'k');
    else if (f?.id === 'baby') push(n ? `还是有了${n}个孩子` : '也没有孩子', 0, 'k', { same: 1 });
  }
  // 孩子的岔路口：那个孩子在不在你身边长大，放在最前面
  const ka = kidAway(alt, me, step, f);
  if (ka) out.unshift(ka);
  const death = pathDeath(alt, w1.job);
  const rel = relOf(f, me, out), cnt = (x: Item) => x.w * (rel.includes(x.d) ? 1 : 0.4);
  const real = out.reduce((t, x) => t + cnt(x), 0) + (death ? 2.5 : 0) + (tail ? 1 : 0);
  const shown = out.filter(x => !x.hide);
  const diff = shown.filter(x => !x.same).length + (death ? 1 : 0) + (tail ? 1 : 0);
  const xs = [...shown.slice(0, 4).map(x => x.t), death].filter(Boolean);
  const ends = endsOf(alt, me, step + xs.join(''), f), endW = ends[0]?.[0] ?? 0;
  const end = seen ? pickEnd(ends.map(x => x[1]), seen) : ends[0]?.[1] ?? '';
  const fin = (head: string) => ({ line: head + (end ? end + '。' : ''), head, ends: ends.map(x => x[1]), end, endW, diff, real, thin, bare });
  // 空的不列：那一步没有下文，一生里除了在哪儿做什么以外没有一处不一样（「在杭州做销售。」）；
  // 只有一处不一样（「没有孩子」「一辈子没有结婚」）、又说不出那一生最后是什么样子的，也读不出意思
  const core = diff - (shown.some(x => x.job) ? 1 : 0);
  const thin = !step && (core <= 0 || core <= 1 && !ends.length), bare = !step && core <= 1;
  // 那一步之后头一项不是从几岁说起的，加个「后来」接上
  if (step && xs.length && !/^\d/.test(xs[0]) && !xs[0].startsWith('后来') && !xs[0].startsWith('那一年')) xs[0] = '后来' + xs[0];
  if (xs.length) return fin(step + xs.join('，') + '。' + tail);
  // 一样的：一样在哪里（还在哪座城市做什么、和谁过了一辈子）。那一步已经说了不一样的地方、剩下的只有孩子的，就只说那一步
  const together = w && w.div == null && (w.died == null || w.died >= 60);
  const alike = [w1.job && !workSaid ? doing(w1) : '', w && !wedSaid && (together || !pre) ? (together ? `和${ww}过了一辈子` : `和${ww}结了婚`) : ''].filter(Boolean);
  if (step && !alike.length) return fin(step + tail);
  const head = step ? '后来的日子和这一生差不多' : '日子和这一生差不多';
  return fin(step + head + (alike.length ? '：' + alike.join('，') : '') + '。' + tail);
}
const pickEnd = (xs: string[], seen: Set<string>) => { const e = xs.find(x => !seen.has(x)) || ''; if (e) seen.add(e); return e; };

// ===== 那一生最后的样子 =====
// 每一条补一句那一生最后是什么样子，挑和这一生最不一样的一项：在哪儿老去（回了老家、留在了外面）、手头宽不宽裕、
// 走的时候还欠着债、最后几年住进了养老院还是搬去和孩子住。寿命不写（换了一条路以后活到几岁多半是运气）：
// 两边都活到了那个岁数才比（这一生六十八岁就走了，另一条路上「老了以后搬去和孩子住」读着就是在抽寿命签）。
// 钱比的是同一个岁数以前攒下的最多的那一笔，两边差好几倍、又真说得上宽裕或者紧巴的才写。那一行里已经说过的城市不再说。
// 最后几年住在哪儿，问的是婚姻、孩子的岔路口上更要紧（没要孩子，最后住进了养老院）；中考那年换条路，老了住不住养老院排在最后。
// 一页五个岔路口、十几条路，「最后几年住进了养老院」不能条条都是：这里列出能说的几样（重的在前），挑定了岔路口再按先后分（settle）
const END_HOME = new Set(['home', 'kid']);
const END_FAM = new Set(['baby', 'marry', 'single', 'split', 'nest', 'ldr', 'wedMove', 'custody', 'kidhome', 'romance']);
const peak = (L: Life, a: number) => Math.max(0, ...L.years.filter(y => y.a <= a).map(y => y.m));
function endsOf(alt: Life, me: Life, said: string, f?: Fork): [number, string][] {
  const A = alt.death?.age, B = me.death?.age ?? me.age, o: [number, string][] = [];
  if (A == null) return o;
  const both = (a: number) => A >= a && B >= a;
  if (both(60)) {
    const c = alt.loc.city, old = c.includes('老家'), home = old || c === alt.home.city && !alt.flags.mig;
    const meHome = me.loc.city.includes('老家') || me.loc.city === me.home.city && !me.flags.mig;
    if (c !== me.loc.city && !said.includes(c)) o.push([home !== meHome ? 3 : 2, old ? '老了以后回到了老家的县城' : home ? (alt.places.length > 1 ? `老了以后回到了${c}` : `一辈子都在${c}`) : `最后老在了${c}`]);
  }
  if (both(50)) {
    const t = Math.min(A, B), m1 = peak(alt, t), m0 = peak(me, t), r = (m1 + 5e4) / (m0 + 5e4);
    const owe = (L: Life) => (L.debt || 0) > L.money + 1e4;
    if (owe(alt) && !owe(me)) o.push([3, '走的时候还欠着债']);
    else if (r >= 1.8 && m1 >= 1e6) o.push([r >= 4 ? 3 : r >= 2.5 ? 2 : 1, `手头比这一生宽裕${r >= 2.5 ? '得多' : '一些'}，最多的时候攒下了${wan(m1)}`]);
    else if (r <= 0.55 && m1 < 5e5) o.push([r <= 0.25 ? 3 : r <= 0.4 ? 2 : 1, `日子比这一生紧${r <= 0.4 ? '得多' : '一些'}，最多的时候也只攒下${wan(m1)}`]);
  }
  // 老了以后身边有没有老伴：离了婚、一直一个人，还是一起走到了最后（谁先走多半是运气，只算一小项）
  if (both(70)) {
    const pt = (L: Life) => L.fam.married && !!L.fam.partner?.alive;
    if (pt(alt) && !pt(me) && alt.flags.divorced == null) o.push([1, '到老身边都有个伴']);
    else if (!pt(alt) && pt(me) && alt.fam.partner) o.push([1, '最后那些年是一个人过的']);
    // 帮孩子带大了孙辈（content/late.ts 的 gk）
    const gk = (L: Life) => L.late?.gk?.care === 'go' || L.late?.gk?.care === 'back';
    if (gk(alt) && !gk(me)) o.push([1, '老了以后帮着孩子带大了孙辈']);
  }
  const ol = alt.flags.oldLive, ol0 = me.flags.oldLive;
  if (both(75) && ol !== ol0 && END_HOME.has(ol)) o.push([f && END_FAM.has(f.id) ? 2 : 1, ol === 'home' ? '最后几年住进了养老院' : '老了以后搬去和孩子一起住']);
  return o.sort((x, y) => y[0] - x[0]);
}

/** 岔路口 f 上没走的第 i 条路，走一遍、说成一行。不是岔路口的抉择（重逢）没记下别的选项叫什么，走的时候补上 */
export function altOne(run: RunLog, f: Fork, i: number, me: Life, seen?: Set<string>): AltLife | null {
  const k = f.ks?.[i];
  const L = k != null ? altRun(run, f, k, d => { if (!f.alt[i]) f.alt[i] = d.choices.find(c => c.k === k)?.label || ''; }) : null;
  if (!L || !f.alt[i]) return null;
  const { res, next } = stepParts(L, f, me), step = altStep(L, f, me), x = altLine(L, me, step, f, seen);
  // 那一步之后三年里顺着它发生的大事（复读以后又考了一次、毕业以后去了大城市）也算一处不一样；最后的样子算一半
  const score = x.real + (next ? 1 : 0) + x.endW / 2;
  return { k, label: f.alt[i], labels: [f.alt[i]], step, line: x.line, head: x.head, ends: x.ends, end: x.end, diff: x.diff, real: x.real, score, thin: x.thin, bare: x.bare, core: res ? x.head.slice(res.length + 1) : x.head };
}
/** 最多走几条没走的路 */
export const ALT_MAX = 3;
/** 一个岔路口上没走的路，最不一样的排在前面。
 *  · 空的不要：那一步没有下文、一生里也没有一处和这一生不一样的（「日子和这一生差不多」「在杭州做销售」这种）；
 *  · 走出来一样的合成一条（「托朋友帮忙留意」和「遇到了再说」都是三年后和林安琪结了婚；高考填计算机和填电子信息，后来都回了嘉兴做工程师）：
 *    两个选项写在一起，只说后来那一截。最后那一句不算（一页上同一句只用一次，原来一模一样的两条只差在这一句上） */
export function byDiff(xs: AltLife[]): AltLife[] {
  const keep = xs.filter(x => !x.thin);
  const out: AltLife[] = [];
  for (const x of keep) {
    const y = out.find(o => (o.core ?? o.line) === (x.core ?? x.line));
    if (!y) { out.push({ ...x, labels: x.labels || [x.label] }); continue; }
    y.labels = [...(y.labels || [y.label]), ...(x.labels || [x.label])];
    y.label = y.labels.join(' / ');
    if ((y.head ?? y.line) !== (x.head ?? x.line)) {
      y.head = (y.core ?? y.line).replace(/^后来的日子/, '日子').replace(/^后来/, '');
      y.line = y.head + (y.end ? y.end + '。' : ''); y.step = '';
    }
  }
  return out.sort((x, y) => (y.score ?? y.diff) - (x.score ?? x.diff));
}
/** 一页上的几条路挑定了，按先后给每一条配上最后那一句：同一句只用一次，用过的换下一项，没有就不写。
 *  只有一处不一样、全靠最后那一句撑着的（bare），最后那一句被前面用掉了，就只剩「一辈子没有结婚。」，不列 */
export function settle(xs: AltLife[], seen: Set<string>) {
  for (const x of xs) {
    if (!x.ends) continue;
    x.end = pickEnd(x.ends, seen);
    x.line = (x.head ?? '') + (x.end ? x.end + '。' : '');
  }
  return xs.filter(x => !(x.bare && !x.end));
}
export function altLives(run: RunLog, f: Fork, me: Life, max = ALT_MAX, seen?: Set<string>): AltLife[] {
  const out: AltLife[] = [];
  for (let i = 0; i < Math.min(max, f.ks?.length || 0); i++) { const x = altOne(run, f, i, me); if (x) out.push(x); }
  return settle(byDiff(out), seen || new Set());
}

// ===== 挑岔路口 =====
// 结局页列哪几个岔路口：原来按分量（FORK_W）挑，列出来「要孩子吗？」（没要的另一个你三年后还是要了，读不出差别）、
// 两条都是「后来的日子和这一生差不多」的；真正改了这一生的（把孩子送回老家、等不起了分了手、重逢）进不来。
// 现在每个岔路口没走的路都走一遍，按另一个你和这一生差得多不多挑：和那一步有关的不一样才算足数（REL），分量重的岔路口略加一点；
// 空的、差不多的不列，同一个抉择最多两个。一条几十毫秒，一生十几个岔路口、三十来条路：结局页在空闲的时候一条一条算（ui/End.tsx），life 工具一口气算完
export const PICK = { max: 5, min: 3, need: 3, fill: 1, perId: 2, school: 3 };
// 读书的那几个关口（中考、高考、毕业去向……）换一条路，后面的一生样样都跟着变，分数总是最高：最多列三个，后半辈子的岔路口才进得来
const SCHOOL = new Set(['kidCounty', 'zhongkao', 'slip', 'gaokao', 'vocgrad', 'graduate']);
/** 不是岔路口、算法上要换一条路重走的抉择：心动那一问只有「重逢」那一次是（不是每一次心动都是岔路口） */
const SYN = new Set(['romance']);
/** 分了手多年的那个人又联系上了，再试一次还是只做朋友：没记成岔路口，从局日志和时间线里找出来。
 *  没走的那条叫什么，走的时候看一眼弹出来的单子（altOne） */
function reunions(run: RunLog, me: Life): Fork[] {
  const out: Fork[] = [], log = me.log.slice().reverse();
  const ins = run.inputs.filter(x => x.type === 'decide' && x.id === 'romance');
  for (const inp of ins) {
    if (inp.type !== 'decide' || inp.k !== 'go' && inp.k !== 'pass') continue;
    if (ins.filter(x => x.a === inp.a).length > 1) continue; // 同一年问了两回，对不上是哪一回
    const i = log.findIndex(e => e.k === 'choice' && e.a === inp.a && e.t.startsWith('重逢 —— '));
    if (i < 0) continue;
    const r = log[i + 1]?.id === 'dec_romance' && log[i + 1].a === inp.a ? log[i + 1].t : null;
    out.push({ a: inp.a, t: inp.t, id: 'romance', title: '重逢', pick: log[i].t.split(' —— ')[1], k: inp.k, alt: [], ks: [inp.k === 'go' ? 'pass' : 'go'], res: r });
  }
  return out;
}
/** 拿来挑的岔路口：走过的（forksOf），加上重逢 */
export const forkCands = (run: RunLog, me: Life): Fork[] => [...forksOf(me), ...reunions(run, me)].sort((x, y) => x.a - y.a || (x.t ?? 0) - (y.t ?? 0));
export interface ForkPick { f: Fork; alts: AltLife[]; s: number }
/** 一个岔路口有多值得列：最不一样的那条路，第二条加一点，分量重的岔路口再加一点 */
const forkScore = (f: Fork, xs: AltLife[]) => xs.length ? (xs[0].score ?? 0) + 0.25 * (xs[1]?.score ?? 0) + 0.3 * forkW(f) : 0;
/** 一条一条走：step() 走一条路，都走完了返回 true；result() 挑出来的岔路口（按先后），每条路的最后那一句已经分好。
 *  晚年那几个（退休以后、养老、立遗嘱……）排在最后，前面的已经够三个就不走了：后面只剩十几年，另一个你多半和这一生差不多，一生里能省下三分之一 */
export function forkPlan(run: RunLog, me: Life) {
  const cands = forkCands(run, me), got = cands.map(() => [] as AltLife[]);
  const ways = (late: boolean) => cands.flatMap((f, n) => LATE(f) !== late ? [] : Array.from({ length: Math.min(ALT_MAX, f.ks?.length || 0) }, (_, i) => [n, i] as const));
  const main = ways(false), todo = [...main, ...ways(true)];
  const rows = () => cands.map((f, n) => { const alts = byDiff(got[n]); return { f, alts, s: forkScore(f, alts) }; });
  let j = 0, end = todo.length;
  return {
    walked: cands.length, total: todo.length,
    step(): boolean {
      if (j < end) { const [n, i] = todo[j++], x = altOne(run, cands[n], i, me); if (x) got[n].push(x); }
      if (j === main.length && end > j && rows().filter(r => r.alts.some(x => (x.real ?? 0) >= PICK.need)).length >= PICK.min) end = j;
      return j >= end;
    },
    result: (): ForkPick[] => pickOf(rows()),
  };
}
function pickOf(rows: ForkPick[]): ForkPick[] {
  const byS = rows.filter(r => r.alts.length).sort((x, y) => y.s - x.s || x.f.a - y.f.a);
  const out: ForkPick[] = [];
  const room = (r: ForkPick) => !out.includes(r) && out.filter(x => x.f.id === r.f.id).length < PICK.perId && !(SCHOOL.has(r.f.id) && out.filter(x => SCHOOL.has(x.f.id)).length >= PICK.school);
  const real = (r: ForkPick) => Math.max(...r.alts.map(x => x.real ?? 0));
  for (const r of byS) if (out.length < PICK.max && real(r) >= PICK.need && room(r)) out.push(r);
  // 够不上三个的，用差一些的补上；什么都差不多的不补
  for (const r of byS) if (out.length < PICK.min && real(r) >= PICK.fill && room(r)) out.push(r);
  out.sort((x, y) => x.f.a - y.f.a || (x.f.t ?? 0) - (y.f.t ?? 0));
  const seen = new Set<string>();
  for (const r of out) r.alts = settle(r.alts, seen);
  // 合并掉重复的那几条以后，剩下的另一个你都差不多的，不列
  return out.filter(r => r.alts.length && real(r) >= PICK.fill && r.alts.some(x => !x.line.includes('和这一生差不多')));
}
/** 一口气算完（life 工具、测试） */
export function pickForks(run: RunLog, me: Life): ForkPick[] {
  const p = forkPlan(run, me);
  while (!p.step());
  return p.result();
}
