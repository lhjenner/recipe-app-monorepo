import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import DiaryMealComposer from '../../../src/features/food-diary/components/DiaryMealComposer';
import { createDiaryMeal, DiaryApiError } from '../../../src/features/food-diary/services/diaryApi';
import { getIngredientList } from '../../../src/features/ingredients/services/ingredientsApi';
import { getRecipeList } from '../../../src/features/recipes/services/recipesApi';

vi.mock('../../../src/features/food-diary/services/diaryApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/food-diary/services/diaryApi')>(),
  createDiaryMeal: vi.fn(),
}));
vi.mock('../../../src/features/ingredients/services/ingredientsApi', () => ({
  getIngredientList: vi.fn().mockResolvedValue({ items: [] }),
}));
vi.mock('../../../src/features/recipes/services/recipesApi', () => ({
  getRecipeList: vi.fn().mockResolvedValue({ items: [] }),
}));

const props = {
  profileId: '019a0000-0000-7000-8000-000000000001',
  profileName: 'Sample Person',
  date: '2026-12-06',
};

beforeEach(() => {
  vi.mocked(createDiaryMeal).mockReset();
  vi.mocked(getIngredientList).mockReset().mockResolvedValue({
    items: [], totalCount: 0, page: 1, pageSize: 100,
  });
  vi.mocked(getRecipeList).mockReset().mockResolvedValue({
    items: [], totalCount: 0, page: 1, pageSize: 100,
  });
});

test('surfaces a later catalogue-page failure without publishing an incomplete list', async () => {
  vi.mocked(getRecipeList)
    .mockResolvedValueOnce({
      items: Array.from({ length: 100 }, (_, index) => ({
        id: `019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
        name: `Recipe ${index + 1}`,
      })),
      totalCount: 101, page: 1, pageSize: 100,
    })
    .mockRejectedValueOnce(new Error('Could not load the next recipe page.'));
  render(<DiaryMealComposer {...props} onClose={vi.fn()} onSaved={vi.fn()} />);
  await waitFor(() => expect(screen.getByRole('alert'))
    .toHaveTextContent('Could not load the next recipe page.'));
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'recipe' } });
  fireEvent.click(screen.getByRole('combobox', { name: 'Recipe' }));
  expect(screen.queryByRole('option', { name: 'Recipe 1' })).not.toBeInTheDocument();
});

test('contains the meal fields in a named modal and cancels without saving', async () => {
  const onClose = vi.fn();
  render(<DiaryMealComposer {...props} onClose={onClose} onSaved={vi.fn()} />);
  const dialog = within(screen.getByRole('dialog', { name: 'Add Meal' }));
  expect(dialog.getByLabelText('Time')).toHaveFocus();
  expect(dialog.getByLabelText('Food type')).toBeInTheDocument();
  expect(dialog.getByRole('combobox', { name: 'Ingredient' })).toBeInTheDocument();
  expect(dialog.getByLabelText('Manual energy (optional)')).toBeInTheDocument();
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledOnce();
  expect(createDiaryMeal).not.toHaveBeenCalled();
});

test('retains a failed draft and prevents dismissal or duplicate submission during save', async () => {
  let rejectSave: (reason: Error) => void = () => {};
  vi.mocked(createDiaryMeal).mockImplementation(() => new Promise((_, reject) => {
    rejectSave = reject;
  }));
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<DiaryMealComposer {...props} onClose={onClose} onSaved={onSaved} />);
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'freeText' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Snack' } });
  fireEvent.change(screen.getByLabelText('Manual energy (optional)'), { target: { value: '100' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save meal' }));
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(onClose).not.toHaveBeenCalled();

  rejectSave(new DiaryApiError('Could not save the meal.', 503));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not save the meal.'));
  expect(within(screen.getByRole('list', { name: 'Meal entries' })).getByText('Snack'))
    .toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save meal' })).toBeEnabled();
  expect(createDiaryMeal).toHaveBeenCalledOnce();
  expect(onSaved).not.toHaveBeenCalled();
});
