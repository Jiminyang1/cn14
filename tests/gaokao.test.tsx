// 高考的两张单子：界面上先是「去哪读」（几所学校），选了一所换成「读什么」（这所学校的专业）；定下的那一下是一条输入，能重放；「另一个你」能换一所学校重走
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

test('the sheet first asks which school; picking one shows its majors, with filling it in yourself at the end', () => {
  let r: ReturnType<typeof play> = null;
  for (let seed = 7100; !r && seed < 7100 + 89 * 40; seed += 89) r = play(seed, P => benke(P) ? 'x' : null, true);
  expect(r).not.toBeNull();
  const P = E.S.pending as any;
  const html = renderToStaticMarkup(<Modal />);
  const us = P.d.choices.filter((c: any) => c.k.startsWith('u:'));
  for (const c of us) expect(html).toContain(c.label);
  expect(html).not.toContain('读什么');
  // 第一张每所学校右侧：进这所学校的几率
  for (const c of us) expect(html).toContain(`<span class="odds" aria-label="约${oddsPct(c.p)}%"><span class="dots">${'●'.repeat(oddsDots(c.p))}${'○'.repeat(5 - oddsDots(c.p))}</span><small>约${oddsPct(c.p)}%</small></span>`);
  const base = us[0].k, two = renderToStaticMarkup(<GkSchools P={P} photo={null} base={base} back={() => {}} self={() => {}} />);
  expect(two).toContain('读什么');
  for (const o of P.d.ctx.opts[base]) expect(two).toContain(o.label);
  expect(two).toContain('专业服从调剂');
  expect(two).toContain('自己一个个填');
  expect(two).toContain('回去重选');
  expect(two).toContain(P.d.ctx.head[base]);
  // 每个专业右侧：五个圆点（实心 = round(p×5)，至少一个）加「约X%」，和 Odds.tsx 一样
  for (const o of P.d.ctx.opts[base]) {
    const n = oddsDots(o.p), pct = oddsPct(o.p); // 约多少夹在 5%–95% 之间
    expect(two).toContain(`<span class="odds" aria-label="约${pct}%"><span class="dots">${'●'.repeat(n)}${'○'.repeat(5 - n)}</span><small>约${pct}%</small></span>`);
  }
  expect(html).not.toMatch(/<span class="lb">[^<]+<\/span><small>/);
});

test('a school picked on the second sheet, and a form filled in yourself, replay to the same life', () => {
  let n = 0;
  for (let seed = 8100; n < 2 && seed < 8100 + 89 * 60; seed += 89) {
    // 第一局选第一所学校第二张上的最后一行（服从调剂），第二局自己填：第一所学校那一行的志愿表，不服从调剂
    const r = play(seed, P => {
      if (!benke(P)) return null;
      const b = P.d.choices.find((c: any) => c.k.startsWith('u:')).k, opts = P.d.ctx.opts[b];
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

test('another you can go to a different school at the gaokao', () => {
  let ok = 0;
  for (let seed = 9100; ok < 2 && seed < 9100 + 89 * 60; seed += 89) {
    const r = play(seed, P => benke(P) ? P.d.choices.find((c: any) => c.k.startsWith('u:')).k + '|0' : null);
    if (!r) continue;
    const me = E.S, f = me.forks.find(x => x.id === 'gaokao');
    if (!f) continue;
    const k = f.ks.find(x => x.startsWith('u:'))!, alt = altRun(r.run, f, k);
    expect(alt).not.toBeNull();
    expect(E.S).toBe(me);
    const g = alt.forks.find(x => x.id === 'gaokao' && x.a === f.a && x.t === f.t)!;
    expect(g.k).toBe(k);
    // 换的那所学校：录上了多半就是它（也可能落到后面垫着的），岔路口那一行照样写结果
    expect(g.pick).toMatch(/^(学了|报了)/);
    ok++;
  }
  expect(ok).toBe(2);
});

// 第一张要有得选：只够专科、刚过本科线、本科线往上，几乎都有三所以上，同一所学校不列两遍；
// 最没把握的那一所（冲的）多半在本省、邻省（985、211 不论远近）
test('the first sheet has at least three schools in every score band, and the reach school is close to home', () => {
  let n = 0, three = 0, rush = 0, near = 0;
  for (let i = 0; i < 24; i++) {
    E.newLife(4100 + i * 53);
    const hp = E.S.home.p, L = E.gkLines(hp), nb = E.NEAR[hp] || [];
    for (const score of [Math.round(L.zhuanke + (L.benke - L.zhuanke) * 0.3), Math.round((L.zhuanke + L.benke) / 2), L.benke - 15, L.benke + 5, Math.round((L.benke + L.special) / 2)]) {
      const pool = E.gkPool(hp, score), cands = E.gkCandidates(0.5, hp, score, pool), sh = E.gkSheet(score, 0.5, hp, pool, cands, 6);
      const us = sh.choices.filter(c => c.k.startsWith('u:'));
      n++; if (us.length >= 3) three++;
      const names = us.map(c => sh.opts[c.k][0].name);
      expect(new Set(names).size).toBe(us.length);
      const c = us[0];
      if (c && c.p! < 0.6) { const top = cands[sh.opts[c.k][0].apps[0].i]; rush++; if (top.prov === hp || nb.includes(top.prov) || ['985', '211'].includes(top.tier)) near++; }
    }
  }
  expect(three / n).toBeGreaterThan(0.9);
  expect(near / rush).toBeGreaterThan(0.85);
});

/** 跑到高考（别的抉择自动选），高考那一下交给 atGk（n：第几回高考，复读完再考是第 1 回）；返回 null 的照自动抉择选 */
function toGk(seed: number, atGk: (P: any, n: number) => string | null, upTo: number) {
  E.newLife(seed);
  const L = E.S;
  L.auto = false;
  let n = 0;
  for (let g = 0; L.phase === 'life' && g < 200000 && L.age <= upTo; g++) {
    const P = L.pending;
    if (P && P.type === 'dec') {
      const k = (P.id === 'gaokao' ? atGk(P, n++) : null) || E.autoPick(P.d);
      applyInput({ a: L.age, t: L.t, type: 'decide', id: P.id, k });
    } else if (P) L.pending = null;
    else E.tick(0.37);
  }
}

test('when the first choice is missed and a backup school takes you, the timeline says so', () => {
  let ok = 0;
  for (let seed = 6100; ok < 2 && seed < 6100 + 71 * 160; seed += 71) {
    let first = '';
    // 第一张上最没把握的那一所（冲的），专业服从调剂，后面垫着稳的
    toGk(seed, (P, n) => {
      const c = n === 0 && P.d.choices.find((x: any) => x.k.startsWith('u:')), opts = c && P.d.ctx.opts[c.k], o = opts && opts[opts.length - 1];
      if (!o || o.p > 0.6 || o.apps.length < 2) return null;
      first = P.d.ctx.cands[o.apps[0].i].name;
      return `${c.k}|${opts.length - 1}`;
    }, 20);
    const u = E.S.flags.uni;
    if (!first || !u || u.name === first) continue;
    expect(E.S.log.some((e: any) => e.id === 'dec_gaokao' && /^第一志愿.+没够上，被.+录取/.test(e.t))).toBe(true);
    ok++;
  }
  expect(ok).toBe(2);
});

test('the second try after a repeat year says how it compares with last year', () => {
  let ok = 0;
  for (let seed = 7300; ok < 3 && seed < 7300 + 61 * 80; seed += 61) {
    let body = '';
    toGk(seed, (P, n) => { if (n === 0) return P.d.ctx.score >= E.gkLines(E.S.home.p).zhuanke ? 'redo' : null; body = P.d.body; return null; }, 21);
    if (!body) continue;
    expect(body).toMatch(/比去年(多|少)了\d+分|和去年一分不差/);
    const e = E.S.log.find((x: any) => x.id === 'dec_gaokao' && !/^回到高三/.test(x.t))!;
    expect(e.t).toMatch(/^(复读这一年没白熬|复读一年，比去年多考了|复读了一年，分数和去年差不多|复读这一年反而考砸了)/);
    ok++;
  }
  expect(ok).toBe(3);
});
