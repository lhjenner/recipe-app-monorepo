import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import DiaryCaloriesBanner from '../../../src/features/food-diary/components/DiaryCaloriesBanner';
import type { DiaryMeal } from '../../../src/features/food-diary/services/diaryApi';

function meal(snapshot: string | null, completeness = 'Complete', number = 1): DiaryMeal {
  return {
    id: `meal-${number}`, diaryDate: '2026-12-07', localTime: '08:15', mealNumber: number, version: 1,
    entries: [{
      id: `entry-${number}`, kind: 'freeText', ingredientId: null, recipeId: null,
      displayDescription: 'Breakfast', requestedAmountJson: '{}', energySnapshotJson: snapshot,
      completeness, calculationSnapshotJson: '{}', version: 1,
    }],
  };
}

test('sums all meals before rounding the day total', () => {
  render(<DiaryCaloriesBanner meals={[meal('{"kcal":10.4}'), meal('{"kcal":10.4}', 'Complete', 2)]} />);
  expect(screen.getByRole('status', { name: 'Total calories consumed' })).toHaveTextContent('Total calories: 21');
  expect(screen.queryByRole('button', { name: 'Missing calorie information' })).not.toBeInTheDocument();
});

test.each([{ meals: [] }, { meals: [meal('{"kcal":0}')] }])('shows zero for empty days or explicitly known zero', ({ meals }) => {
  render(<DiaryCaloriesBanner meals={meals} />);
  expect(screen.getByRole('status')).toHaveTextContent('Total calories: 0');
  expect(screen.queryByRole('button', { name: 'Missing calorie information' })).not.toBeInTheDocument();
});

test.each([null, 'invalid json'])('does not report unknown energy as zero: %s', (snapshot) => {
  render(<DiaryCaloriesBanner meals={[meal(snapshot, 'Unknown')]} />);
  expect(screen.getByRole('status')).toHaveTextContent('Total calories: Unknown');
  expect(screen.getByRole('button', { name: 'Missing calorie information' })).toBeInTheDocument();
});

test.each([
  { meals: [meal('{"kcal":25}', 'Partial')] },
  { meals: [meal('{"kcal":25}'), meal(null, 'Unknown', 2)] },
])('indicates incomplete totals with an accessible warning instead of extra text', ({ meals }) => {
  render(<DiaryCaloriesBanner meals={meals} />);
  expect(screen.getByRole('status')).toHaveTextContent(/^Total calories: 25$/);
  const warning = screen.getByRole('button', { name: 'Missing calorie information' });
  expect(warning).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText(/Some calorie information is missing/)).not.toBeInTheDocument();
  fireEvent.click(warning);
  const message = screen.getByText('Some calorie information is missing; this total may be incomplete.');
  expect(message).toBeVisible();
  expect(warning).toHaveAttribute('aria-controls', message.id);
  expect(warning).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(warning);
  expect(warning).toHaveAttribute('aria-expanded', 'false');
  expect(message).not.toBeInTheDocument();
});
