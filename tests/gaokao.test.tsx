// 高考的志愿表：冲、稳、保三行，每一行只能挑自己那一档的两三所学校、这所学校的六七个专业，右边是几率；提交的那一下是一条输入，能重放；「另一个你」能换一种填法重走
import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as E from '../src/engine';
import { applyInput, replay } from '../src/game/replay';
import { newRun, type RunLog } from '../src/game/runlog';
import { altRun } from '../src/game/altlife';
import { Modal } from '../src/ui/Modal';
import { game, unsure } from '../src/game/controller';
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

test('the form has three rows (reach, match, safety), each picking only from its own two or three schools, with the odds; submitting it is one input', () => {
  let r: ReturnType<typeof play> = null;
  for (let seed = 7100; !r && seed < 7100 + 89 * 40; seed += 89) r = play(seed, P => benke(P) ? 'x' : null, true);
  expect(r).not.toBeNull();
  const P = E.S.pending as any, c = P.d.ctx;
  const html = renderToStaticMarkup(<Modal />);
  // 三行：冲、稳、保底，每一行两个选择框（学校、专业），不是系统的下拉框
  expect(html).not.toContain('<select');
  for (const g of ['冲', '稳', '保底']) expect(html).toContain(`<span class="gkf-g">${g}</span>`);
  expect((html.match(/class="pick-b"/g) || []).length).toBe(6);
  // 默认填好的那几行：在自己那一档里，学校名、专业名、录到这个专业的几率（和 Odds.tsx 一样的五个圆点加「约X%」）
  c.d.forEach((x: any, j: number) => {
    if (!x) return;
    expect(c.slots[j]).toContain(x.i);
    const u = c.us[x.i], p = E.gkMajors(u, c.score, c.hi, c.order, c.want).find((m: any) => m.n === x.major)!.p;
    expect(html).toContain(`<span class="pick-v">${E.gkSchoolLabel(u)}</span>`);
    expect(html).toContain(`<span class="pick-v">${x.major}</span>`);
    expect(html).toContain(`<span class="odds" aria-label="约${oddsPct(p)}%"><span class="dots">${'●'.repeat(oddsDots(p))}${'○'.repeat(5 - oddsDots(p))}</span><small>约${oddsPct(p)}%</small></span>`);
  });
  expect(html).toContain('服从专业调剂');
  expect(html).toContain('提交志愿');
  expect(html).toContain('复读一年');
  // 几种有代表性的填法（留给自动的人生和结局）不列成按钮
  for (const x of P.d.choices.filter((x: any) => x.k.includes(':'))) expect(html).not.toContain(`<span class="lb">${x.label}</span>`);
  // 提交默认的这张表：一条输入「冲;稳;保」，时间线写每一行填了哪所、什么专业
  applyInput({ a: E.S.age, t: E.S.t, type: 'decide', id: 'gaokao', k: E.gkKey(c.d) });
  expect(E.S.log.find((e: any) => e.k === 'choice')!.t).toBe(`高考 —— ${E.gkRowsLabel(c.us, c.d)}`);
});

test('after a decision whose outcome was not known, the sheet turns to its result, with the note, and waits for 继续', () => {
  let r: ReturnType<typeof play> = null;
  for (let seed = 7100; !r && seed < 7100 + 89 * 40; seed += 89) r = play(seed, P => benke(P) ? 'x' : null, true);
  const P = E.S.pending as any, c = P.d.ctx;
  // 只有选的时候还不知道结果的才翻到结果页：志愿表、带几率的那几项要翻，复读、不读了不翻
  expect(unsure(P.d, E.gkKey(c.d))).toBe(true);
  expect(unsure(P.d, P.d.choices.find((x: any) => x.k.includes(':')).k)).toBe(true);
  expect(unsure(P.d, 'redo')).toBe(false);
  expect(unsure(P.d, 'work')).toBe(false);
  expect(unsure({ title: '', body: '', choices: [{ k: 'ask', label: '', p: 0.6 }, { k: 'friend', label: '' }] }, 'friend')).toBe(false);
  expect(unsure({ title: '', body: '', choices: [{ k: 'ask', label: '', p: 0.6 }, { k: 'friend', label: '' }] }, 'ask')).toBe(true);
  applyInput({ a: E.S.age, t: E.S.t, type: 'decide', id: 'gaokao', k: E.gkKey(c.d) });
  const es = [{ a: E.S.age, t: '考济南的一所省属重点大学，差了几分，没上线。', k: 'bad', f: '2026年考研报名343万人' }] as E.LogEntry[];
  game.result = { id: 'gaokao', title: '高考', es, scene: P };
  try {
    const html = renderToStaticMarkup(<Modal />);
    expect(html).toContain('<span class="k">结果</span>');
    expect(html).toContain('<p class="res-bad">考济南的一所省属重点大学，差了几分，没上线。</p>');
    expect(html).toContain('<b>附注</b>2026年考研报名343万人');
    expect(html).toContain('<span class="lb">继续</span>');
    expect(html).not.toContain('提交志愿');
  } finally { game.result = null; }
});

test('reach, match and safety each hold two or three schools picked by the score: match is the best you can likely get, reach is better, safety is surer and worse', () => {
  let n = 0, st = 0, sa = 0, ru = 0;
  for (let i = 0; i < 24; i++) {
    E.newLife(4100 + i * 53);
    const hp = E.S.home.p, L = E.gkLines(hp);
    for (const score of [Math.round(L.zhuanke + (L.benke - L.zhuanke) * 0.3), Math.round((L.zhuanke + L.benke) / 2), L.benke - 15, L.benke + 5, Math.round((L.benke + L.special) / 2), L.special + 30]) {
      const hi = score >= (L.benke + L.special) / 2, order = E.majorOrder();
      const sh = E.gkSheet(score, hp, E.gkPool(hp, score), order, hi, 6), [R, S, B] = sh.slots;
      n++; if (S.length) st++; if (B.length) sa++; if (R.length) ru++;
      // 每一档最多三所，三档合起来不重复，同一种学校、同一座城市只出现一次
      for (const x of sh.slots) expect(x.length).toBeLessThanOrEqual(3);
      expect(new Set([...R, ...S, ...B]).size).toBe(sh.us.length);
      const ls = sh.us.map(E.gkSchoolLabel);
      expect(new Set(ls).size).toBe(ls.length);
      // 冲的不到七成把握，保的九成以上
      for (const i2 of R) expect(sh.us[i2].p).toBeLessThan(0.7);
      for (const i2 of B) expect(sh.us[i2].p).toBeGreaterThanOrEqual(0.9);
      // 每所学校六七个专业；默认填的每一行都在自己那一档里
      for (const u of sh.us) expect(E.gkMajors(u, score, hi, order, sh.want).length).toBeLessThanOrEqual(8);
      if (sh.d) sh.d.forEach((x, j) => { if (x) expect(sh.slots[j]).toContain(x.i); });
    }
  }
  expect(st / n).toBeGreaterThan(0.95);
  expect(sa / n).toBeGreaterThan(0.9);
  expect(ru / n).toBeGreaterThan(0.6);
});

test('a form filled in yourself, not in the sheet and not taking an adjustment, replays to the same life; the paths not taken are the sheet', () => {
  let n = 0;
  for (let seed = 8100; n < 2 && seed < 8100 + 89 * 60; seed += 89) {
    // 只填保那一行、它最热门的专业，不服从调剂
    const r = play(seed, P => {
      if (!benke(P)) return null;
      const c = P.d.ctx, i = c.slots[2][0];
      if (i == null) return null;
      return E.gkKey([null, null, { i, major: E.gkMajors(c.us[i], c.score, c.hi, c.order)[0].n }], false);
    });
    if (!r) continue;
    const me = E.S, before = stable(me);
    expect(stable(replay(r.run))).toBe(before);
    const f = me.forks.find(x => x.id === 'gaokao')!;
    expect(f.k).toMatch(/^;;\d+:.+\|x$/);
    expect(f.alt.length).toBeGreaterThan(0);
    n++;
  }
  expect(n).toBe(2);
});

test('another you can fill the form another way at the gaokao', () => {
  let ok = 0;
  for (let seed = 9100; ok < 2 && seed < 9100 + 89 * 60; seed += 89) {
    const r = play(seed, P => benke(P) ? P.d.choices.find((c: any) => c.k.includes(':')).k : null);
    if (!r) continue;
    const me = E.S, f = me.forks.find(x => x.id === 'gaokao');
    if (!f) continue;
    const k = f.ks.find(x => x.includes(':'));
    if (!k) continue;
    const alt = altRun(r.run, f, k);
    expect(alt).not.toBeNull();
    expect(E.S).toBe(me);
    const g = alt.forks.find(x => x.id === 'gaokao' && x.a === f.a && x.t === f.t)!;
    expect(g.k).toBe(k);
    expect(g.pick).toMatch(/^(学了|报了)/);
    ok++;
  }
  expect(ok).toBe(2);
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

test('when the reach row misses and a later row takes you, the timeline says so; not taking an adjustment can get you rejected', () => {
  let ok = 0, rej = 0;
  for (let seed = 6100; (ok < 2 || rej < 1) && seed < 6100 + 71 * 200; seed += 71) {
    let first = '', mode = 0;
    // 冲那一行填最没把握的那所，稳、保照默认；每隔一局，冲那一行报它最热门的专业、不服从调剂
    toGk(seed, (P, n) => {
      const c = P.d.ctx;
      if (n || !c.d || !c.slots[0].length) return null;
      const i = c.slots[0][c.slots[0].length - 1];
      first = c.us[i].name; mode = seed % 2;
      const ms = E.gkMajors(c.us[i], c.score, c.hi, c.order);
      return E.gkKey([{ i, major: mode ? ms[0].n : ms[ms.length - 1].n }, c.d[1], c.d[2]], !mode);
    }, 20);
    if (!first) continue;
    const u = E.S.flags.uni;
    if (!mode && u && u.name !== first) { expect(E.S.log.some((e: any) => e.id === 'dec_gaokao' && /^冲的.+没够上，被.+录取/.test(e.t))).toBe(true); ok++; }
    if (mode && E.S.log.some((e: any) => e.id === 'dec_gaokao' && /被退档了/.test(e.t))) rej++;
  }
  expect(ok).toBeGreaterThanOrEqual(2);
  expect(rej).toBeGreaterThan(0);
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
