// 高考的志愿表：界面上是冲、稳、保底三行，每一行挑学校、挑专业，右边是几率；提交的那一下是一条输入，能重放；「另一个你」能换一所学校重走
import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as E from '../src/engine';
import { applyInput, replay } from '../src/game/replay';
import { newRun, type RunLog } from '../src/game/runlog';
import { altRun } from '../src/game/altlife';
import { Modal } from '../src/ui/Modal';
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

test('the form has three rows (reach, match, safety), each a school and a major with its odds; submitting it is one input', () => {
  let r: ReturnType<typeof play> = null;
  for (let seed = 7100; !r && seed < 7100 + 89 * 40; seed += 89) r = play(seed, P => benke(P) ? 'x' : null, true);
  expect(r).not.toBeNull();
  const P = E.S.pending as any, c = P.d.ctx;
  const html = renderToStaticMarkup(<Modal />);
  // 三行：冲、稳、保底，每一行两个选择框（学校、专业），不是系统的下拉框
  expect(html).not.toContain('<select');
  for (const g of ['冲', '稳', '保底']) expect(html).toContain(`<span class="gkf-g">${g}</span>`);
  expect((html.match(/class="pick-b"/g) || []).length).toBe(6);
  // 默认填好的那几行：学校名、专业名、录到这个专业的几率（和 Odds.tsx 一样的五个圆点加「约X%」）
  for (const x of c.slots) {
    if (!x.d) continue;
    const u = c.cands[x.d.i], p = E.gkMajors(u, c.score, E.S.home.p).find(m => m.n === x.d.major)!.p;
    expect(html).toContain(E.gkSchoolLabel(u));
    expect(html).toContain(`<span class="pick-v">${x.d.major}</span>`);
    expect(html).toContain(`<span class="odds" aria-label="约${oddsPct(p)}%"><span class="dots">${'●'.repeat(oddsDots(p))}${'○'.repeat(5 - oddsDots(p))}</span><small>约${oddsPct(p)}%</small></span>`);
  }
  // 冲的比稳的没把握，稳的比保底的没把握（学校）
  const [a, b2, s2] = c.slots.map((x: any) => x.d ? c.cands[x.d.i].p : null);
  if (a != null && b2 != null) expect(a).toBeLessThanOrEqual(b2);
  if (b2 != null && s2 != null) expect(b2).toBeLessThanOrEqual(s2 + 1e-9);
  expect(html).toContain('提交志愿');
  expect(html).toContain('复读一年');
  // 第一张上给自动的人生的几所学校（u:0…）不列成按钮
  for (const x of P.d.choices.filter((x: any) => x.k.startsWith('u:'))) expect(html).not.toContain(`<span class="lb">${x.label}</span>`);
  // 提交默认的这张表：一条输入「zy|apply:…」，时间线写填了哪几所、什么专业
  const apps = c.slots.map((x: any) => x.d).filter(Boolean), k = `${E.GK_FORM}|apply:` + JSON.stringify({ apps, adjust: true });
  applyInput({ a: E.S.age, t: E.S.t, type: 'decide', id: 'gaokao', k });
  const line = E.S.log.find((e: any) => e.k === 'choice')!.t;
  expect(line).toMatch(/^高考 —— 填了.+（.+）/);
  for (const a2 of apps) expect(line).toContain(`${c.cands[a2.i].name}（${a2.major}）`);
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
