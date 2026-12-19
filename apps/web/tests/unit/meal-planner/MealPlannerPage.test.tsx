import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import MealPlannerPage from '../../../src/features/meal-planner/pages/MealPlannerPage';
import {
  addCalendarDays,
  getAucklandToday,
  getSevenDates,
  getWeekStart,
} from '../../../src/features/meal-planner/models/mealPlannerDates';

const mocks = vi.hoisted(() => ({
  getMealPlannerPreference: vi.fn(),
  getMealPlannerRange: vi.fn(),
  updateMealPlannerPreference: vi.fn(),
}));

vi.mock('../../../src/features/meal-planner/services/mealPlannerApi', () => ({
  getMealPlannerPreference: mocks.getMealPlannerPreference,
  getMealPlannerRange: mocks.getMealPlannerRange,
  updateMealPlannerPreference: mocks.updateMealPlannerPreference,
}));

vi.mock('../../../src/shared/hooks/useIsMobile', () => ({
  useIsMobile: () => false,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getMealPlannerPreference.mockResolvedValue({ weekStart: 'saturday', version: 1 });
  mocks.getMealPlannerRange.mockImplementation(async (from: string, to: string) => ({
    from,
    to,
    days: getSevenDates(from).map((date) => ({
      id: null,
      date,
      note: null,
      version: null,
      occurrences: [],
    })),
  }));
});

test('shows a Week range label and offers Today off the current week', async () => {
  render(<MealPlannerPage />);

  const rangeSelector = await screen.findByRole('combobox', { name: 'Week range' });
  const currentStart = getWeekStart(getAucklandToday(), 'saturday');
  expect(rangeSelector).toHaveValue(currentStart);
  expect(screen.getByText('Week range', { exact: true })).toBeVisible();
  await screen.findAllByRole('article');
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
  const nextStart = addCalendarDays(currentStart, 7);
  await waitFor(() => expect(rangeSelector).toHaveValue(nextStart));

  fireEvent.click(screen.getByRole('button', { name: 'Today' }));
  await waitFor(() => expect(rangeSelector).toHaveValue(currentStart));
  expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument();
});
