// 另一个你：回到岔路口换一条路重走。同样的输入跑两次结果一样；跑完当前这一生（S）一位都没变；岔路口之前的那段人生和原来一模一样
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { applyInput } from '../src/game/replay';
import { newRun, type RunLog } from '../src/game/runlog';
import { altLine, altLives, altRun, altStep, brief, byDiff, type AltLife } from '../src/game/altlife';

const known = (me: E.Life, n: string) => (me.loves || []).some(l => l.name === n) || [me.ppl?.crush, me.ppl?.pal, me.fam.partner].some(p => p?.name === n);
const stable = (v: unknown) => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);

// 和界面上开着「自动抉择」一样玩完一生：每个弹窗先抽签、再选，两条都记进局日志；中间改几次格子
function play(seed: number): RunLog {
  E.newLife(seed);
  const L = E.S;
  L.auto = false;
  const run = newRun(seed, 'test');
  const input = (inp: Parameters<typeof applyInput>[0]) => { run.inputs.push(inp); applyInput(inp); };
  for (let g = 0; L.phase === 'life' && g < 200000; g++) {
    const P = L.pending, here = { a: L.age, t: L.t };
    if (P && P.type === 'dec') {
      const k = E.autoPick(P.d);
      run.inputs.push({ ...here, type: 'draw', id: P.id, k });
      input({ ...here, type: 'decide', id: P.id, k });
    } else if (g % 97 === 0 && L.age >= 18 && E.slotN() && E.focusList().length) input({ ...here, type: 'slot', i: 0, k: E.focusList()[g % E.focusList().length] });
    else E.tick(0.37);
  }
  return run;
}

test('another you: deterministic, leaves the current life untouched, same life up to the fork', () => {
  let ran = 0;
  for (const seed of [222, 77, 31337]) {
    const run = play(seed), me = E.S, before = stable(me);
    const forks = E.keyForks(me);
    expect(forks.length).toBeGreaterThanOrEqual(3);
    expect(forks.length).toBeLessThanOrEqual(5);
    const f = forks[0], k = f.ks[0];
    const a1 = altRun(run, f, k), a2 = altRun(run, f, k);
    expect(a1).not.toBeNull();
    expect(E.S).toBe(me);
    expect(stable(me)).toBe(before);
    expect(stable(a1)).toBe(stable(a2));
    expect(a1).not.toBe(me);
    expect(a1.phase).toBe('end');
    // 那一次抉择换成了另一条路
    const g = a1.forks.find(x => x.id === f.id && x.a === f.a && x.t === f.t);
    expect(g?.k).toBe(k);
    // 岔路口之前的时间线和这一生一样
    const early = (L: E.Life) => L.log.filter(e => e.a < f.a).map(e => e.t);
    expect(early(a1)).toEqual(early(me));
    // 先说那一步：换的那个选项在另一条路上的结果，再接一生的对照
    const step = altStep(a1, f), { line } = altLine(a1, me, step);
    // 结婚那一条按记录说成「和谁结了婚」，别的都是时间线上那句话压短
    if (g?.res && f.id !== 'marry') expect(step).toContain(brief(g.res));
    expect(line.startsWith(step)).toBe(true);
    expect(line).toMatch(/。$/);
    expect(line).not.toContain('存款');
    // 寿命多半是运气，不写（只写和那条路有关的：送外卖的路上出了车祸）
    expect(line).not.toMatch(/活到了|岁就因为|因为\S+走了/);
    ran++;
  }
  expect(ran).toBe(3);
});

test('every listed fork can be walked the other way', () => {
  const run = play(919), me = E.S;
  let steps = 0;
  // 另一条路和这一生几乎没差别的不列（altLife 里「空的不列」），所以不要求每个岔路口都有；大多数要有
  let walked = 0;
  const ks = E.keyForks(me);
  for (const f of ks) {
    const xs = altLives(run, f, me);
    if (xs.length) walked++;
    for (const x of xs) { for (const lb of x.label.split(' / ')) expect(f.alt).toContain(lb); expect(x.line.startsWith(x.step)).toBe(true); if (x.step) steps++; } // 走出来一样的几条合成一条，标签用「 / 」连着
  }
  expect(walked).toBeGreaterThanOrEqual(Math.ceil(ks.length / 2));
  expect(steps).toBeGreaterThan(0);
  expect(E.S).toBe(me);
});

// 读着不对的写法：有孩子的先交代婚姻；「没有离婚」只对这一生离了的那个人说；寿命不当成抽签写
test('another you reads right: marriage before kids, no stray "not divorced", no lifespan lottery', () => {
  let lines = 0, hooks = 0;
  // 种子从一批里接着跑，够了就停（规则变了以后哪一局有「这一生，你们」的钩子会变）
  for (const seed of [6061, 99999, 12345, 8888, 1314, 2026, 520, 77, 222, 919, 1010, 31337, 914, 1173, 1987]) {
    if (lines > 20 && hooks > 0) break;
    const run = play(seed), me = E.S;
    const ex = (me.loves || []).find(l => l.kind === 'love' && l.div != null);
    for (const f of E.keyForks(me)) for (const x of altLives(run, f, me)) {
      lines++;
      const ln = x.line;
      if (/有\d个孩子/.test(ln) && !/还是有了/.test(ln)) expect(ln, ln).toMatch(/结(了)?婚/);
      if (ln.includes('没有离婚')) expect(ex && ln.includes(ex.name), ln).toBeTruthy();
      expect(ln).not.toMatch(/活到了|岁就因为|因为\S+走了/);
      expect(ln).not.toMatch(/^的|。的/);
      // 结婚的那个人这一生里没见过的，不写名字（「一个相亲认识的护士」）
      for (const m of ln.matchAll(/和([一-龥]{2,3})(?:结了婚|结婚)/g)) expect(known(me, m[1]), ln).toBe(true);
      // 空的不列：只有一句「没有孩子」「一辈子没有结婚」，读不出那条路有什么不一样
      expect(ln).not.toMatch(/^(没有孩子|也没有孩子|一辈子没有结婚|也一直没有结婚)。$/);
      if (ln.includes('这一生，') || ln.includes('没有遇见')) hooks++; // 钩子：这一生的那个人（在另一条路上早一点、晚一点遇见，或者没遇见）
    }
  }
  expect(lines).toBeGreaterThan(20);
  expect(hooks).toBeGreaterThan(0);
});

// 走出来一样的几条路合成一条（两个选项写在一起，只说后来那一截）；空的（那一步没有下文、只有工作不一样）不列
test('identical roads merge into one and empty ones are dropped', () => {
  const x = (k: string, step: string, rest: string, res = '', diff = 2, thin = false): AltLife =>
    ({ k, label: k, labels: [k], step, line: step + rest, diff, thin, core: res ? (step + rest).slice(res.length + 1) : step + rest });
  const xs = byDiff([
    x('相亲', '托朋友留意；三年后和林安琪结了婚。', '81岁离了婚。', '托朋友留意'),
    x('遇到了再说', '三年后和林安琪结了婚。', '81岁离了婚。'),
    x('分手', '', '在杭州做销售。', '', 1, true),
    x('等买了房', '', '32岁和刘沐汐结了婚。', '', 1),
  ]);
  expect(xs.map(a => a.label)).toEqual(['相亲 / 遇到了再说', '等买了房']);
  expect(xs[0].labels).toEqual(['相亲', '遇到了再说']);
  expect(xs[0].line).toBe('三年后和林安琪结了婚。81岁离了婚。');
});
