import { expect, test } from 'vitest';
import * as E from '../src/engine';

// 晚年住在哪、孩子在哪只有一个答案（engine/abode.ts）
// 一个 70 岁的退休老人，住在郑州自己的房子里，老伴在世，两个成了家的孩子：一个在郑州，一个在深圳
function life() {
  E.birth(7000, { headless: true });
  const L = E.S;
  L.age = 70; L.indep = true; L.school = null; L.job = 'retired';
  L.home = E.cityLoc('HA', '周口'); L.loc = E.cityLoc('HA', '郑州');
  L.flags = {}; L.house = { city: '郑州', p: 'HA', v: 800000, paid: 800000, at: 40 };
  const kid = (name: string, city: string, bornAt: number) => ({ name, sex: 'F' as const, bornAt, bornM: bornAt * 12, age: 70 - bornAt, alive: true, married: 28, city, close: 70 });
  L.fam.kids = [kid('甲', '深圳', 28), kid('乙', '郑州', 32)];
  return L;
}

test('moving in with a child prefers the one in the same city, and that child is then the one you live with', () => {
  const L = life();
  expect(E.abode()).not.toBe('kid');
  expect(E.whereKid(L.fam.kids[0])).toBe('far');
  const h = E.moveInKid();
  expect(h?.name).toBe('乙');
  expect(E.abode()).toBe('kid');
  expect(E.hostKid()).toBe(h);
  expect(E.whereKid(h)).toBe('with');
  expect(L.loc.city).toBe('郑州');
  expect(E.grownAt('far').map(k => k.name)).toEqual(['甲']);
});

test('living with a child in another city means moving there', () => {
  const L = life();
  L.fam.kids[1].alive = false;
  const h = E.moveInKid();
  expect(h?.name).toBe('甲');
  expect(L.loc.city).toBe('深圳');
  expect(E.whereKid(h)).toBe('with');
});

test('a child abroad or without a household of their own is nobody to move in with', () => {
  const L = life();
  L.fam.kids[0].abroad = 1; L.fam.kids[0].city = '伦敦';
  L.fam.kids[1].married = undefined; L.fam.kids[1].age = 24;
  expect(E.pickHost()).toBeNull();
  expect(E.whereKid(L.fam.kids[0])).toBe('abroad');
});

test('asking where a child lives does not change anything', () => {
  const L = life();
  const k = L.fam.kids[0];
  k.city = undefined;
  const c = E.kidCity(k), rs = L.rs;
  expect(E.kidCity(k)).toBe(c);
  expect(k.city).toBeUndefined();
  expect(L.rs).toBe(rs);
});

// 连着跑几局有界面的人生：住进孩子家以后，你就在那个孩子落脚的城市（去外地带孙辈、临时住着的不记 oldWith，不算），
// 时间线上不会一边住在孩子家，一边「在孩子的朋友圈里看到」
test('in real lives, whoever you live with is where you are', () => {
  let seen = 0;
  for (const seed of [31, 777, 2024, 4242, 9090, 13579, 24680, 50505]) {
    E.newLife(seed);
    const L = E.S;
    L.auto = false;
    let g = 0, n = 0;
    while (L.phase === 'life' && g++ < 200000) {
      const P = L.pending;
      if (P && P.type === 'dec') E.resolveDec(P.id, P.d, E.autoPick(P.d));
      else if (P) L.pending = null;
      else E.tick(0.37);
      const h = E.hostKid();
      if (h && L.flags.oldWith) { seen++; expect(E.kidCity(h)).toBe(L.loc.city); }
      for (const e of L.log.slice(0, L.log.length - n)) if (E.atKid()) expect(e.t).not.toContain('朋友圈里看到');
      n = L.log.length;
    }
  }
  expect(seen).toBeGreaterThan(0);
});
