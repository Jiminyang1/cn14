// 有分量的情节要有几种走法（见 AGENTS.md「回响」「不重复」）：连着玩几局，发小、初恋、葬礼不能局局都是那一套。
// · 发小有好几条命运（echoes.ts 的 palFate），不会局局都是「从老家赶回来当伴郎，喝得比你还多」；
// · 初恋重逢散在二三十岁到五六十岁，不是都在 26 岁的同学聚会上；
// · 葬礼一生里同样的半句不写两遍（原来两场丧事都是「火化以后照老家的规矩还是入了棺」「好几次拿起手机」）；
// · 一生里旅行的同一句不写两遍（原来一局读到三遍「最后一天赶上下雨，你们在旅馆里打了一下午的牌」）。
// 不写死哪个种子的人生：只看一批人生里的分布
import { expect, test } from 'vitest';
import { live, seedsOf } from '../tools/calib/crosslib';

const parts = (t: string) => t.replace(/\d+(\.\d+)?/g, '#').split(/(?<=[。！？])/).map(s => s.trim()).filter(s => s.length >= 12);

test('连着玩 20 局：发小、初恋、葬礼、旅行有几种走法，一生里不重样', () => {
  const lives = seedsOf(20, 50021).map(s => live(s));
  const fates = new Set(lives.map(L => L.ppl?.pal?.fate).filter(Boolean));
  expect(fates.size).toBeGreaterThanOrEqual(4);
  const has = (re: RegExp) => lives.filter(L => L.log.some(e => re.test(e.t))).length / lives.length;
  expect(has(/喝得比你还多/)).toBeLessThan(0.35);
  expect(has(/好几次拿起手机/)).toBeLessThan(0.5);
  expect(has(/大概也不记得了/)).toBeLessThan(0.5);
  const met = lives.map(L => L.done.crushMeet).filter((a): a is number => a != null);
  expect(Math.max(...met) - Math.min(...met)).toBeGreaterThanOrEqual(12);
  expect(met.filter(a => a <= 28).length / met.length).toBeLessThan(0.4);
  for (const L of lives) {
    // 葬礼（两场丧事、丧偶）、旅行（约会、旅游、带家人出去玩）：一生里同一个半句只写一回
    for (const ids of [['funeral'], ['dateTrip', 'travel', 'act_trip']]) {
      const seen = new Set<string>();
      for (const e of L.log) if (e.id && ids.includes(e.id)) for (const p of new Set(parts(e.t))) {
        expect(seen.has(p), `种子 ${L.seed} 又写了一遍：${p}`).toBe(false);
        seen.add(p);
      }
    }
  }
});
