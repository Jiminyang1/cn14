import { expect, test } from 'vitest';
import { statementAge } from '../src/ui/Finance';
import type { MonthlyStatement } from '../src/engine';

test('financial records belong to birthday years rather than calendar years', () => {
  const month = (year: number, value: number) => ({ year, month: value } as MonthlyStatement);
  expect(statementAge(month(2054, 4), 2026, 4)).toBe(28);
  expect(statementAge(month(2055, 3), 2026, 4)).toBe(28);
  expect(statementAge(month(2055, 4), 2026, 4)).toBe(29);
  expect(statementAge(month(2055, 1), 2026, 1)).toBe(29);
  expect(statementAge(month(2055, 11), 2026, 12)).toBe(28);
});
