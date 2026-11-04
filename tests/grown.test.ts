// 孩子长大以后（content/grown.ts）：去哪儿读、落在哪儿不再永远是「离家近」，每个孩子一条线，几个孩子各不一样，有分量的三件是抉择
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { midMonth } from '../src/engine/content/mid';
import { nowM } from '../src/engine/calendar';

function parent(seed = 4242, age = 52) {
  E.birth(seed);
  const L = E.S;
  L.age = age; L.auto = false; L.school = null; L.indep = true; L.queue = [];
  L.job = 'clerk'; L.money = 4e5; L.debt = 0;
  return L;
}
/** 一个刚读完大学（快毕业）的孩子 */
function grad(name: string, path = '考上了一所不错的本科') {
  const k = E.haveKid0(); k.name = name; k.age = 22; k.bornM = nowM() - 22 * 12 - 1; k.path = path; k.uni = nowM() + 1;
  return k;
}
const D = E.DEC as any;
const defOf = (d: any) => d.choices.filter((c: any) => c.w === 1).map((c: any) => c.k);

test('grown kids, across many lives: about half leave your city, some go far or abroad, siblings rarely share a life line', () => {
  let n = 0, out = 0, far = 0, pairs = 0, same = 0;
  const lines = new Set<string>();
  for (let i = 0; i < 160; i++) {
    E.birth(70000 + i * 7919, { headless: true });
    const L = E.S as any;
    let g = 0;
    while (L.phase === 'life' && g++ < 130) E.runHeadlessYear();
    const ks = L.fam.kids.filter((k: any) => !k.ex && k.set != null);
    for (const k of ks) {
      n++; lines.add(k.ln);
      if (k.dist !== 'here') out++;
      if (k.dist === 'far' || k.dist === 'abroad') far++;
      expect(k.city).toBeTruthy();
      if (k.dist === 'abroad') expect(k.abroad).toBe(1);
    }
    for (let a = 0; a < ks.length; a++) for (let b = a + 1; b < ks.length; b++) { pairs++; if (ks[a].ln === ks[b].ln) same++; }
  }
  expect(n).toBeGreaterThan(80);
  expect(out / n).toBeGreaterThan(0.35); expect(out / n).toBeLessThan(0.7);
  expect(far / n).toBeGreaterThan(0.08);
  expect(lines.size).toBeGreaterThanOrEqual(6);
  if (pairs >= 10) expect(same / pairs).toBeLessThan(0.35);
});

test('two kids graduating in the same life do not get the same sentence', () => {
  const L = parent();
  const a = grad('甲某'), b = grad('乙某');
  a.ln = b.ln = 'steady'; a.lnS = b.lnS = 0; a.go = b.go = 'near'; b.gc = a.gc = L.loc.city;
  const n = L.log.length;
  midMonth();
  const said = L.log.slice(0, L.log.length - n).map((e: any) => e.t);
  expect(a.set).toBeDefined(); expect(b.set).toBeDefined();
  const ta = said.find((t: string) => t.startsWith('甲某'))!, tb = said.find((t: string) => t.startsWith('乙某'))!;
  expect(ta).toBeTruthy(); expect(tb).toBeTruthy();
  expect(ta.replace('甲某', '')).not.toBe(tb.replace('乙某', ''));
});

test('the three asks: a kid starting a business, a divorced kid coming home, a kid idle at home: one default each, the ask is cleared', () => {
  const L = parent(4242, 58);
  L.house = { city: L.loc.city, p: L.loc.p, v: 1.2e6, paid: 1.2e6, at: 40 } as any;
  const k = grad('丙某'); k.age = 29; k.set = nowM(); k.city = L.loc.city; k.dist = 'here'; k.ln = 'biz'; k.lnS = 2;
  k.ask = 'money';
  const d = D.kidmoney.build();
  expect(defOf(d)).toHaveLength(1);
  for (const c of d.choices.filter((c: any) => c.k !== 'no')) expect(c.p).toBeGreaterThan(0);
  D.kidmoney.apply(defOf(d)[0], d.ctx);
  expect(k.ask).toBeUndefined();
  expect(k.biz).toBeDefined();

  k.ask = 'back'; k.gk = 1; k.div = L.age; k.wedA = L.age - 5;
  const d2 = D.kidback.build();
  expect(d2.choices.map((c: any) => c.k)).toEqual(['in', 'rent', 'no']);
  expect(defOf(d2)).toHaveLength(1);
  D.kidback.apply('in', d2.ctx);
  expect(k.live).toBe(2); expect(k.dist).toBe('here'); expect(k.ask).toBeUndefined();

  k.ask = 'idle'; k.idle = L.age - 3; k.live = 1;
  const d3 = D.kididle.build();
  expect(defOf(d3)).toHaveLength(1);
  D.kididle.apply('let', d3.ctx);
  expect(k.ask).toBeUndefined(); expect(k.idle).toBeDefined();
});

test('a kid you fell out with marries without asking you about the house', () => {
  const L = parent(4242, 60);
  const k = grad('丁某'); k.age = 30; k.set = nowM(); k.city = L.loc.city; k.dist = 'here';
  k.ln = 'feud'; k.lnS = 2; k.lnM = nowM() + 100; k.feud = L.age - 1; k.wed = 1;
  midMonth();
  expect(k.married).toBe(1);
  expect(k.wed).toBe(0);
  expect(D.kidhome.build()).toBeNull();
});
