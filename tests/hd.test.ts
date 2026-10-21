// 高清的家（ui/pixel/hd）：一生里每一年的「家」都画得出来，白天、黄昏、夜里都不出错，画面上真有东西
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { viewOf } from '../src/ui/pixel/world';
import { Buf, drawHD, hasHD } from '../src/ui/pixel/hd';

test('HD home renders for every year of several lives, at every time of day', () => {
  let drawn = 0;
  const kinds = new Set<string>();
  for (const seed of [11, 2024, 31337, 777, 90210, 5]) {
    E.birth(seed, { headless: true });
    const L = E.S;
    while (L.phase === 'life') {
      E.runHeadlessYear();
      if (L.phase !== 'life') break;
      const v = viewOf(L);
      if (!hasHD(v.home)) continue;
      kinds.add(v.home);
      for (const mode of ['day', 'dusk', 'night'] as const) {
        const b = drawHD(new Buf(), v, 37.5, 3, mode);
        let lit = 0;
        for (let i = 0; i < b.d.length; i += 97) if (b.d[i] >>> 24) lit++;
        expect(lit).toBeGreaterThan(300); // 每个格子都画上了
      }
      drawn++;
    }
  }
  expect(drawn).toBeGreaterThan(100);
  expect(kinds.size).toBeGreaterThan(1);
});
