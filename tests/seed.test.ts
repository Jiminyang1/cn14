// 种子从哪来（game/seed.ts）：档案号能还原出种子、抄错了认得出来；今日人生同一天同一个婴儿；
// 首页上的婴儿预览和真的出生一模一样，而且不碰当前这一生；同一个种子开很多局，局 ID 不重复
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { newRun, seedOfRunId } from '../src/game/runlog';
import { babyOf, dayKey, daySeed, fileCode, fileNoOf, seedOfFileNo } from '../src/game/seed';
import { fileNo } from '../src/ui/util';

function lcg(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
const r = lcg(20261102);
const SEEDS = [0, 1, -1, 2 ** 31 - 1, -(2 ** 31), 123456789, ...Array.from({ length: 2000 }, () => Math.floor(r() * 2 ** 32) | 0)];

test('a file number gives back its seed, in any spacing or full-width digits', () => {
  for (const s of SEEDS) {
    const no = fileNoOf(s);
    expect(no).toMatch(/^\d{4}-\d{4}-\d{3}$/);
    expect(seedOfFileNo(no)).toBe(s);
    expect(seedOfFileNo(no.replace(/-/g, ''))).toBe(s);
    expect(seedOfFileNo(' ' + no.replace(/-/g, ' ') + ' ')).toBe(s);
    expect(seedOfFileNo(no.replace(/\d/g, d => String.fromCharCode(d.charCodeAt(0) + 0xFEE0)))).toBe(s);
  }
});

test('a mistyped file number is rejected instead of becoming another baby', () => {
  for (const s of SEEDS.slice(0, 300)) {
    const c = fileCode(s);
    for (let i = 0; i < c.length; i++) {
      for (let d = 0; d < 10; d++) if (String(d) !== c[i]) expect(seedOfFileNo(c.slice(0, i) + d + c.slice(i + 1))).toBeNull(); // 抄错一位
      if (i + 1 < c.length && c[i] !== c[i + 1]) expect(seedOfFileNo(c.slice(0, i) + c[i + 1] + c[i] + c.slice(i + 2))).toBeNull(); // 相邻两位颠倒
    }
  }
  for (const bad of ['', '2026', '0412-7839', '2026-' + fileNoOf(42), fileCode(42) + '1', fileCode(42).slice(1)]) expect(seedOfFileNo(bad)).toBeNull();
  for (let d = 0; d < 10; d++) expect(seedOfFileNo('9999999999' + d)).toBeNull(); // 超过 32 位
});

test('the file number shown on the forms is the seed of that life', () => {
  for (const s of SEEDS.slice(0, 20)) {
    E.birth(s, { headless: true });
    expect(seedOfFileNo(fileNo(E.S))).toBe(s);
  }
});

test('today\'s seed is the same all day and different from day to day', () => {
  expect(dayKey(new Date(2026, 10, 2, 0, 0, 1))).toBe('2026-11-02');
  expect(dayKey(new Date(2026, 10, 2, 23, 59, 59))).toBe('2026-11-02');
  expect(dayKey(new Date(2027, 0, 1, 0, 0, 0))).toBe('2027-01-01');
  // 所有人（任何浏览器）同一天算出同一个数
  expect(daySeed('2026-11-02')).toBe(-1971423793);
  const seen = new Set<number>();
  for (let i = 0; i < 3650; i++) seen.add(daySeed(dayKey(new Date(2026, 0, 1 + i, 12))));
  expect(seen.size).toBe(3650);
});

test('the baby preview matches the real birth and leaves the current life alone', () => {
  E.setS(null);
  expect(babyOf(7).name).toBeTruthy();
  expect(E.S).toBeNull();
  for (const s of SEEDS.slice(0, 12)) {
    E.newLife((s ^ 0x1234) | 0);
    for (let i = 0; i < 3; i++) E.runHeadlessYear(); // 过了几年的一生
    const keep = E.S, before = JSON.stringify(keep);
    const b = babyOf(s);
    expect(E.S).toBe(keep);
    expect(JSON.stringify(E.S)).toBe(before);
    E.newLife(s);
    expect(b).toEqual({ name: E.S.name, sex: E.S.sex, place: E.placeName(), rural: E.S.rural, q: E.S.q });
  }
});

test('several runs of the same seed get different run ids that still carry the seed', () => {
  for (const seed of [42, -5, daySeed('2026-11-02')]) {
    const ids = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const run = newRun(seed, 'test', id => ids.has(id));
      expect(ids.has(run.id)).toBe(false);
      ids.add(run.id);
      expect(seedOfRunId(run.id)).toBe(seed);
      expect(run.id).toMatch(/^[0-9a-z-]{6,40}$/); // 开发服务器写日志时认的局 ID（tools/vite-runlog.ts）
    }
  }
});
