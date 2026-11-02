// 结局页：按分量排（离世那一幕 → 小传 → 3–5 个岔路口 → 标签 → 其余），小传里写进这一生最少见的事，发小的交情前后说法一致
import { expect, test, vi } from 'vitest';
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
    expect(n).toBeGreaterThanOrEqual(3);
    expect(n).toBeLessThanOrEqual(5);
  }
});

test('the story mentions the rarest moments, and the childhood friend reads the same everywhere', () => {
  const L = finish(222);
  const story = E.lifeStory(L).join('');
  for (const m of E.storyMoments(L)) expect(story).toContain(m.t);
  expect(E.storyMoments(L).length).toBeGreaterThanOrEqual(2);
  for (const seed of [222, 77, 919, 1010, 2027, 11, 31337, 3333]) {
    const L = finish(seed), p = L.ppl?.pal;
    if (!p) continue;
    const story = E.lifeStory(L).join(''), gone = L.log.find(e => e.id === 'palGone');
    // 时间线上写「做了几十年的朋友」，小传就不能写「渐渐走远了」
    if (gone?.t.includes('年的朋友')) expect(story).not.toContain('渐渐走远了');
    if (story.includes('渐渐走远了')) expect(E.lifeTags(L).map(t => t.k)).not.toContain('pal');
  }
});
