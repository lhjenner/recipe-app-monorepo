import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import SavedMealsManager from '../../../src/features/food-diary/components/SavedMealsManager';
import { deleteSavedMeal, listSavedMeals } from '../../../src/features/food-diary/services/diaryApi';

vi.mock('../../../src/features/food-diary/services/diaryApi', async (original) => ({
  ...await original<typeof import('../../../src/features/food-diary/services/diaryApi')>(),
  listSavedMeals: vi.fn(),
  deleteSavedMeal: vi.fn(),
}));

const meal = { id: '019a0000-0000-7000-8000-000000000001', name: 'Lunch', version: 3, items: [] };
beforeEach(() => {
  vi.mocked(listSavedMeals).mockReset().mockResolvedValue([meal]);
  vi.mocked(deleteSavedMeal).mockReset();
});

test('locks the manager during a confirmed delete and sends the version', async () => {
  let resolveDelete: () => void = () => {};
  vi.mocked(deleteSavedMeal).mockImplementation(() => new Promise((resolve) => { resolveDelete = resolve; }));
  const onClose = vi.fn();
  render(<SavedMealsManager profileId={meal.id} date="2026-12-06" onClose={onClose} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Delete Lunch' }));
  const confirmation = within(screen.getByRole('dialog', { name: 'Delete this saved meal?' }));
  expect(confirmation.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  fireEvent.click(confirmation.getByRole('button', { name: 'Delete meal' }));
  await waitFor(() => expect(deleteSavedMeal).toHaveBeenCalledWith(meal.id, meal.version));
  const manager = within(screen.getByRole('dialog', { name: 'Edit Meals' }));
  expect(manager.getByRole('button', { name: 'Delete Lunch' })).toBeDisabled();
  expect(manager.getByRole('button', { name: 'Edit Lunch' })).toBeDisabled();
  expect(manager.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  fireEvent(screen.getByRole('dialog', { name: 'Edit Meals' }), new Event('cancel', { cancelable: true }));
  expect(onClose).not.toHaveBeenCalled();
  resolveDelete();
  await waitFor(() => expect(listSavedMeals).toHaveBeenCalledTimes(2));
});

test('offers retry after a load failure', async () => {
  vi.mocked(listSavedMeals).mockRejectedValueOnce(new Error('Load failed.'));
  render(<SavedMealsManager profileId={meal.id} date="2026-12-06" onClose={vi.fn()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Load failed.');
  fireEvent.click(screen.getByRole('button', { name: 'Retry loading meals' }));
  expect(await screen.findByRole('button', { name: 'Edit Lunch' })).toBeEnabled();
});
