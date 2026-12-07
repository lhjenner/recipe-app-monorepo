import { render, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import RecordedMeals from '../../../src/features/food-diary/components/RecordedMeals';
import type { DiaryMeal } from '../../../src/features/food-diary/services/diaryApi';

function meal(energySnapshotJson: string | null, completeness = 'Complete'): DiaryMeal {
  return {
    id: '019a0000-0000-7000-8000-000000000001',
    diaryDate: '2026-12-07', localTime: '12:30', mealNumber: 1, version: 1,
    entries: [{
      id: '019a0000-0000-7000-8000-000000000002',
      kind: 'freeText', ingredientId: null, recipeId: null,
      displayDescription: 'Lunch', requestedAmountJson: '{}',
      energySnapshotJson, completeness, calculationSnapshotJson: '{}', version: 1,
    }],
  };
}

test.each([75, 0])('shows only calories for a recorded meal with %s kcal', (kcal) => {
  render(<RecordedMeals meals={[meal(JSON.stringify({ kcal, kj: kcal * 4.184 }))]} onChanged={vi.fn()} />);
  const meals = within(screen.getByRole('region', { name: 'Recorded meals' }));
  expect(meals.getByText(`${kcal.toFixed(1)} calories`)).toBeVisible();
  expect(meals.queryByText(/kJ/)).not.toBeInTheDocument();
});

test('retains unknown energy and partial status without treating missing energy as zero', () => {
  const unknown = meal(null, 'Unknown');
  const partial = meal('{"kcal":25,"kj":104.6}', 'Partial');
  render(<RecordedMeals meals={[unknown, { ...partial, id: '019a0000-0000-7000-8000-000000000003' }]}
    onChanged={vi.fn()} />);
  expect(screen.getByText('Energy unknown')).toBeVisible();
  expect(screen.getByText('25.0 calories')).toBeVisible();
  expect(screen.getByText('Partial')).toBeVisible();
  expect(screen.queryByText('0.0 calories')).not.toBeInTheDocument();
});
