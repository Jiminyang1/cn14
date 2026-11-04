// 高考的两张单子：界面上先是「想学什么」，选了专业换成「去哪读」；定下的那一下是一条输入，能重放；「另一个你」能换一个专业重走
import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as E from '../src/engine';
import { applyInput, replay } from '../src/game/replay';
import { newRun, type RunLog } from '../src/game/runlog';
import { altRun } from '../src/game/altlife';
import { GkSchools, Modal } from '../src/ui/Modal';
import { oddsDots, oddsPct } from '../src/ui/Odds';

const stable = (v: unknown) => JSON.stringify(v, (_k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x);

/** 玩一局：别的抉择自动选；高考那一下交给 atGk（返回要选的 k）。每一条都记进局日志 */
function play(seed: number, atGk: (P: any) => string | null, stopAtGk = false) {
  E.newLife(seed);
  const L = E.S;
  L.auto = false;
  const run: RunLog = newRun(seed, 'test');
  let gk: any = null;
  for (let g = 0; L.phase === 'life' && g < 200000; g++) {
    const P = L.pending, here = { a: L.age, t: L.t };
    if (P && P.type === 'dec') {
      let k = P.id === 'gaokao' && !gk ? atGk(P) : null;
      if (P.id === 'gaokao' && k) { gk = P; if (stopAtGk) return { run, gk, k }; }
      if (!k) { k = E.autoPick(P.d); run.inputs.push({ ...here, type: 'draw', id: P.id, k }); }
      const inp = { ...here, type: 'decide' as const, id: P.id, k };
      run.inputs.push(inp); applyInput(inp);
    } else if (P) L.pending = null;
    else E.tick(0.37);
    if (!gk && L.age >= 22) return null;
  }
  return gk ? { run, gk, k: '' } : null;
}
const benke = (P: any) => P.d.ctx.score >= E.gkLines(E.S.home.p).benke;

test('the sheet first asks what to study; picking a major shows where to go, with filling it in yourself at the end', () => {
  let r: ReturnType<typeof play> = null;
  for (let seed = 7100; !r && seed < 7100 + 89 * 40; seed += 89) r = play(seed, P => benke(P) ? 'x' : null, true);
  expect(r).not.toBeNull();
  const P = E.S.pending as any;
  const html = renderToStaticMarkup(<Modal />);
  const majors = P.d.choices.filter((c: any) => c.k.startsWith('mj:'));
  for (const c of majors) expect(html).toContain(c.label);
  expect(html).toContain('先看学校');
  expect(html).not.toContain('去哪读');
  const base = majors[0].k, two = renderToStaticMarkup(<GkSchools P={P} photo={null} base={base} back={() => {}} self={() => {}} />);
  expect(two).toContain('去哪读');
  for (const o of P.d.ctx.opts[base]) expect(two).toContain(o.label);
  expect(two).toContain('自己一个个填');
  expect(two).toContain('换一个专业');
  expect(two).toContain(P.d.ctx.head[base]);
  // 每所学校右侧：五个圆点（实心 = round(p×5)，至少一个）加「约X%」，和 Odds.tsx 一样；第一张上没有
  for (const o of P.d.ctx.opts[base]) {
    const n = oddsDots(o.p), pct = oddsPct(o.p); // 约多少夹在 5%–95% 之间
    expect(two).toContain(`<span class="odds" aria-label="约${pct}%"><span class="dots">${'●'.repeat(n)}${'○'.repeat(5 - n)}</span><small>约${pct}%</small></span>`);
  }
  expect(html).not.toContain('class="odds"');
  expect(html).not.toMatch(/<span class="lb">[^<]+<\/span><small>/);
});

test('a school picked on the second sheet, and a form filled in yourself, replay to the same life', () => {
  let n = 0;
  for (let seed = 8100; n < 2 && seed < 8100 + 89 * 60; seed += 89) {
    // 第一局选第二张上的最后一所，第二局自己填：第一个专业的第二张上的几所，不服从调剂
    const r = play(seed, P => {
      if (!benke(P)) return null;
      const b = P.d.choices.find((c: any) => c.k.startsWith('mj:')).k, opts = P.d.ctx.opts[b];
      if (n === 0) return `${b}|${opts.length - 1}`;
      return `${b}|apply:` + JSON.stringify({ apps: opts[0].apps.slice(0, 3), adjust: false });
    });
    if (!r) continue;
    const me = E.S, before = stable(me);
    const again = replay(r.run);
    expect(stable(again)).toBe(before);
    const f = me.forks.find(x => x.id === 'gaokao')!;
    expect(f.k).toContain('|');
    n++;
  }
  expect(n).toBe(2);
});

test('another you can take a different major at the gaokao', () => {
  let ok = 0;
  for (let seed = 9100; ok < 2 && seed < 9100 + 89 * 60; seed += 89) {
    const r = play(seed, P => benke(P) ? P.d.choices.find((c: any) => c.k.startsWith('mj:')).k + '|0' : null);
    if (!r) continue;
    const me = E.S, f = me.forks.find(x => x.id === 'gaokao');
    if (!f) continue;
    const k = f.ks.find(x => x.startsWith('mj:'))!, alt = altRun(r.run, f, k);
    expect(alt).not.toBeNull();
    expect(E.S).toBe(me);
    const g = alt.forks.find(x => x.id === 'gaokao' && x.a === f.a && x.t === f.t)!;
    expect(g.k).toBe(k);
    // 换的那个专业：录上了就是它（或者调剂、滑档），岔路口那一行照样写结果
    expect(g.pick).toMatch(/^(学了|报了)/);
    if (alt.flags.uni && !/调剂/.test(g.pick)) expect(alt.flags.major).toBe(k.slice(3));
    ok++;
  }
  expect(ok).toBe(2);
});
