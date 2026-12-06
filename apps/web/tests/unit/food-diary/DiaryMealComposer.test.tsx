import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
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

afterEach(() => {
  vi.useRealTimers();
});

test.each([
  ['2026-12-06T00:37:00Z', '13:37'],
  ['2026-06-20T11:05:00Z', '23:05'],
  ['2026-12-05T11:00:00Z', '00:00'],
])('defaults the meal time to Auckland time at %s without overwriting edits', (now, expected) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(now));
  render(<DiaryMealComposer {...props} onClose={vi.fn()} onSaved={vi.fn()} />);
  expect(screen.getByLabelText('Time')).toHaveValue(expected);
  fireEvent.change(screen.getByLabelText('Time'), { target: { value: '08:05' } });
  vi.setSystemTime(new Date('2026-12-06T01:42:00Z'));
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'freeText' } });
  expect(screen.getByLabelText('Time')).toHaveValue('08:05');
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
  expect(dialog.getByRole('heading', { name: 'Add Meal' })).toHaveFocus();
  expect(dialog.getByLabelText('Time')).not.toHaveFocus();
  expect(dialog.getByLabelText('Food type')).toBeInTheDocument();
  expect(dialog.getByRole('combobox', { name: 'Ingredient' })).toBeInTheDocument();
  expect(dialog.getByLabelText('Manual energy (optional)')).toBeInTheDocument();
  expect(dialog.getByRole('option', { name: 'calories' })).toHaveValue('kcal');
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledOnce();
  expect(createDiaryMeal).not.toHaveBeenCalled();
});

test.each([
  { kind: 'ingredient', basis: 'grams' },
  { kind: 'ingredient', basis: 'servings' },
  { kind: 'recipe', basis: null },
] as const)(
  'requires and clears an entered $kind amount with basis $basis',
  async ({ kind, basis }) => {
    const food = { id: '019a0000-0000-7000-8000-000000000004', name: 'Sample Food' };
    vi.mocked(getIngredientList).mockResolvedValue({
      items: [{ ...food, categoryName: null, excludeFromGroceryList: false, archived: false, stores: [] }],
      totalCount: 1, page: 1, pageSize: 100,
    });
    vi.mocked(getRecipeList).mockResolvedValue({
      items: [food], totalCount: 1, page: 1, pageSize: 100,
    });
    render(<DiaryMealComposer {...props} onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Food type'), { target: { value: kind } });
    const amount = screen.getByLabelText(kind === 'recipe' ? 'Recipe servings' : 'Amount');
    fireEvent.change(amount, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    expect(amount).toHaveValue(2);
    fireEvent.change(amount, { target: { value: '' } });
    if (basis) fireEvent.change(screen.getByLabelText('Amount basis'), { target: { value: basis } });
    fireEvent.click(screen.getByRole('combobox', { name: kind === 'ingredient' ? 'Ingredient' : 'Recipe' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Sample Food' }));
    expect(amount).toHaveValue(null);
    expect(amount).toHaveAttribute('placeholder', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter an amount.');
    expect(screen.queryByRole('list', { name: 'Meal entries' })).not.toBeInTheDocument();
    fireEvent.change(amount, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    expect(amount).toHaveValue(null);
    expect(screen.getAllByText(basis === 'grams' ? '2 g' : '2 servings').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
    expect(createDiaryMeal).toHaveBeenCalledWith(props.profileId, props.date, expect.any(String), [{
      kind,
      ingredientId: kind === 'ingredient' ? food.id : null,
      recipeId: kind === 'recipe' ? food.id : null,
      displayDescription: food.name,
      requestedAmountJson: JSON.stringify(kind === 'recipe' ? { servings: 2 }
        : basis === 'grams' ? { basis: 'grams', grams: 2 } : { basis: 'servings', servings: '2' }),
    }], expect.any(String));
  },
);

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
  fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
  expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(onClose).not.toHaveBeenCalled();

  rejectSave(new DiaryApiError('Could not save the meal.', 503));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Could not save the meal.'));
  expect(within(screen.getByRole('list', { name: 'Meal entries' })).getAllByText('Snack'))
    .not.toHaveLength(0);
  expect(screen.getByRole('button', { name: 'Add to diary' })).toBeEnabled();
  expect(createDiaryMeal).toHaveBeenCalledOnce();
  expect(onSaved).not.toHaveBeenCalled();
});
