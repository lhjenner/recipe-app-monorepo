import { describe, expect, test } from 'vitest';
import {
  addCalendarDays,
  formatCalendarDate,
  getSevenDates,
  getWeekStart,
} from '../../../src/features/meal-planner/models/mealPlannerDates';

describe('meal planner calendar dates', () => {
  test('uses Saturday as the default week boundary', () => {
    expect(getWeekStart('2026-12-19', 'saturday')).toBe('2026-12-19');
    expect(getWeekStart('2026-12-20', 'saturday')).toBe('2026-12-19');
  });

  test('handles month, year and leap-day boundaries without UTC drift', () => {
    expect(getSevenDates('2026-12-30')).toEqual([
      '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02',
      '2027-01-03', '2027-01-04', '2027-01-05',
    ]);
    expect(formatCalendarDate(addCalendarDays('2028-02-28', 1))).toBe('29/02/2028');
  });

  test('supports every saved weekday boundary', () => {
    expect(getWeekStart('2026-12-19', 'monday')).toBe('2026-12-14');
    expect(getWeekStart('2026-12-19', 'friday')).toBe('2026-12-18');
  });
});
