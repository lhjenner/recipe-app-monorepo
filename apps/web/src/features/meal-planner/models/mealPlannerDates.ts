export const AUCKLAND_TIME_ZONE = 'Pacific/Auckland';

export type MealPlannerWeekday = 'sunday' | 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday';

export const WEEKDAYS: MealPlannerWeekday[] = [
  'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday',
];

export function getAucklandToday(now = new Date()) : string {
  const parts = new Intl.DateTimeFormat('en-NZ', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    timeZone: AUCKLAND_TIME_ZONE,
  }).formatToParts(now);
  const part = (type: 'year' | 'month' | 'day') =>
    parts.find((value) => value.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function parseCalendarDate(value: string): Date {
  return new Date(`${value}T12:00:00Z`);
}

export function formatCalendarDate(value: string): string {
  const date = parseCalendarDate(value);
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getUTCFullYear()}`;
}

export function addCalendarDays(value: string, days: number): string {
  const date = parseCalendarDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekdayIndex(weekday: MealPlannerWeekday): number {
  return WEEKDAYS.indexOf(weekday);
}

export function getWeekStart(today: string, weekStart: MealPlannerWeekday): string {
  const date = parseCalendarDate(today);
  const sundayBasedIndex = date.getUTCDay();
  const startIndex = weekdayIndex(weekStart);
  const offset = (sundayBasedIndex - startIndex + 7) % 7;
  return addCalendarDays(today, -offset);
}

export function getSevenDates(start: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addCalendarDays(start, index));
}

