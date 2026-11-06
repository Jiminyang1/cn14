// 结局页：按分量排（离世那一幕 → 小传 → 3–5 个岔路口 → 标签 → 其余），小传里写进这一生最少见的事，发小的交情前后说法一致
import { expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import * as E from '../src/engine';
import { End } from '../src/ui/End';

// 证件夹用 useSyncExternalStore，没法在服务端渲染；这里只看结局页本身
vi.mock('../src/ui/Docs', () => ({ DocFolder: () => null, DocTimeline: () => null }));

function finish(seed: number) {
  E.newLife(seed);
  const L = E.S;
  L.auto = false;
  for (let g = 0; L.phase === 'life' && g < 200000; g++) {
    const P = L.pending;
    if (P && P.type === 'dec') E.resolveDec(P.id, P.d, E.autoPick(P.d));
    else if (P) L.pending = null;
    else E.tick(0.37);
  }
  return L;
}

test('the end page leads with the death scene, then the story, the key forks and the tags', () => {
  for (const seed of [222, 77, 919, 1010, 2027]) {
    const L = finish(seed);
    const html = renderToStaticMarkup(<End />);
    const scene = E.deathText(L);
    expect(scene.length).toBeGreaterThan(20);
    const at = (s: string) => html.indexOf(s);
    expect(at(scene)).toBeGreaterThan(0);
    expect(at(scene)).toBeLessThan(at('生平'));
    expect(at('生平')).toBeLessThan(at('岔路口'));
    if (E.lifeTags(L).length) expect(at('岔路口')).toBeLessThan(at('人生标签'));
    expect(at('人生标签') < 0 || at('人生标签') < at('人生大事')).toBe(true);
    const n = (html.match(/class="fk-h"/g) || []).length;
    expect(n).toBe(E.keyForks(L).length);
    // 表头说清楚：走过几个、列的是改变走向最多的几个（不是「5 / 走过 15」）
    if (E.forksOf(L).length > n) expect(html).toContain(E.forkCount(E.forksOf(L).length, n));
    expect(n).toBeGreaterThanOrEqual(3);
    expect(n).toBeLessThanOrEqual(5);
  }
});

test('the story mentions the rarest moments, and the childhood friend reads the same everywhere', () => {
  // 找一局有两件以上少见的事的（规则变了以后具体哪个种子会变，所以从一批里找）
  const L = [222, 77, 919, 1010, 2027, 11].map(finish).find(X => E.storyMoments(X).length >= 2);
  expect(L).toBeTruthy();
  const story = E.lifeStory(L).join('');
  for (const m of E.storyMoments(L)) expect(story).toContain(m.t);
  for (const seed of [222, 77, 919, 1010, 2027, 11, 31337, 3333]) {
    const L = finish(seed), p = L.ppl?.pal;
    if (!p) continue;
    const story = E.lifeStory(L).join(''), gone = L.log.find(e => e.id === 'palGone');
    // 时间线上写「做了几十年的朋友」，小传就不能写「渐渐走远了」
    if (gone?.t.includes('年的朋友')) expect(story).not.toContain('渐渐走远了');
    if (story.includes('渐渐走远了')) expect(E.lifeTags(L).map(t => t.k)).not.toContain('pal');
  }
});

// 晚年立的遗嘱，你走以后怎么样了：只从走完时的状态推（谁还在、亲疏），同样的状态总是同一句；写在离世那一幕下面
test('the will is settled after you die, from the state alone', () => {
  const L = finish(919);
  const kid = (name: string, sex: 'M' | 'F', close: number, alive = true) => ({ name, sex, close, alive, age: 50, bornAt: 30 }) as unknown as E.Kid;
  L.house = L.house || { city: '成都', p: '四川', v: 2e6, paid: 2e6, at: 40 };
  L.fam.kids = [kid('大军', 'M', 80), kid('小芳', 'F', 40)];
  L.fam.married = false;
  const say = (will: object) => { (L as { late?: object }).late = { will }; return E.willAfter(L); };
  expect(say({ k: 'son', at: 76, to: '大军', by: '小芳' })).toBe('房子按遗嘱归了大军。葬礼上，小芳和大军站在灵堂两头。');
  expect(say({ k: 'equal', at: 76 })).toContain('大军和小芳一人一份');
  // 没立遗嘱、孩子们和你的亲疏差得多：谈不拢
  expect(say({ k: 'none', at: 76 })).toContain('打了一年多官司');
  L.fam.kids[1].close = 75;
  expect(say({ k: 'none', at: 76 })).toContain('商量着把房子卖了');
  // 写的那个孩子走在了你前面
  L.fam.kids[0].alive = false;
  expect(say({ k: 'son', at: 76, to: '大军', by: '小芳' })).toContain('走在了你前面');
  // 房子早就不在了：不写
  const h = L.house;
  L.house = null; L.inheritedHomes = [];
  expect(say({ k: 'equal', at: 76 })).toBeNull();
  L.house = h; L.fam.kids[0].alive = true;
  const line = say({ k: 'equal', at: 76 }), html = renderToStaticMarkup(<End />);
  expect(html.indexOf(line)).toBeGreaterThan(html.indexOf(E.deathText(L)));
  expect(html.indexOf(line)).toBeLessThan(html.indexOf('生平'));
});

// 离世那一幕、回响只引用这一生真有过的事：发小的约定按记下的那一种说（原来不管约没约过，都是「约好要和你考同一所高中的人」）；
// 引用当年的抉择用自己的话说，不把按钮上的字塞进引号（「最后选了『读普通高中，三年后考大学』」）
test('the farewell and the echoes only cite what really happened', () => {
  const lives = [222, 77, 919, 1010, 2027, 11, 31337, 3333].map(finish);
  for (const L of lives) {
    for (const f of L.forks || []) for (const e of L.log) expect(e.t, e.t).not.toContain(`「${f.pick}」`);
    const v = L.ppl?.pal?.vow, d = E.deathText(L);
    if (d.includes('同一所高中')) expect(v).toBe('gao');
    if (d.includes('秘密基地')) expect(v).toBe('base');
  }
  // 发小前几年先走了：最后惦记的是 Ta，按小时候的那个约定说（两种说法按种子挑，从一批里找说到「在那边等你」的）
  let waits = 0;
  for (const L of lives.filter(X => X.death.age >= 40 && !['dementia', 'suicide'].includes(X.death.cause))) {
    E.setS(L);
    const at = L.ppl?.pal, done = L.done.palGone;
    for (const vow of ['gao', 'city', 'base', 'wed', 'swap'] as const) {
      L.ppl = { ...L.ppl, pal: { name: '周小满', sex: L.sex, at: 7, close: 90, alive: false, vow } };
      L.done.palGone = L.age - 2;
      const t = E.deathScene(L.death.cause);
      if (vow !== 'gao') expect(t).not.toContain('同一所高中');
      if (t.includes('在那边等你')) { waits++; expect(t).toContain({ gao: '同一所高中', city: '大城市', base: '秘密基地', wed: '拉过钩', swap: '最宝贝的东西' }[vow]); }
    }
    L.ppl.pal = at; L.done.palGone = done;
  }
  expect(waits).toBeGreaterThan(0);
});

// 小传的时刻挑这一生少见的：一半人都遇到的（裁员、去大城市、买房）最多当第三件，前两件留给少见的事
test('common moments never lead the story', () => {
  for (const seed of [77, 222, 919, 1010, 11, 2027, 31337, 3333, 555, 6061, 8008]) {
    const L = finish(seed), ms = E.storyMoments(L);
    const common = ms.filter(m => m.p >= E.STORY_MOMENTS.common);
    expect(common.length).toBeLessThanOrEqual(1);
    if (common.length) expect(ms.length).toBe(3);
    // 卡片只放两件，常见的不上卡片
    expect(E.storyMoments(L, 2).every(m => m.p < E.STORY_MOMENTS.common)).toBe(true);
  }
});

// 小传：回头看从这一生的高点和低点写（不再是四句里挑一句）；空闲时间只在有意思的时候写；没结婚的一生写陪得最久的那个人；
// 做得最久的工作按同一行加起来、退休以后不算；跟着发小去创业不是「自己开了一家店」
test('the story looks back at highs and lows, names the longest companion and the real main job', () => {
  // 回头看只给活过三十岁的（二十出头就走了的一生，没有「最好的那几年」可说）；各局的回头看各不一样
  const backs = new Set<string>();
  let n = 0;
  for (const seed of [222, 77, 919, 1010, 2027, 13, 11, 3333, 8888]) {
    const L = finish(seed), st = E.lifeStory(L), last = st[st.length - 1];
    expect(st.join('')).not.toContain('前后算起来有');
    if (L.death.age < 30) continue;
    expect(last.startsWith('回头看')).toBe(true);
    backs.add(last); n++;
  }
  expect(n).toBeGreaterThanOrEqual(5);
  expect(backs.size).toBe(n);
  // 最难熬的那几年先找有名字的事（分手、亲人走了、离婚、官司、丢了工作……），找不到才说「几岁前后」
  const hard = [...backs].filter(b => b.includes('最难熬的是'));
  expect(hard.filter(b => /最难熬的是\d+岁那年/.test(b)).length).toBeGreaterThan(hard.length / 2);
  // 找一局一辈子没结婚、身边一直有个人的（规则变了以后具体哪个种子会变，所以从一批里找）。三十五岁以前走的，小传不写「一辈子没有结婚」
  // 没领证、在一起到最后的那个人（一辈子没结婚的，或者离了、丧偶以后的），小传要写到 Ta
  let L: E.Life | null = null;
  for (let seed = 12345; seed < 12345 + 1400 && !L; seed += 7) {
    const X = finish(seed);
    if (X.loves?.some(l => l.kind === 'love' && l.wed == null && l.end == null && X.death.age - l.at >= 3)) L = X;
  }
  expect(L).not.toBeNull();
  const st = E.lifeStory(L).join('');
  const pt = L.loves.find(l => l.kind === 'love' && l.wed == null && l.end == null);
  // 没领证的那段感情写成一条线（「……一直到最后」），或者写「一辈子没有结婚」
  if (L.death.age >= 35 && !L.loves.some(l => l.wed != null)) expect(st).toMatch(/一辈子没有结婚|再也没有结婚|一直到最后|一直没有领证/);
  // 小传写在一起最久的那一个（也可能是到最后陪着的那个）
  const yrs = (l: any) => (l.end ?? L.death.age) - l.at;
  const longest = L.loves.filter(l => l.kind === 'love' && l.wed == null).sort((a, b) => yrs(b) - yrs(a))[0];
  expect(st.includes(pt.name) || st.includes(longest.name)).toBe(true);
  // 跟着发小去创业的，不写成「自己开了一家店」
  for (let seed = 8888; seed < 8888 + 600; seed += 7) {
    const M = finish(seed);
    if (M.done.dec_venture == null) continue;
    expect(E.lifeStory(M).join('')).not.toMatch(new RegExp(`${M.done.dec_venture}岁那年，(他|她)自己开了一家店`));
    break;
  }
});

// 结局页在 375 宽的手机上：不换行的东西（岔路口的选项、标签、按钮）都不长；名字再长也能换行；没有写死的宽度
test('the end page fits a 375px phone', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  expect(css).toMatch(/\.end-h \{[^}]*overflow-wrap: anywhere/);
  expect(css).toMatch(/\.fk-road \{[^}]*max-width: 100%/);
  for (const seed of [1010, 222]) {
    finish(seed);
    const html = renderToStaticMarkup(<End />);
    const inner = (re: RegExp) => [...html.matchAll(re)].map(m => m[1].replace(/<[^>]+>/g, ''));
    for (const t of [...inner(/class="fk-road[^"]*"[^>]*>(.*?)<\/(?:button|span)>/g), ...inner(/<h3>(.*?)<\/h3>/g), ...inner(/class="tag[^"]*"[^>]*><b>(.*?)<\/b>/g)])
      expect([...t].length, t).toBeLessThanOrEqual(18);
    expect(html).not.toMatch(/style="[^"]*width:\s*\d{3,}px/);
  }
});

// 小传写这一生最强的那条线：多年的感情分了手又重逢、把孩子送回老家、和发小闹翻到最后、发小早早走了。
// 线里写了的事不再单拎出来当一件「时刻」（发小走了不写两遍）。按故事线的标签跟着这几条线走。无界面的人生跑得快，从一批里找
test('the story follows the strongest thread of the life, and the tags follow it too', () => {
  const got = { reunion: 0, lb: 0, fell: 0, early: 0 };
  for (let i = 0; i < 260; i++) {
    E.birth(50000 + i * 17, { headless: true });
    const L = E.S;
    while (L.phase === 'life') E.runHeadlessYear();
    const st = E.lifeStory(L).join(''), tags = E.lifeTags(L).map(t => t.k), th = E.storyThreads(L);
    expect(th.length).toBeLessThanOrEqual(E.THREADS.n);
    for (const t of th) expect(st).toContain(t.t);
    for (const m of E.storyMoments(L)) for (const t of th) expect(t.covers || []).not.toContain(m.k);
    const p = L.ppl?.pal;
    // 发小早早走了：小传里写一遍（读书后面那一句），「时刻」里不再写一遍
    if (p?.fate === 'early' && !p.alive && L.done.palGone != null) { const m = E.lifeMoments(L).find(x => x.k === 'palEarly'); expect(m && st.includes(m.t), st).toBe(false); expect(st).toContain(p.name); got.early++; }
    if (tags.includes('reunion')) { got.reunion++; if (th.some(t => t.k === 'love')) expect(st).toContain('又走到了一起'); }
    if (th.some(t => t.k === 'lb')) { got.lb++; expect(st).toContain('老家'); expect(tags.some(k => ['lbdad', 'lbmom', 'twolb'].includes(k))).toBe(true); }
    if (p?.fell != null && p.made == null) { got.fell++; expect(tags).toContain('palfell'); expect(st).not.toContain('渐渐走远了'); }
    // 一辈子一份工作：真的只有一段有工资的工作
    if (tags.includes('onejob')) expect(L.jobs.filter(j => E.JOBS[j.job]?.m > 0).length).toBe(1);
  }
  expect(got.reunion).toBeGreaterThan(0);
  expect(got.lb).toBeGreaterThan(0);
  expect(got.fell).toBeGreaterThan(0);
  expect(got.early).toBeGreaterThan(0);
});
