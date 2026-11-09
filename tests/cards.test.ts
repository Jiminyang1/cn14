// 「今年」的牌（engine/cards.ts）：自己玩的局里挂在卡片上、不弹窗；做了照常结算；到期没理会的按 ignore / 性格定掉；
// 自动的人生不挂牌。还有「爸妈」那一档（plans/par.ts）：不去点也照常回家，原来手动局不回家、和爸妈越来越远
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { MAIN_SEEDS } from './harness';

/** 自己玩的局：弹窗按自动抉择选，牌一张都不理，推进到 a 岁。看见过的牌记下来 */
function idle(seed: number, a: number, onCard?: (c: E.Card) => void) {
  E.newLife(seed); E.S.auto = false;
  const seen = new Set<string>();
  for (let g = 0; E.S.phase === 'life' && E.S.age < a && g < 100000; g++) {
    if (E.S.pending) { E.resolveDec(E.S.pending.id, E.S.pending.d, E.autoPick(E.S.pending.d)); E.S.pending = null; continue; }
    for (const c of E.S.cards || []) if (!seen.has(c.id + c.at)) { seen.add(c.id + c.at); onCard?.(c); }
    E.tick(0.05);
  }
  return seen;
}

test('cards hang on the card without pausing, and lapse into a decision when ignored', () => {
  let hung = 0, lapsed = 0;
  for (const seed of MAIN_SEEDS.slice(0, 10)) {
    idle(seed, 16, c => {
      hung++;
      expect(E.S.pending).toBe(null); // 不弹窗
      expect(c.until - c.at).toBeGreaterThan(0);
    });
    // 到期的都收掉了：挂着的都还没到期
    for (const c of E.S.cards || []) expect(c.until).toBeGreaterThan(E.S.age * 12 + E.S.month);
    lapsed += Object.keys(E.S.done).filter(k => k.startsWith('dec_kid')).length;
  }
  expect(hung).toBeGreaterThan(5);
  expect(lapsed).toBeGreaterThan(0);
});

test('playing a card resolves it once, and money is checked at that moment', () => {
  for (const seed of MAIN_SEEDS) {
    let got: E.Card | null = null;
    E.newLife(seed); E.S.auto = false;
    for (let g = 0; E.S.phase === 'life' && E.S.age < 16 && g < 100000 && !got; g++) {
      if (E.S.pending) { E.resolveDec(E.S.pending.id, E.S.pending.d, E.autoPick(E.S.pending.d)); E.S.pending = null; continue; }
      got = E.cardsOpen()[0] || null;
      if (!got) E.tick(0.05);
    }
    if (!got) continue;
    const k = got.d.choices.find(c => !c.off)!.k, n0 = E.S.log.length;
    expect(E.playCard(got.id, k)).toBe(true);
    expect(E.S.log.length).toBeGreaterThan(n0);
    expect(E.cardsOpen().some(c => c.id === got!.id)).toBe(false);
    expect(E.playCard(got.id, k)).toBe(false); // 做过了
    // 要花钱的项，钱不够做不了
    const c: E.Card = { id: got.id, d: { ...got.d, choices: [{ k: 'x', label: 'x', cost: 1e12 }] }, at: 0, until: 1e9 };
    expect(E.cardWhy(c, 'x')).toBe('手头的钱不够');
    return;
  }
  throw new Error('没有一局挂出过牌');
});

test('auto lives never hang cards', () => {
  for (const seed of MAIN_SEEDS.slice(0, 5)) {
    E.newLife(seed); E.S.auto = true;
    for (let g = 0; E.S.phase === 'life' && E.S.age < 40 && g < 100000; g++) {
      if (E.S.pending) { E.resolveDec(E.S.pending.id, E.S.pending.d, E.autoPick(E.S.pending.d)); E.S.pending = null; continue; }
      E.tick(0.1);
      expect(E.S.cards?.length || 0).toBe(0);
    }
  }
});

test('the parents setting visits home without the player clicking anything', () => {
  let far = 0, visited = 0;
  for (const seed of MAIN_SEEDS) {
    idle(seed, 40);
    if (E.S.phase !== 'life' || !E.anyParent() || !E.farFromParents()) continue;
    far++;
    if (E.S.actAt?.visit != null && E.S.age - E.S.actAt.visit <= 1) visited++;
    expect(E.planOf('par')).toBe('ny');
  }
  expect(far).toBeGreaterThan(0);
  expect(visited).toBe(far);
});
