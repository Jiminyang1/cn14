// 弹窗只在真正的岔路口出现：只剩一项能选的不弹；反复出现的抉择只在要紧的时候问；婚恋上不替玩家拿主意
import { expect, test } from 'vitest';
import * as E from '../src/engine';

function adult(seed = 4242) {
  E.birth(seed);
  const L = E.S;
  L.age = 27; L.auto = false; L.school = null; L.indep = true; L.queue = [];
  L.fam.married = false; L.fam.dating = null; L.cand = null; L.cand2 = null;
  return L;
}
function dating(L: any, years = 3) {
  const p = E.makePartner('friends');
  p.age = L.age; p.metAt = L.age - years; p.love = 65; p.wh = 0;
  L.fam.dating = p;
  return p;
}

test('a decision with only one choice left resolves silently', () => {
  const L = adult();
  const D = E.DEC as any;
  let picked = '';
  D.__one = { build: () => ({ title: '测试', body: '', choices: [{ k: 'a', label: '甲', off: true }, { k: 'b', label: '乙' }] }), apply: (k: string) => { picked = k; return null; } };
  E.openDec('__one');
  delete D.__one;
  expect(L.pending).toBeNull();
  expect(picked).toBe('b');
});

test('marriage: asked the first time, then quiet until something changes; quiet years change nothing', () => {
  const L = adult();
  const p = dating(L);
  E.openDec('marry');
  expect(L.pending?.id).toBe('marry');
  E.resolveDec('marry', L.pending.d, 'wait:think');
  L.age += 2; p.age += 2;
  E.openDec('marry'); // 等了一年半还没想好：追问一回
  E.resolveDec('marry', L.pending.d, 'wait:think');
  L.age += 2; p.age += 2;
  expect(E.DEC.marry.build()).not.toBeNull(); // 这一年照样谈到了结婚的事（离上一问不到三年，不问）
  const before = JSON.stringify(p);
  E.openDec('marry');
  expect(L.pending).toBeNull();          // 没问
  expect(L.fam.dating).toBe(p);           // 也没替你求婚、分手
  expect(JSON.stringify(p)).toBe(before); // 什么都没变
});

test('marriage: waiting for something that never comes asks once more, then quiet again', () => {
  const L = adult();
  const p = dating(L);
  E.openDec('marry');
  E.resolveDec('marry', L.pending.d, 'wait:think');
  L.age += 2; p.age += 2;
  E.openDec('marry');
  expect(L.pending?.id).toBe('marry'); // 说了「还没想好」，一年半以后再问一次
  expect(L.pending.d.body).toContain('又是一年多');
  E.resolveDec('marry', L.pending.d, 'wait:think');
  L.age += 2; p.age += 2;
  E.openDec('marry');
  expect(L.pending).toBeNull(); // 追问过一回，再说等的，三年内不再提
  L.age += 1; p.age += 1;
  E.openDec('marry');
  expect(L.pending?.id).toBe('marry'); // 三年了，又谈到了结婚的事
});

test('marriage: said wait for a house and never bought one: asked again after three years', () => {
  const L = adult();
  L.job = 'clerk';
  const p = dating(L);
  E.openDec('marry');
  E.resolveDec('marry', L.pending.d, 'wait:house');
  L.age += 3; p.age += 3;
  E.openDec('marry');
  expect(L.pending?.id).toBe('marry');
  expect(L.pending.d.body).toContain('房子还是没买上');
  expect(L.pending.d.body).not.toContain('现在房子有了');
});

test('marriage: the thing you waited for happening asks again', () => {
  const L = adult();
  L.job = 'clerk';
  const p = dating(L);
  E.openDec('marry');
  E.resolveDec('marry', L.pending.d, 'wait:house');
  L.age++; p.age++;
  L.house = { city: L.loc.city, p: L.loc.p, v: 1e6, paid: 1e6, at: L.age };
  E.openDec('marry');
  expect(L.pending?.id).toBe('marry');
  expect(L.pending.d.body).toContain('现在房子有了');
});

test('romance: an ordinary person is not pursued for you', () => {
  const L = adult();
  L.flags.romAsk = 1; L.slots = ['work', 'friends']; L.slotPin = [false, false];
  L.loves = [{ name: '甲', sex: 'F', at: 25, how: 'friends', kind: 'love', end: 26 }];
  const c = E.makePartner('friends');
  c.fit = 0.4; c.jk = 'factory'; c.house = false; c.q = 3;
  L.cand = c;
  E.openDec('romance');
  expect(L.pending).toBeNull();
  expect(L.fam.dating).toBeNull();
  expect(L.cand).toBeNull();
});

test('proposing from the actions list: terms are shown, and it goes through the same rules as the popup', () => {
  const L = adult();
  L.job = 'clerk'; L.money = 1e6;
  const p = dating(L);
  expect(E.actState('propose').ok).toBe(true);
  expect(E.ACTS.propose.fx!().some(t => t.startsWith('酒席'))).toBe(true);
  E.doAct('propose');
  expect(L.fam.married).toBe(true);
  expect(L.fam.partner).toBe(p);
  expect(L.log.some(e => e.x && e.t.includes(p.name))).toBe(true);
});

test('buying a house from the actions list: blocked with a reason when the bank says no', () => {
  const L = adult();
  L.job = 'clerk'; L.money = 0; L.house = null; L.debt = 0;
  const st = E.actState('house');
  expect(st.ok).toBe(false);
  expect(st.why).not.toBe('');
  L.money = 5e7;
  expect(E.actState('house').ok).toBe(true);
  E.doAct('house');
  expect(L.house).not.toBeNull();
  expect(L.house.city).toBe(L.loc.city);
});

test('repeated decisions: a job offer is asked at most twice in a life', () => {
  const L = adult();
  L.job = 'clerk';
  let asked = 0;
  for (let a = 26; a <= 50; a += 2) {
    L.age = a; L.pending = null;
    E.openDec('jobhop');
    if (L.pending) { asked++; E.resolveDec('jobhop', L.pending.d, 'stay'); }
    if (L.job !== 'clerk') L.job = 'clerk';
  }
  expect(asked).toBe(2); // 第一次，和过了三十五岁的那一次
});
