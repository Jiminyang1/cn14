// 首页：新玩家第一眼只有钩子、出生、今日人生、档案号；过过人生的才看到已封存的档案和更新。
// 从首页出生（今日人生、档案号）：同一个婴儿，每一局的局 ID 都不一样，今日人生记在局日志上
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as E from '../src/engine';
import { game } from '../src/game/controller';
import { babyOf, dayKey, daySeed, fileNoOf } from '../src/game/seed';
import type { PastLife } from '../src/game/storage';
import { CHANGES } from '../src/ui/changes';
import { Home } from '../src/ui/Home';

// 浏览器里的 localStorage、window、document（controller 出生时要用）
function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, clear: () => m.clear() };
}
beforeEach(() => {
  vi.stubGlobal('localStorage', memory());
  vi.stubGlobal('window', { scrollTo() {} });
  vi.stubGlobal('document', { visibilityState: 'visible' });
  vi.stubGlobal('fetch', () => Promise.resolve());
  E.setS(null);
});
afterEach(() => { vi.unstubAllGlobals(); });

const life = (o: Partial<PastLife>): PastLife => ({ name: '刘天佑', place: '山西运城', y0: 2026, y1: 2100, age: 74, cause: '心脏病', line: '在运城开了半辈子出租车', tags: [], ...o });

test('a new player sees the hook, birth, today\'s life and the file number entry, and nothing else up front', () => {
  const html = renderToStaticMarkup(<Home />);
  for (const t of ['14亿分之', '出生', '今日人生', '档案号', '随机出生在中国的某个角落']) expect(html).toContain(t);
  expect(html).toContain(babyOf(daySeed(dayKey())).name);
  expect(html).not.toContain('已封存的档案');
  expect(html).not.toContain(CHANGES[0].items[0]);
  expect(html).not.toContain('分钟');
  // 数据出处只在附页「数据从哪来」里
  expect(html.indexOf('国家统计局')).toBeGreaterThan(html.indexOf('数据从哪来'));
  expect(E.S).toBeNull();
});

test('a returning player sees past lives, today\'s lives marked, and the update notes', () => {
  const today = dayKey();
  localStorage.setItem('cn14.past', JSON.stringify([
    life({ day: today, age: 81, line: '一辈子没离开过运城' }),
    life({ day: today, age: 46, line: '在深圳做到了部门经理' }),
    life({ name: '黄梦瑶', day: '2026-10-30', age: 70 }),
    life({ name: '张磊', age: 66 }),
  ]));
  const html = renderToStaticMarkup(<Home />);
  expect(html).toContain('已封存的档案');
  expect(html).toContain('今天过了 2 次');
  expect(html).toContain('一辈子没离开过运城');
  expect(html).toContain('在深圳做到了部门经理');
  expect(html).toContain('>今日<');
  expect(html).toContain('>10.30<');
  expect(html).toContain(CHANGES[0].items[0]);
});

test('born from a file number: the same baby every time, a fresh run id each time', () => {
  const seed = 123456789, no = fileNoOf(seed);
  expect(game.bornFile(no.slice(0, -1) + ((+no.slice(-1) + 1) % 10))).toBe(false); // 抄错一位
  expect(game.bornFile(no)).toBe(true);
  const first = { id: game.run.id, name: E.S.name, born: E.S.born, q: E.S.q };
  expect(E.S.seed).toBe(seed);
  expect(game.run.day).toBeUndefined();
  game.startLife(); // 存档：下一次出生会把它当作没过完的上一局留下来
  expect(game.bornFile(no)).toBe(true);
  expect(game.run.id).not.toBe(first.id);
  expect({ name: E.S.name, born: E.S.born, q: E.S.q }).toEqual({ name: first.name, born: first.born, q: first.q });
});

test('today\'s life is marked on the run, whether from the entry or a copied file number', () => {
  const day = dayKey();
  game.bornToday(day);
  expect(E.S.seed).toBe(daySeed(day));
  expect(game.run.day).toBe(day);
  const id = game.run.id;
  game.bornFile(fileNoOf(daySeed(day)));
  expect(game.run.day).toBe(day);
  expect(game.run.id).not.toBe(id);
});
