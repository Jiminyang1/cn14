// 几率全游戏一个样子：抉择选项、行动「成了」的几率写在 p 上，画成五个圆点加「约X%」（ui/Odds.tsx）；小字（sub）和行动的效果（fx）里不写概率
import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as E from '../src/engine';
import { Modal } from '../src/ui/Modal';
import { WantOpen } from '../src/ui/Plan';
import { oddsDots, oddsPct } from '../src/ui/Odds';

// 写在字里的概率：百分比、「约六成」「六成可能」、把握、胜算、一半一半……（「工资高一成左右」「收入少一成半」是钱，不是几率）
const PROB = /%|％|约[一二三四五六七八九十]成|[一二三四五六七八九]成(的)?(可能|把握)|把握|可能性|胜算|一半一半|几率|概率|成功率/;
const oddsHtml = (p: number) => {
  const n = oddsDots(p), pct = oddsPct(p);
  return `<span class="odds" aria-label="约${pct}%"><span class="dots">${'●'.repeat(n)}${'○'.repeat(5 - n)}</span><small>约${pct}%</small></span>`;
};

test('no choice or action spells out its odds in words; odds live on p, strictly between 0 and 1', () => {
  const D = E.DEC as Record<string, any>, orig = new Map<string, any>();
  const bad: string[] = [], withP = new Set<string>(), actP = new Set<string>();
  const check = (where: string, text: string, p?: number) => {
    if (PROB.test(text)) bad.push(`${where}：${text}`);
    if (p != null && !(p > 0 && p < 1 && Number.isFinite(p))) bad.push(`${where}：p=${p}`);
  };
  // 每个抉择 build 出来的选项都看一遍（无界面的人生照样 build，只是不弹窗）
  for (const id of Object.keys(D)) {
    const b = D[id].build; orig.set(id, b);
    D[id].build = (...a: any[]) => {
      const d = b(...a);
      for (const c of d?.choices || []) { check(`${id}:${c.k}`, `${c.label}｜${c.sub || ''}`, c.p); if (c.p != null) withP.add(id); }
      return d;
    };
  }
  try {
    for (let i = 0; i < 150; i++) {
      E.birth(31000 + i * 7919, { headless: true });
      const L = E.S;
      for (let g = 0; L.phase === 'life' && g < 130; g++) {
        E.runHeadlessYear();
        if (L.phase !== 'life') break;
        // 这一年行动单上列着的每一项（界面上调用的那几个函数不耗随机数，见 actions.ts）
        for (const k of E.actsShown()) {
          const A = E.ACTS[k], p = A.p ? E.peek(A.p) : undefined;
          check(`act ${k}`, (A.fx?.() || []).join(' / '), p);
          if (p != null) actP.add(k);
        }
      }
    }
  } finally {
    for (const [id, b] of orig) D[id].build = b;
  }
  expect(bad).toEqual([]);
  expect(withP.size).toBeGreaterThan(5);
  expect(actP.size).toBeGreaterThan(0);
});

function worker(seed = 4242) {
  E.birth(seed);
  const L = E.S;
  L.age = 34; L.auto = false; L.school = null; L.indep = true; L.queue = []; L.pending = null;
  L.job = 'clerk'; L.empY = 6; L.jobY = 8; L.money = 2e5;
  return L;
}

test('a decision sheet draws each choice\'s p as the odds dots next to it, and only there', () => {
  const L = worker();
  E.openDec('layofflist');
  expect(L.pending?.id).toBe('layofflist');
  const cs = L.pending.d.choices, html = renderToStaticMarkup(<Modal />);
  expect(cs.filter((c: any) => c.p != null).length).toBeGreaterThan(1);
  for (const c of cs) {
    expect(html).toContain(c.label);
    if (c.sub) expect(c.sub).not.toMatch(PROB);
    if (c.p != null) expect(html).toContain(`<span class="lb">${c.label}</span>${c.sub ? `<small>${c.sub}</small>` : ''}</span>${oddsHtml(c.p)}`);
  }
  // 拿钱走人那一项没有几率：不画
  expect(html.split('class="odds"').length - 1).toBe(cs.filter((c: any) => c.p != null).length);
});

test('an action with odds shows them in its row the same way, and its effects carry no percentage', () => {
  const L = worker();
  L.flags.cert = null;
  expect(E.actState('course').ok).toBe(true);
  const p = E.ACTS.course.p!();
  expect(p).toBeGreaterThan(0); expect(p).toBeLessThan(1);
  const html = renderToStaticMarkup(<WantOpen k="course" said={null} onDone={() => {}} />);
  expect(html).toContain(oddsHtml(p));
  for (const t of E.ACTS.course.fx!()) { expect(html).toContain(t); expect(t).not.toMatch(PROB); }
  // 没有几率的行动不画
  expect(renderToStaticMarkup(<WantOpen k="car" said={null} onDone={() => {}} />)).not.toContain('class="odds"');
});

test('odds dots round down: each full 20% of the written number is one dot, at least one, never all five', () => {
  // 四舍五入的话 50% 是 ●●●○○（像六成）、90% 是五个实心（像必成）
  const cases: [number, number][] = [[0.02, 1], [0.15, 1], [0.2, 1], [0.37, 1], [0.4, 2], [0.5, 2], [0.6, 3], [0.75, 3], [0.8, 4], [0.9, 4], [0.95, 4], [0.99, 4]];
  for (const [p, n] of cases) expect([p, oddsDots(p)]).toEqual([p, n]);
});
