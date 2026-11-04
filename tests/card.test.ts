// 分享卡片：先排成一串绘制指令再画，所以不用真的 canvas 也能测——从上到下是档案号、名字、生卒、插画、离世那一句、生平、标签、岔路口和另一个你、
// 底下的「14亿分之1」和档案号；字都在卡片里面；画的时候一条指令都不漏
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { applyInput } from '../src/game/replay';
import { newRun, type RunLog } from '../src/game/runlog';
import { altLives } from '../src/game/altlife';
import { fileNoOf } from '../src/game/seed';
import { CARD_W, cardFork, cardInfo, cardLayout, drawCard, lifePix, wrap, type Measure, type Op } from '../src/ui/card';

function play(seed: number): RunLog {
  E.newLife(seed);
  const L = E.S;
  L.auto = false;
  const run = newRun(seed, 'test');
  for (let g = 0; L.phase === 'life' && g < 200000; g++) {
    const P = L.pending, here = { a: L.age, t: L.t };
    if (P && P.type === 'dec') {
      const k = E.autoPick(P.d);
      run.inputs.push({ ...here, type: 'draw', id: P.id, k });
      const inp = { ...here, type: 'decide' as const, id: P.id, k };
      run.inputs.push(inp); applyInput(inp);
    } else if (P) L.pending = null;
    else E.tick(0.37);
  }
  return run;
}
// 量字宽：汉字一个字号宽，半角字母数字六成
const measure: Measure = (t, font) => { const px = +(font.match(/(\d+)px/)?.[1] || 16); return [...t].reduce((w, ch) => w + (ch.charCodeAt(0) < 128 ? 0.6 : 1) * px, 0); };
const texts = (ops: Op[], role: string) => ops.filter((o): o is Extract<Op, { k: 'text' }> => o.k === 'text' && o.role === role);

test('the share card reads top to bottom like the file, and everything fits on it', () => {
  for (const seed of [222, 1010, 11]) {
    const run = play(seed), L = E.S, before = JSON.stringify(L);
    const forks = E.keyForks(L), alts = Object.fromEntries(forks.map((f, n) => [n, altLives(run, f, L, 1)]));
    const info = cardInfo(L, { fork: cardFork(forks, alts), day: '2026-11-02' });
    expect(JSON.stringify(E.S)).toBe(before); // 只读：这一生一位都不变
    expect(info.no).toBe(fileNoOf(L.seed));
    expect(info.died).toContain(`享年${L.death.age}岁`);
    expect(E.deathText(L).startsWith(info.scene.replace(/。$/, ''))).toBe(true);
    expect(info.moments.length).toBeGreaterThan(0);
    expect(info.moments.length).toBeLessThanOrEqual(2);
    expect(info.tags.length).toBeLessThanOrEqual(3);
    for (const t of info.tags) expect(t.rare).toBe(['', '', '少见', '罕见'][t.r]);
    // 最少见的标签排在前面
    expect(info.tags.map(t => t.r)).toEqual(info.tags.map(t => t.r).sort((a, b) => b - a));
    expect(info.fork?.alt?.t).toBeTruthy();
    expect(info.day).toBe('11.02');

    const card = cardLayout(info, measure, lifePix(L.sex, L.death.age));
    expect(card.w).toBe(CARD_W);
    expect(card.h).toBeGreaterThan(1400);
    const top = (role: string) => Math.min(...texts(card.ops, role).map(o => o.y));
    // 一个标签也没拿到的一生也有（标签只给少见的事），那一行就不画
    const order = ['tab', 'name', 'born', 'died', 'scene', 'moment', 'tag', 'fork', 'alt', 'brand'].filter(r => r !== 'tag' || info.tags.length);
    for (const r of order) expect(texts(card.ops, r).length, r).toBeGreaterThan(0);
    for (let i = 1; i < order.length; i++) expect(top(order[i - 1]), `${order[i - 1]} 在 ${order[i]} 上面`).toBeLessThan(top(order[i]));
    // 插画在生卒和离世那一句之间
    const pix = card.ops.find(o => o.k === 'pix');
    expect(pix && pix.k === 'pix' && pix.w === 96 && pix.h === 54).toBe(true);
    expect(top('died')).toBeLessThan(pix.y);
    expect(pix.y).toBeLessThan(top('scene'));
    // 底下一行的档案号、今日人生的章、右上角的「档案封存」
    expect(texts(card.ops, 'no').map(o => o.t).join('')).toContain(info.no);
    expect(card.ops.some(o => o.k === 'stamp' && o.role === 'day' && o.t.includes('11.02'))).toBe(true);
    expect(card.ops.some(o => o.k === 'seal')).toBe(true);
    // 字都在卡片里（标点可以挂在行尾，多出一个字也还在纸上）
    for (const o of card.ops) {
      if (o.k !== 'text') continue;
      const [l, r] = o.align === 'right' ? [o.x - o.w, o.x] : [o.x, o.x + o.w];
      expect(l, o.t).toBeGreaterThanOrEqual(48);
      expect(r, o.t).toBeLessThanOrEqual(CARD_W - 48);
      expect(o.y).toBeLessThan(card.h);
    }
    // 名字不压在右上角的章上
    const name = texts(card.ops, 'name')[0], seal = card.ops.find(o => o.k === 'seal');
    expect(name.x + name.w).toBeLessThan(seal.x - (seal.k === 'seal' ? seal.r : 0));
  }
});

test('a card without forks or rare moments still draws, and drawing replays every instruction', () => {
  E.newLife(5);
  const L = E.S;
  const info = cardInfo(L); // 还活着、没有岔路口：没有离世这一行，没有岔路口这一节
  expect(info.fork).toBeNull();
  const card = cardLayout(info, measure);
  expect(texts(card.ops, 'fork').length).toBe(0);
  expect(texts(card.ops, 'day').length).toBe(0);
  // 假的 canvas：记下画了什么
  const calls: string[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (o, k: string) => k in o ? o[k] : (...a: unknown[]) => { calls.push(k + (k === 'fillText' ? ':' + a[0] : '')); },
    set: (o, k: string, v) => { o[k] = v; return true; },
  });
  drawCard(g as never, card);
  const n = card.ops.filter(o => o.k === 'text').length + card.ops.filter(o => o.k === 'stamp').length + card.ops.filter(o => o.k === 'seal').reduce((t, o) => t + (o.k === 'seal' ? o.lines.length : 0), 0);
  expect(calls.filter(c => c.startsWith('fillText')).length).toBe(n);
  expect(calls).toContain('fillText:' + info.name);
});

test('wrapping keeps closing punctuation off the start of a line and cuts long text with an ellipsis', () => {
  const t = '查出癌症还不到一年，你就走了，走在长沙第一人民医院的病房里。爸妈一直守在床边。白发人送黑发人，他们一下子老了很多。';
  for (const w of [200, 260, 333, 400]) {
    const ls = wrap(t, '500 20px serif', w, measure);
    expect(ls.join('')).toBe(t);
    for (const l of ls.slice(1)) expect('，。、；：？！）」』”’…').not.toContain(l[0]);
  }
  // 数字不拆开
  const n = '75岁，你在自己的床上走了，走得不算痛苦。刘可欣一直握着你的手。75年前，你就是在这里出生的。';
  for (const w of [180, 200, 220, 240, 260, 280]) {
    const ls = wrap(n, '500 20px serif', w, measure);
    for (let i = 1; i < ls.length; i++) expect(/\d$/.test(ls[i - 1]) && /^\d/.test(ls[i]), ls.join('|')).toBe(false);
  }
  const cut = wrap(t, '500 20px serif', 200, measure, 2);
  expect(cut.length).toBe(2);
  expect(cut[1].endsWith('……')).toBe(true);
  expect(measure(cut[1], '500 20px serif')).toBeLessThanOrEqual(200);
});

// 上一轮的样张（「7 / 5年前」）是改 wrap 之前打的包画出来的；这里把每一种宽度都试一遍：数字不拆开、不和后面的单位分开，
// 截断的时候也不会留下半个数（「……刘可欣一直握着你的手。7……」）
test('numbers stay whole and stay with their unit at every width, also when cut', () => {
  const F = '500 20px serif';
  const ts = ['75岁，你在自己的床上走了，走得不算痛苦。刘可欣一直握着你的手，她说你走的时候很安静。75年前，你就是在这里出生的。',
    '93岁那年春天的一个早上，你起床时半边身子突然动不了。2119年4月 · 享年93岁，存款最多时有1327万元。'];
  const unit = /^[\u3400-\u9fff]/;
  for (const t of ts) for (let w = 120; w <= 440; w++) {
    const ls = wrap(t, F, w, measure);
    expect(ls.join('')).toBe(t);
    for (let i = 1; i < ls.length; i++) {
      const tail = /\d$/.test(ls[i - 1]);
      expect(tail && /^\d/.test(ls[i]), `${w}: ${ls.join('|')}`).toBe(false);
      expect(tail && unit.test(ls[i]), `${w}: ${ls.join('|')}`).toBe(false);
    }
    for (const max of [1, 2, 3]) {
      const cut = wrap(t, F, w, measure, max);
      if (cut.length < max || !cut[max - 1].endsWith('……')) continue;
      const kept = cut.join('').replace(/……$/, '');
      // 截下来的是原文的开头，截断的地方不在一个数的中间
      expect(t.startsWith(kept), kept).toBe(true);
      expect(/\d$/.test(kept) && /^\d/.test(t.slice(kept.length)), kept).toBe(false);
    }
  }
});

// 卡片挑哪个岔路口：人人都要过的关口（中考、高考、毕业去向）往后排，然后是分量重的、差得多的、早的；没有「另一个你」的排在最后
test('the card prefers a fork of this life over the ones everyone passes', () => {
  const fk = (id: string, a: number, title: string) => ({ id, a, t: 0, title, pick: '选了的', alt: ['没选的'], ks: ['x'], res: '结果' }) as unknown as E.Fork;
  const alt = (diff: number) => [{ k: 'x', label: '没选的', step: '那一步。', line: `那一步。差了${diff}处。`, diff }];
  const forks = [fk('zhongkao', 15, '中考'), fk('gaokao', 18, '高考'), fk('graduate', 22, '毕业去向'), fk('marry', 27, '结婚')];
  expect(cardFork(forks, { 0: alt(1), 1: alt(3), 2: alt(5), 3: alt(9) })?.title).toBe('结婚');
  // 这一生特有的那个没算出「另一个你」：在人人都过的关口里挑差得最多的
  expect(cardFork(forks, { 0: alt(1), 1: alt(3), 2: alt(5), 3: null })?.title).toBe('毕业去向');
  // 一样重、差得一样多的：早的
  expect(cardFork([fk('gaokao', 18, '高考'), fk('graduate', 22, '毕业去向')], { 0: alt(4), 1: alt(4) })?.title).toBe('高考');
});
