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

test.each([75.4, 75.5, 0])('rounds a recorded entry with %s kcal to whole calories', (kcal) => {
  render(<RecordedMeals meals={[meal(JSON.stringify({ kcal, kj: kcal * 4.184 }))]} onChanged={vi.fn()} onEdit={vi.fn()} />);
  const meals = within(screen.getByRole('region', { name: 'Recorded meals' }));
  expect(within(meals.getByRole('list')).getByText(`${kcal.toFixed(0)} calories`)).toBeVisible();
  expect(meals.getByText(`Total: ${kcal.toFixed(0)} calories`)).toBeVisible();
  expect(meals.queryByText(/kJ/)).not.toBeInTheDocument();
});

test('sums unrounded entry calories before rounding the meal total', () => {
  const recorded = meal('{"kcal":10.4}');
  recorded.entries.push({ ...recorded.entries[0], id: 'second-entry', displayDescription: 'Drink' });
  render(<RecordedMeals meals={[recorded]} onChanged={vi.fn()} onEdit={vi.fn()} />);
  expect(screen.getAllByText('10 calories')).toHaveLength(2);
  expect(screen.getByText('Total: 21 calories')).toBeVisible();
});

test('labels meals by their derived number and displays times without seconds', () => {
  const first = { ...meal(null, 'Unknown'), localTime: '08:15:33' };
  const second = { ...meal(null, 'Unknown'), id: 'second-meal', mealNumber: 2, localTime: '12:30' };
  render(<RecordedMeals meals={[first, second]} onChanged={vi.fn()} onEdit={vi.fn()} />);
  expect(screen.getByRole('heading', { name: 'Meal 1 08:15' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Meal 2 12:30' })).toBeVisible();
  expect(screen.queryByText('08:15:33')).not.toBeInTheDocument();
});

test('retains unknown energy and partial status without treating missing energy as zero', () => {
  const unknown = meal(null, 'Unknown');
  const partial = meal('{"kcal":25,"kj":104.6}', 'Partial');
  partial.entries.push({ ...unknown.entries[0], id: 'unknown-entry' });
  render(<RecordedMeals meals={[unknown, { ...partial, id: '019a0000-0000-7000-8000-000000000003' }]}
    onChanged={vi.fn()} onEdit={vi.fn()} />);
  expect(screen.queryByText('Energy unknown', { exact: true })).not.toBeInTheDocument();
  expect(screen.getAllByText('Unknown', { exact: true })).toHaveLength(2);
  expect(screen.getByText('Total: Energy unknown')).toBeVisible();
  expect(screen.getByText('25 calories')).toBeVisible();
  expect(screen.getByText('Known subtotal: 25 calories (incomplete)')).toBeVisible();
  expect(screen.getByText('Partial')).toBeVisible();
  expect(screen.queryByText(/0 calories/)).not.toBeInTheDocument();
});

test.each(['invalid json', 'null', '{"kcal":"25"}'])('does not invent a total from invalid energy: %s', (snapshot) => {
  render(<RecordedMeals meals={[meal(snapshot)]} onChanged={vi.fn()} onEdit={vi.fn()} />);
  expect(screen.getByText('Known subtotal, incomplete')).toBeVisible();
  expect(screen.getByText('Total: Energy unknown')).toBeVisible();
  expect(screen.queryByText(/0 calories/)).not.toBeInTheDocument();
});
