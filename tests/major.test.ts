// 学了不喜欢的专业（content/major.ts）：大一那年一次「转专业？」，没录到想学的才问；几率画在选项的 p 上；
// 读下去的找工作对口的少一些、毕业多一项「转行」；「另一个你」能在这个岔路口换一条路走完
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { applyInput } from '../src/game/replay';
import { newRun, type RunLog } from '../src/game/runlog';
import { altRun } from '../src/game/altlife';
import { switchP } from '../src/engine/content/major';

/** 玩到「转专业？」弹出来（别的抉择自动选），一路记局日志；到 22 岁还没有的返回 null */
function toSwitch(seed: number) {
  E.newLife(seed);
  const L = E.S; L.auto = false;
  const run: RunLog = newRun(seed, 'test');
  for (let g = 0; L.phase === 'life' && g < 200000; g++) {
    const P = L.pending, here = { a: L.age, t: L.t };
    if (P && P.type === 'dec') {
      if (P.id === 'switchmj') return { run, P };
      const k = E.autoPick(P.d);
      run.inputs.push({ ...here, type: 'draw', id: P.id, k });
      const inp = { ...here, type: 'decide' as const, id: P.id, k };
      run.inputs.push(inp); applyInput(inp);
    } else if (P) L.pending = null;
    else E.tick(0.37);
    if (L.age >= 22) return null;
  }
  return null;
}
let hit: ReturnType<typeof toSwitch> = null;
const find = () => { for (let seed = 5000; !hit && seed < 5000 + 13 * 160; seed += 13) hit = toSwitch(seed); return hit; };

test('switch major: asked once in the first year, only when the major is not the one wanted (or was assigned)', () => {
  const r = find();
  expect(r).not.toBeNull();
  const L = E.S, d = r!.P.d, F = L.flags;
  expect(L.school === '本科' || L.school === '大专').toBe(true);
  expect(E.calMonth()).toBe(4);
  expect(F.mjAt).toBe(E.calYear() - 1);
  // 想学的就是读的、又不是调剂过来的，不问
  expect(F.wantMj === F.major && !F.mjAdj).toBe(false);
  const go = d.choices.find((c: any) => c.k === 'go'), stay = d.choices.find((c: any) => c.k === 'stay');
  expect(stay).toBeTruthy();
  if (go) {
    // 成不成画在 p 上（ui/Odds.tsx），和 apply 判定用的是同一个数；小字里不写几成
    expect(go.p).toBe(switchP(d.ctx.to));
    expect(go.p).toBeGreaterThan(0); expect(go.p).toBeLessThan(1);
  }
  for (const c of d.choices) expect(c.sub || '').not.toMatch(/约|成把握|几成|一半/);
  // 自动的人生：按性格和学识定一项（不抽签）
  expect(d.choices.filter((c: any) => c.w > 0).length).toBe(1);
});

test('switch major: each road can be walked again by another you; staying makes the major job less likely', () => {
  const r = find()!;
  const L = E.S, d = r.P.d, snap = JSON.stringify(L);
  for (const c of d.choices) {
    E.setS(JSON.parse(snap));
    E.resolveDec('switchmj', E.S.pending!.type === 'dec' ? (E.S.pending as any).d : d, c.k);
    const F = E.S.flags;
    expect(F.mjSw?.k).toBe(c.k);
    if (c.k === 'stay') {
      expect(F.mjMeh).toBe(F.major);
      // 读着不喜欢的：毕业以后找工作，对口的那一行权重少了
      E.S.edu = 6;
      const w1 = E.jobWeights({ grad: true }); F.mjMeh = undefined; const w0 = E.jobWeights({ grad: true });
      // 想学的那一行里也有的不算（学数学、想学学前教育的：当老师两边都沾）
      const dj = E.MAJOR_JOBS[F.wantMj!] || {};
      const top = Object.entries(E.MAJOR_JOBS[F.major!] || {}).filter(([j]) => !(j in dj)).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (top) expect(w1[top]).toBeLessThan(w0[top]);
    }
    if (c.k === 'redo') { expect(E.S.school).toBe('复读'); expect(F.uni).toBeUndefined(); }
  }
  // 回到这个岔路口、换另一条路：另一个你走得完
  E.setS(JSON.parse(snap));
  const pick = d.choices.find((c: any) => c.w > 0).k;
  E.resolveDec('switchmj', d, pick);
  let g = 0;
  while (E.S.phase === 'life' && g++ < 200000) { const P = E.S.pending; if (P && P.type === 'dec') E.resolveDec(P.id, P.d, E.autoPick(P.d)); else if (P) E.S.pending = null; else E.tick(0.37); }
  const f = E.S.forks!.find(x => x.id === 'switchmj')!;
  expect(f).toBeTruthy();
  for (const k of f.ks!) {
    const run = { ...r.run, inputs: [...r.run.inputs, { a: f.a, t: f.t!, type: 'decide' as const, id: 'switchmj', k: pick }] };
    const alt = altRun(run, f, k);
    expect(alt).not.toBeNull();
    expect(alt!.flags.mjSw?.k).toBe(k);
  }
});
