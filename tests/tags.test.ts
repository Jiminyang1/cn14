// 主界面「岔路口」上面那一行标签：活着的时候不先下「没离开过家乡」「带着债走」这种要走完才算数的结论
import { expect, test } from 'vitest';
import * as E from '../src/engine';

test('live tags leave out end-only tags until the life is over', () => {
  let seen = 0;
  for (const seed of [11, 2024, 31337, 777, 90210]) {
    E.birth(seed, { headless: true });
    const L = E.S;
    while (L.phase === 'life') {
      E.runHeadlessYear();
      if (L.phase !== 'life') break;
      const ks = E.liveTags(L).map(t => t.k);
      expect(ks).not.toContain('home');
      expect(ks).not.toContain('debt');
      seen += ks.length;
    }
    expect(E.liveTags(L).map(t => t.k)).toEqual(E.lifeTags(L).map(t => t.k));
  }
  expect(seen).toBeGreaterThan(0);
});

// 稀有度要和实际的出现率对得上（npm run calib -- tags 定的：不到 3% 罕见，3%–12% 少见，其余常见）。
// 这里只跑 400 局，放宽一些：罕见的不超过 5%，少见的在 1%–20%，常见的不少于 8%。
// 少见的下限按 400 局的抽样误差放：出现率 3% 的标签，400 局里抽到 5 局以下的有百分之几（规则一变、一批人生重新洗过，就会碰上）
test('tag rarity matches how often tags actually show up', () => {
  const N = 400, n: Record<string, number> = {};
  for (let i = 0; i < N; i++) {
    E.birth(70000 + i * 13, { headless: true });
    const L = E.S;
    while (L.phase === 'life') E.runHeadlessYear();
    for (const t of E.lifeTags(L)) n[t.k] = (n[t.k] || 0) + 1;
  }
  const off: string[] = [];
  for (const [t] of E.TAGS) {
    const p = (n[t.k] || 0) / N;
    const ok = t.r === 3 ? p <= 0.05 : t.r === 2 ? p >= 0.01 && p <= 0.2 : p >= 0.08;
    if (!ok) off.push(`${t.n} r${t.r} ${(p * 100).toFixed(1)}%`);
  }
  expect(off).toEqual([]);
});

// 补位的标签（反差：富家子弟进了厂、白手起家……）在不够三个标签的时候补，最多补两个；
// 凑够了三个、可全是常见的（一辈子的朋友、送走了老伴、长寿），补一个出身和后来的反差（x）
test('fill-in tags top up lives with fewer than three tags, or with only common ones', () => {
  let filled = 0, plain = 0;
  for (let i = 0; i < 200; i++) {
    E.birth(90000 + i * 11, { headless: true });
    const L = E.S;
    while (L.phase === 'life') E.runHeadlessYear();
    const ts = E.lifeTags(L), base = ts.filter(t => !t.fill), fill = ts.filter(t => t.fill);
    if (base.length >= 3 && base.some(t => t.r > 1)) expect(fill.length).toBe(0);
    if (base.length >= 3 && fill.length) { expect(fill.length).toBe(1); expect(fill[0].x).toBe(1); plain++; }
    expect(fill.length).toBeLessThanOrEqual(2);
    expect(base.length + fill.length).toBeLessThanOrEqual(Math.max(3, base.length + 1));
    // 少见的在前
    for (let j = 1; j < ts.length; j++) expect(ts[j - 1].r).toBeGreaterThanOrEqual(ts[j].r);
    if (fill.length) filled++;
  }
  expect(filled).toBeGreaterThan(0);
  expect(plain).toBeGreaterThan(0);
});
