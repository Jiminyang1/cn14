// 节奏（src/game/pace.ts）：没事的时候快、有事的时候正常；只读状态、不改状态、不碰随机数；推进得快慢不影响这一生
import { expect, test } from 'vitest';
import * as E from '../src/engine';
import { LINGER, NEAR, QUIET_K, UNI_K, YEAR_SEC, ageK, busy, lifeMin, paceK } from '../src/game/pace';

/** 只有节奏用到的那几样：年龄、进度、队列、时间线 */
const life = (o: Partial<E.Life> = {}) => ({ age: 30, t: 0.5, month: 6, birthYear: 2026, birthMonth: 3, queue: [], log: [], ...o }) as unknown as E.Life;
const bigId = E.EVENTS.find(e => e.big)!.id, plainId = E.EVENTS.find(e => !e.big && !e.pm && !E.ECHO_EVENTS.includes(e) && !E.LATE_EVENTS.includes(e))!.id;

test('没事的时候快，一个月以内有抉择、里程碑、大事、回响的时候正常', () => {
  expect(paceK(life())).toBe(QUIET_K);
  expect(paceK(life({ age: 70 }))).toBeCloseTo(QUIET_K * ageK(70));
  const at = (dt: number, e: Partial<E.QueueItem>) => life({ queue: [{ at: 0.5 + dt, type: 'ev', ...e } as E.QueueItem] });
  expect(paceK(at(NEAR / 2, { type: 'dec', id: 'marry' }))).toBe(1);
  expect(paceK(at(NEAR / 2, { type: 'ms' }))).toBe(1);
  expect(paceK(at(NEAR / 2, { id: bigId }))).toBe(1);
  expect(paceK(at(NEAR / 2, { id: 'palGone' }))).toBe(1);   // 回响（echoes.ts）
  expect(paceK(at(NEAR / 2, { id: 'gkCollege' }))).toBe(1); // 晚年的回响（late.ts）
  expect(paceK(at(NEAR * 2, { type: 'dec', id: 'marry' }))).toBe(QUIET_K); // 还远
  expect(paceK(at(NEAR / 2, { id: plainId }))).toBe(QUIET_K);             // 一般的随机事件
  expect(paceK(at(NEAR / 2, { type: 'day', id: 'x' }))).toBe(QUIET_K);    // 日常片段
});

test('刚有过人生大事、刚做完抉择，也按正常速度走', () => {
  // 第 6 个月、生日在 3 月：现在是 2056 年 9 月
  const entry = (m: number, o: Partial<E.LogEntry>) => life({ log: [{ a: 30, y: 2056, m, t: '', k: 'ev', f: null, ...o } as E.LogEntry] });
  expect(busy(entry(9, { x: 1 }))).toBe(true);
  expect(busy(entry(9, { k: 'choice' }))).toBe(true);
  expect(busy(entry(9 - LINGER, { x: 1 }))).toBe(true);
  expect(busy(entry(9 - LINGER - 1, { x: 1 }))).toBe(false);
  expect(busy(entry(9, {}))).toBe(false);
});

test('读大学的那几年慢一些：一生里时间最多、事也最多的几年', () => {
  expect(paceK(life({ age: 20, school: '本科' } as Partial<E.Life>))).toBeCloseTo(QUIET_K * UNI_K);
  expect(paceK(life({ age: 20, school: '大专' } as Partial<E.Life>))).toBeCloseTo(QUIET_K * UNI_K);
  expect(paceK(life({ age: 17, school: '高中' } as Partial<E.Life>))).toBe(QUIET_K);
});

test('只读：不改这一生的状态，不消耗随机数', () => {
  E.newLife(4242); const L = E.S; L.auto = false;
  for (let g = 0; L.age < 40 && L.phase === 'life' && g < 50000; g++) {
    const P = L.pending;
    if (P && P.type === 'dec') E.resolveDec(P.id, P.d, E.autoPick(P.d)); else if (P) L.pending = null; else E.tick(0.05);
    if (g % 50 === 0) {
      const before = JSON.stringify(L), rs = L.rs;
      paceK(L); busy(L);
      expect(L.rs).toBe(rs);
      expect(JSON.stringify(L)).toBe(before);
    }
  }
});

test('按节奏一帧一帧推进，和一大步一大步推进过出来的一生一模一样', () => {
  const run = (frame: boolean) => {
    E.newLife(777); const L = E.S; L.auto = false;
    for (let g = 0; L.phase === 'life' && g < 3e6; g++) {
      const P = L.pending;
      if (P && P.type === 'dec') E.resolveDec(P.id, P.d, E.autoPick(P.d));
      else if (P) L.pending = null;
      else E.tick(frame ? paceK(L) / 60 / YEAR_SEC * 4 : 0.37); // 4 倍速、每秒 60 帧
    }
    return JSON.stringify({ log: L.log, death: L.death, money: L.money });
  };
  expect(run(true)).toBe(run(false));
}, 60000);

test('出生登记表上的分钟数：活到七十多八十岁约半小时多', () => {
  expect(lifeMin(78)).toBeGreaterThanOrEqual(28);
  expect(lifeMin(78)).toBeLessThanOrEqual(40);
  expect(lifeMin(85)).toBeGreaterThan(lifeMin(70));
});
