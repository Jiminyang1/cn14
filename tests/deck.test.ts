// 这一生的牌（content/deck.ts）：每一生只拿到日常、小事件、行动说法里的一部分，新玩家连着玩，读到的才不总是那几句。
// · 牌不碰随机数，同一个种子永远是同一副牌；
// · 连着玩：进牌的句子（日常、小事件、行动；补的牌不算）没有一句出现在绝大多数人生里，第几局读过的比例守在现在的水平以下；
// · 一局里一句日常不写两遍，自动的人生替你做的行动也一样；补的牌（这个年纪手里的牌用完了才补）不超过一局三四十张
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { cross, mean, seedsOf } from '../tools/calib/crosslib';

test('牌不碰随机数，同一个种子是同一副牌', () => {
  E.newLife(4242);
  const rs = E.S.rs, rs2 = E.S.rs2;
  const keys = Array.from({ length: 400 }, (_, i) => `test.${i}`);
  const a = keys.map(k => E.inHand(k, 0.35));
  expect(E.S.rs).toBe(rs);
  expect(E.S.rs2).toBe(rs2);
  const n = a.filter(Boolean).length / keys.length;
  expect(n).toBeGreaterThan(0.25);
  expect(n).toBeLessThan(0.45);
  const caps = [...E.DECK_EV].map(id => E.evCap(E.EVENTS.find(e => e.id === id)!));
  E.newLife(4243);
  const b = keys.map(k => E.inHand(k, 0.35));
  expect(b).not.toEqual(a); // 换一个种子，换一副牌
  E.newLife(4242);
  expect(keys.map(k => E.inHand(k, 0.35))).toEqual(a);
  expect([...E.DECK_EV].map(id => E.evCap(E.EVENTS.find(e => e.id === id)!))).toEqual(caps);
  for (const id of E.DECK_EV) expect(E.EVENTS.some(e => e.id === id), id).toBe(true); // 表里的事件名都还在
});

// 结构性的句子不进牌（上学、亲人去世、状态变化、回响……），来源是 ev，不在这里查。日常里也有一句是处境触发的、不进牌
const WHITE = ['父母走后的第一个春节'];

test('连着玩 24 局：进牌的句子不出现在绝大多数人生里，读过的比例守住', () => {
  const N = 24, R = cross(seedsOf(N, 70001));
  // 手里的牌（不算补的）：入选概率最高六成多，24 局里按二项分布最多到十几局；到二十局以上就是牌没起作用
  const over = [...R.seen].filter(([s, c]) => {
    const src = R.src.get(s);
    return (src === 'day' || src === 'spare' || src === 'deck' || src === 'act') && c / N > 0.85 && !WHITE.some(w => s.startsWith(w));
  });
  expect(over.map(([s, c]) => `${c}/${N} ${s}`)).toEqual([]);
  // 第 5 局（第 4–6 局平均，少一点运气）、最后 10 局里读过的句子。改之前约 74%、89%，现在约 55–60%、85%；
  // 剩下的大半是结构性的句子和补的牌（缺句子的年纪：见 calib cross 的「补的牌」），内容补上以后这两个数还要往下走
  expect(mean(R.ratios.slice(2, 5))).toBeLessThan(0.7);
  expect(mean(R.ratios.slice(-10))).toBeLessThan(0.9);
  // 一局里同一句日常只写一次（补的牌也是）
  for (const L of R.lives) expect(L.dup, `种子 ${L.seed}`).toEqual([]);
  // 补的牌：一局平均不超过 40 张（现在约 28 张，几乎都在 30 岁以后）
  expect(mean(R.lives.map(l => l.spare.length))).toBeLessThan(40);
}, 30000); // 单跑约 6 秒；整套测试一起跑时机器忙，15 秒会超时（dev/pm 上也是）

test('自动的人生替你做的行动：说法不重复，也不是局局都是那几句', () => {
  const N = 12, R = cross(seedsOf(N, 90001), true);
  for (const L of R.lives) expect(L.dup, `种子 ${L.seed}`).toEqual([]);
  let acts = 0;
  for (const L of R.lives) for (const [, c] of L.lines) if (c === 'act') acts++;
  expect(acts / N).toBeGreaterThan(5); // 自动的人生确实在做行动、写进时间线
  const over = [...R.seen].filter(([s, c]) => R.src.get(s) === 'act' && c / N > 0.85);
  expect(over).toEqual([]);
}, 15000);
