// 读一生：用固定种子跑一局完整的人生（和界面一样小步推进，抉择按自动抉择选），打印出来从头读到尾。
//   npm run life -- <种子>            完整时间线：抉择弹窗（● 选中，✕ 不能选）、★ 人生大事、〈〉 脚注，最后是结局回顾
//   npm run life -- <种子> --brief    只打印弹窗和人生大事
//   npm run life -- dup [局数]        跑很多局（默认 12），统计：每种弹窗弹了几次、一局里重复出现的同一句话、每十年的抉择数、标签
// 结局回顾和结局页一样：离世那一幕（立过遗嘱的，接着是你走以后那套房子怎么样了）、小传、3–5 个岔路口（每个岔路口没走的路都走一遍，
// 按「另一个你」和这一生差得多不多挑）、标签。
// 判断好不好玩，靠真的去读（见 AGENTS.md「测试和校准」）。
import * as E from '../src/engine';
import { applyInput } from '../src/game/replay';
import { newRun } from '../src/game/runlog';
import { forkCands, pickForks } from '../src/game/altlife';
import { oddsDots, oddsPct } from '../src/ui/Odds';

const argv = process.argv.slice(2);
const flag = (f: string) => argv.includes(f);

type Pop = { a: number; id: string; title: string; choices: { label: string; sub?: string; off?: boolean; k: string; p?: number }[]; pick: string; next?: { head: string; opts: { label: string; p?: number }[]; i: number } };
// 选项的几率，和界面上一样画成五个圆点加「约X%」（ui/Odds.tsx 的 oddsDots、oddsPct）
const odds = (p?: number) => p == null ? '' : `  ${'●'.repeat(oddsDots(p))}${'○'.repeat(5 - oddsDots(p))} 约${oddsPct(p)}%`;

// 和界面上开着「自动抉择」一样：每个弹窗先抽签、再按抽中的选，两条都记进局日志（「另一个你」要用它重放）
function live(seed: number) {
  E.newLife(seed);
  const L = E.S;
  L.auto = false;
  const run = newRun(seed, 'life');
  const pops: Pop[] = [];
  let g = 0;
  while (L.phase === 'life' && g++ < 200000) {
    const P = L.pending;
    if (P && P.type === 'dec') {
      const here = { a: L.age, t: L.t }, k = E.autoPick(P.d);
      run.inputs.push({ ...here, type: 'draw', id: P.id, k });
      const pop: Pop = { a: L.age, id: P.id, title: P.d.title, choices: P.d.choices.map(c => ({ label: c.label, sub: c.sub, off: c.off, k: c.k, p: c.p })), pick: k };
      pops.push(pop);
      const inp = { ...here, type: 'decide' as const, id: P.id, k }, ctx = P.d.ctx;
      run.inputs.push(inp); applyInput(inp);
      // 两步的抉择（高考）：第二张单子，自动挑的是哪一项
      if (ctx?.opts?.[k]) pop.next = { head: ctx.head?.[k] || '', opts: ctx.opts[k], i: ctx.autoI ?? -1 };
      // 别的两步的抉择（考研 → 考什么）：只定了第一步的，按 ctx.auto 考
      else if (ctx?.next?.[k]) pop.next = { head: ctx.next[k].title, opts: ctx.next[k].opts, i: ctx.next[k].opts.findIndex((o: any) => o.k === ctx.auto) };
    } else if (P) L.pending = null;
    else E.tick(0.37);
  }
  return { L, pops, run };
}

const strip = (t: string) => t.replace(/\d+(\.\d+)?/g, '#');

if (argv[0] === 'dup') {
  const n = +(argv[1] || 12);
  const seeds = Array.from({ length: n }, (_, i) => [77, 222, 919, 1010, 11, 2027, 31337, 3333, 44444, 555, 6061, 8008][i] ?? (9001 + i * 7919));
  const popN = new Map<string, number>(), popLives = new Map<string, number>();
  const dupIn = new Map<string, { n: number; lives: number }>();
  const decade = new Array(12).fill(0);
  const tagN = new Map<string, number>();
  let majors = 0, entries = 0, foot = 0, forks = 0;
  for (const seed of seeds) {
    const { L, pops, run } = live(seed);
    const seenPop = new Set<string>();
    for (const p of pops) { popN.set(p.title, (popN.get(p.title) || 0) + 1); seenPop.add(p.title); decade[Math.min(11, Math.floor(p.a / 10))]++; }
    for (const t of seenPop) popLives.set(t, (popLives.get(t) || 0) + 1);
    const cnt = new Map<string, number>();
    for (const e of L.log) {
      entries++; if (e.x) majors++; if (e.f) foot++;
      if (e.k === 'choice') continue;
      const s = strip(e.t); cnt.set(s, (cnt.get(s) || 0) + 1);
    }
    for (const [s, c] of cnt) if (c >= 2) { const d = dupIn.get(s) || { n: 0, lives: 0 }; d.n += c; d.lives++; dupIn.set(s, d); }
    for (const t of E.lifeTags(L)) tagN.set(t.n, (tagN.get(t.n) || 0) + 1);
    forks += E.keyForks(L).length;
    console.log(`种子 ${seed}：${L.name} ${L.death.age}岁 ${E.CAUSE[L.death.cause]}　条目${L.log.length} 大事${L.log.filter(e => e.x).length} 弹窗${pops.length} 岔路口${E.keyForks(L).length}/${E.forksOf(L).length}　线：${E.storyThreads(L).map(t => t.k).join(' ') || '—'}　时刻：${E.storyMoments(L).map(m => m.k).join(' ') || '—'}`);
  }
  console.log(`\n共 ${n} 局：条目 ${entries}（每局 ${(entries / n).toFixed(0)}），大事每局 ${(majors / n).toFixed(1)}，脚注每局 ${(foot / n).toFixed(1)}，岔路口每局 ${(forks / n).toFixed(1)}`);
  console.log('\n--- 弹窗（总次数 / 出现在几局）---');
  for (const [t, c] of [...popN].sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(`${String(c).padStart(4)} / ${popLives.get(t)}　${t}`);
  console.log('\n--- 每十年的弹窗 ---');
  console.log(decade.map((c, i) => `${i * 10}s ${c}`).join('　'));
  console.log('\n--- 一局里重复出现的同一句话（总次数 / 几局，数字已抹掉）---');
  for (const [s, d] of [...dupIn].sort((a, b) => b[1].n - a[1].n).slice(0, 40)) console.log(`${String(d.n).padStart(4)} / ${d.lives}　${s.slice(0, 90)}`);
  console.log('\n--- 标签 ---');
  console.log([...tagN].sort((a, b) => b[1] - a[1]).map(([t, c]) => `${t} ${c}`).join('　'));
} else {
  const seed = +(argv[0] || 77);
  const { L, pops, run } = live(seed);
  const brief = flag('--brief');
  console.log(`===== 种子 ${seed}：${L.name} ${L.sex === 'M' ? '男' : '女'} ${L.eth} 出生 ${L.born}${L.rural ? '（农村）' : ''} 家境${L.q} 学历${E.EDU_LV[L.edu]} ${L.death.age}岁 ${E.CAUSE[L.death.cause]}　条目${L.log.length} 大事${L.log.filter(e => e.x).length} 弹窗${pops.length}\n`);
  const log = [...L.log].reverse();
  let pi = 0, lastA = -1;
  for (const e of log) {
    // 抉择的结果条目（k=choice）前面插上当时的弹窗
    if (e.k === 'choice' && pi < pops.length) {
      const p = pops[pi++];
      console.log(`${String(p.a).padStart(3)}岁 【${p.title}】`);
      for (const c of p.choices) console.log(`        ${c.off ? '✕' : c.k === p.pick ? '●' : '○'} ${c.label}${c.sub ? '（' + c.sub + '）' : ''}${odds(c.p)}`);
      if (p.next) {
        console.log(`      【第二步】${p.next.head}`);
        p.next.opts.forEach((c, i) => console.log(`          ${i === p.next.i ? '●' : '○'} ${c.label}${odds(c.p)}`));
      }
      continue;
    }
    if (brief && !e.x) continue;
    console.log(`${e.a !== lastA ? String(e.a).padStart(3) + '岁' : '     '} ${e.x ? '★' : ' '} ${e.t}${e.f && !brief ? '\n          〈' + e.f + '〉' : ''}`);
    lastA = e.a;
  }
  console.log('\n===== 结局回顾 =====');
  console.log(E.deathText(L));
  const after = E.willAfter(L);
  if (after) console.log(after);
  console.log('\n' + E.lifeStory(L).join('\n'));
  // 和结局页一样：每个岔路口没走的路都走一遍，按另一个你和这一生差得多不多挑（game/altlife.ts 的 pickForks），
  // 走出来一样的几条路合成一条，「那一生最后的样子」一页上同一句只用一次
  const picks = pickForks(run, L);
  console.log(`\n岔路口（${E.forkCount(forkCands(run, L).length, picks.length)}）：`);
  for (const { f, alts } of picks) {
    console.log(`  ${f.a}岁 ${f.title} —— ${f.pick}${f.alt && f.alt.length ? '　没选：' + f.alt.join(' / ') : ''}`);
    // 和结局页一样：选了以后怎么样了（那一条的原话）
    if (f.res) console.log(`        ${f.res}`);
    for (const x of alts) console.log(`        另一个你（${x.label}）：${x.line}`);
  }
  console.log('\n标签：' + E.lifeTags(L).map(t => `${t.n}${t.r > 1 ? '·' + ['', '', '少见', '罕见'][t.r] : ''}`).join('　'));
}
