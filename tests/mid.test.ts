// 人到中年的岔路口（content/mid.ts）、心动少问、第二回借钱读起来不一样、自动抉择不替你选激烈的那一项
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { midMonth } from '../src/engine/content/mid';
import { nowM } from '../src/engine/calendar';

function adult(seed = 4242, age = 45) {
  E.birth(seed);
  const L = E.S;
  L.age = age; L.auto = false; L.school = null; L.indep = true; L.queue = [];
  L.job = 'factory'; L.money = 3e5; L.debt = 0;
  return L;
}
const D = E.DEC as any;
/** 按处境定下的默认：恰好一项权重为 1，别的为 0 */
const defOf = (d: any) => d.choices.filter((c: any) => c.w === 1).map((c: any) => c.k);

test('kid going to college: near / not far / far (and abroad only when the family can pay), a fixed default, and where the kid studies', () => {
  const L = adult();
  const k = E.haveKid0(); k.age = 18; k.bornM = nowM() - 18 * 12 - 1; k.path = '考上了一所不错的本科';
  const d = D.kidcollege.build();
  const ks = d.choices.map((c: any) => c.k);
  expect(ks[0]).toBe('near'); expect(ks).toContain('far'); expect(ks).not.toContain('abroad'); // 三十万存款，送不起出国
  expect(defOf(d)).toHaveLength(1);
  for (const c of d.choices) expect(c.sub).toMatch(/一年/);
  L.money = 2e6;
  const d2 = D.kidcollege.build();
  expect(d2.choices.map((c: any) => c.k)).toContain('abroad');
  D.kidcollege.apply('far', d2.ctx);
  expect(k.go).toBe('far');
  expect(k.gc).toBe(d2.ctx.fc);
  expect(k.gc).not.toBe(L.loc.city);
  expect(D.kidcollege.fork).toBe(true);
  expect(D.kidcollege.quiet()).toBe(true); // 弟弟妹妹考上大学不再问
});

test('changing trade: learning a skill pays off (or not) a year later, through the monthly tick', () => {
  const L = adult();
  const d = D.midjob.build();
  expect(d.choices.map((c: any) => c.k)).toEqual(['learn', 'shop', 'stay']);
  expect(defOf(d)).toHaveLength(1);
  D.midjob.apply('learn', d.ctx);
  expect(L.mid.job.k).toBe('learn');
  const n = L.log.length;
  L.mid.job.due = nowM(); // 一年到了
  midMonth();
  expect(L.mid.job.res).toMatch(/ok|fail/);
  expect(L.log.length).toBeGreaterThan(n);
  if (L.mid.job.res === 'ok') expect(L.job).toBe('skilled');
});

test('a health scare: three ways, nothing to slow down when not working, and a fixed default', () => {
  const L = adult(4242, 50);
  const d = D.midhealth.build();
  expect(d.choices.map((c: any) => c.k)).toEqual(['slow', 'fix', 'keep']);
  expect(defOf(d)).toHaveLength(1);
  L.job = 'seeking';
  expect(D.midhealth.build().choices.map((c: any) => c.k)).toEqual(['fix', 'keep']);
  D.midhealth.apply('fix', d.ctx);
  expect(L.plans.checkup).toBe('yearly');
});

test('romance: not asked while in school or after just saying "only friends", unless it is someone special', () => {
  const L = adult(4242, 20);
  L.job = null; L.school = '本科'; L.fam.married = false; L.fam.dating = null; L.slots = ['study', 'work']; L.slotPin = [false, false];
  const c = E.makePartner('school'); c.fit = 0.6; c.jk = null; c.house = false; c.q = 3;
  L.cand = c;
  E.openDec('romance');
  expect(L.pending).toBeNull();
  const c2 = E.makePartner('school'); c2.fit = 0.85; c2.jk = null; c2.house = false; c2.q = 3;
  L.cand = c2;
  E.openDec('romance');
  expect(L.pending?.id).toBe('romance');
  L.pending = null; L.cand = null;
  // 不读书了，刚说过「只做朋友」：三年里平常的人不问
  L.school = null; L.job = 'clerk'; L.age = 23; L.flags.romNo = 22;
  const c3 = E.makePartner('work'); c3.fit = 0.6; c3.jk = 'clerk'; c3.house = false; c3.q = 3;
  L.cand = c3;
  E.openDec('romance');
  expect(L.pending).toBeNull();
});

test('a sibling asking for money the second time: the sheet picks up from last time', () => {
  const L = adult(4242, 52);
  L.fam.sibs = [{ rel: '姐姐', sex: 'F', age: 56, alive: true }];
  L.flags.sibAsk = [{ rel: '姐姐', k: 'half', amt: 37000, at: 42, why: 'school', back: null }];
  E.openDec('sibloan');
  const d = L.pending.d, all = d.choices.map((x: any) => x.label + x.sub).join('/');
  expect(d.body).toContain('到现在也没提过');
  expect(all).toContain('再借');
  expect(d.body).not.toContain('孩子要上学'); // 事由换了一个
});

test('auto picks: a young parent whose family pays is not left untreated; a carved double grave is not asked again', () => {
  const L = adult(4242, 36);
  const k = E.haveKid0(); k.age = 10;
  L.flags.ill = { k: 'cancer', at: 36, am: 0, mo: 0 } as any;
  const d = D.illness.build(), w = Object.fromEntries(d.choices.map((c: any) => [c.k, c.w]));
  const tot = d.choices.reduce((a: number, c: any) => a + c.w, 0);
  expect(w.none / tot).toBeLessThan(0.01);
  L.flags.ill = null;
  // 老伴走的时候买了双人墓、刻了你的名字：身后事不再问
  const L2 = adult(4242, 82);
  L2.home.kind = 'city'; L2.eth = '汉族';
  L2.fam.married = false; L2.fam.partner = E.makePartner('friends'); L2.fam.partner.alive = false;
  L2.flags.widowed = 78; L2.done.redName = 78;
  E.openDec('grave');
  expect(L2.pending).toBeNull();
  expect(L2.late.grave.k).toBe('pt');
});
