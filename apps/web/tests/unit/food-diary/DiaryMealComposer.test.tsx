import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import DiaryMealComposer from '../../../src/features/food-diary/components/DiaryMealComposer';
import { createDiaryMeal, createSavedMeal, listSavedMeals, updateDiaryMeal, DiaryApiError, type DiaryMeal } from '../../../src/features/food-diary/services/diaryApi';
import { getIngredientList } from '../../../src/features/ingredients/services/ingredientsApi';
import { getRecipeList } from '../../../src/features/recipes/services/recipesApi';

vi.mock('../../../src/features/food-diary/services/diaryApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/food-diary/services/diaryApi')>(),
  createDiaryMeal: vi.fn(),
  updateDiaryMeal: vi.fn(),
  createSavedMeal: vi.fn(),
  listSavedMeals: vi.fn(),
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
  vi.mocked(updateDiaryMeal).mockReset();
  vi.mocked(createSavedMeal).mockReset();
  vi.mocked(listSavedMeals).mockReset().mockResolvedValue([]);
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

const recordedMeal: DiaryMeal = {
  id: '019a0000-0000-7000-8000-000000000030',
  diaryDate: props.date, localTime: '08:15:33', mealNumber: 1, version: 7,
  entries: [{
    id: '019a0000-0000-7000-8000-000000000031', kind: 'ingredient',
    ingredientId: '019a0000-0000-7000-8000-000000000010', recipeId: null,
    displayDescription: 'Oats', requestedAmountJson: '{"basis":"units","units":"0.5"}',
    energySnapshotJson: '{"kcal":75}', completeness: 'Complete', calculationSnapshotJson: '{}', version: 4,
  }, {
    id: '019a0000-0000-7000-8000-000000000032', kind: 'freeText', ingredientId: null, recipeId: null,
    displayDescription: 'Drink', requestedAmountJson: '{"manualKj":418.4}',
    energySnapshotJson: '{"kcal":100}', completeness: 'Complete', calculationSnapshotJson: '{}', version: 5,
  }],
};

test('prefills recorded time and items and updates the original meal even when an unchanged source is unavailable', async () => {
  vi.mocked(updateDiaryMeal).mockResolvedValue(recordedMeal);
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(<DiaryMealComposer {...props} meal={recordedMeal} onClose={onClose} onSaved={onSaved} />);
  expect(screen.getByLabelText('Time')).toHaveValue('08:15');
  expect(screen.getAllByText('0.5 units').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Drink').length).toBeGreaterThan(0);
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit Drink' })[0]);
  expect(screen.getByLabelText('Manual energy for Drink')).toHaveValue(418.4);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));
  await waitFor(() => expect(screen.queryByText('Loading food choices…')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(updateDiaryMeal).toHaveBeenCalledWith(recordedMeal.id, props.date,
    recordedMeal.localTime, recordedMeal.version, recordedMeal.entries.map((entry) => ({
      id: entry.id, entry: {
        kind: entry.kind, ingredientId: entry.ingredientId, recipeId: entry.recipeId,
        displayDescription: entry.displayDescription, requestedAmountJson: entry.requestedAmountJson, version: entry.version,
      },
    }))));
  expect(createDiaryMeal).not.toHaveBeenCalled();
  expect(onSaved).toHaveBeenCalledOnce();
  expect(onClose).toHaveBeenCalledOnce();
});

test('retains a recorded edit and its version after a conflict without creating another meal', async () => {
  vi.mocked(updateDiaryMeal).mockRejectedValue(new DiaryApiError('This meal changed. Reopen it before saving.', 409));
  const onClose = vi.fn();
  render(<DiaryMealComposer {...props} meal={recordedMeal} onClose={onClose} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Time'), { target: { value: '09:00' } });
  await waitFor(() => expect(screen.queryByText('Loading food choices…')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByText(/This meal changed/);
  expect(screen.getByLabelText('Time')).toHaveValue('09:00');
  expect(screen.getAllByText('Drink').length).toBeGreaterThan(0);
  expect(onClose).not.toHaveBeenCalled();
  expect(createDiaryMeal).not.toHaveBeenCalled();
  expect(vi.mocked(updateDiaryMeal).mock.calls[0][3]).toBe(recordedMeal.version);
});

test('saves a recorded draft as a template without leaking diary entry versions', async () => {
  vi.mocked(getIngredientList).mockResolvedValue({
    items: [{ id: recordedMeal.entries[0].ingredientId!, name: 'Oats',
      categoryName: null, excludeFromGroceryList: false, archived: false, stores: [] }],
    totalCount: 1, page: 1, pageSize: 100,
  });
  vi.mocked(createSavedMeal).mockResolvedValue({ id: props.profileId, name: 'Saved', version: 1, items: [] });
  render(<DiaryMealComposer {...props} meal={recordedMeal} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.click(screen.getByRole('combobox', { name: 'Ingredient' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Oats' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Save As Meal' })[0]);
  fireEvent.change(screen.getByLabelText('Meal name'), { target: { value: 'Saved' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Save As Meal' })[0]);
  await waitFor(() => expect(createSavedMeal).toHaveBeenCalledWith('Saved', recordedMeal.entries.map((entry) => ({
    kind: entry.kind, ingredientId: entry.ingredientId, recipeId: entry.recipeId,
    displayDescription: entry.displayDescription, requestedAmountJson: entry.requestedAmountJson,
  }))));
  expect(updateDiaryMeal).not.toHaveBeenCalled();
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
        sourceText: null,
        tags: [],
        isFavourite: false,
        dateAddedAtUtc: null,
        imageUrl: null,
        version: 7,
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
  { kind: 'ingredient', basis: 'units' },
  { kind: 'recipe', basis: null },
] as const)(
  'requires and clears an entered $kind amount with basis $basis',
  async ({ kind, basis }) => {
    const food = {
      id: '019a0000-0000-7000-8000-000000000004',
      name: 'Sample Food',
      sourceText: null,
      tags: [],
      isFavourite: false,
      dateAddedAtUtc: null,
      imageUrl: null,
      version: 7,
    };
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
    expect(screen.getAllByText(basis === 'grams' ? '2 g' : basis === 'units' ? '2 units' : '2 servings').length)
      .toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
    expect(createDiaryMeal).toHaveBeenCalledWith(props.profileId, props.date, expect.any(String), [{
      kind,
      ingredientId: kind === 'ingredient' ? food.id : null,
      recipeId: kind === 'recipe' ? food.id : null,
      displayDescription: food.name,
      requestedAmountJson: JSON.stringify(kind === 'recipe' ? { servings: 2 }
        : basis === 'grams' ? { basis: 'grams', grams: 2 }
          : basis === 'units' ? { basis: 'units', units: '2' } : { basis: 'servings', servings: '2' }),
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

test('retries an unchanged diary payload with the same command id and changes it after an edit', async () => {
  vi.mocked(createDiaryMeal).mockRejectedValue(new DiaryApiError('Try again.', 503));
  render(<DiaryMealComposer {...props} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'freeText' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'snack' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
  await screen.findByText('Try again.');
  fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
  await waitFor(() => expect(createDiaryMeal).toHaveBeenCalledTimes(2));
  expect(vi.mocked(createDiaryMeal).mock.calls[0][4]).toBe(vi.mocked(createDiaryMeal).mock.calls[1][4]);
  fireEvent.change(screen.getByLabelText('Time'), { target: { value: '08:05' } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Add to diary' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
  await waitFor(() => expect(createDiaryMeal).toHaveBeenCalledTimes(3));
  expect(vi.mocked(createDiaryMeal).mock.calls[2][4]).not.toBe(vi.mocked(createDiaryMeal).mock.calls[0][4]);
});

test('creates a two-item template without recording or closing the diary draft', async () => {
  vi.mocked(createSavedMeal).mockResolvedValue({ id: props.profileId, name: 'My Meal', version: 1, items: [] });
  const onClose = vi.fn();
  render(<DiaryMealComposer {...props} onClose={onClose} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'freeText' } });
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'first' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Save As Meal' })[0]);
  expect(screen.getByLabelText('Meal name')).toHaveFocus();
  fireEvent.change(screen.getByLabelText('Meal name'), { target: { value: 'my meal' } });
  fireEvent.click(screen.getAllByRole('button', { name: 'Save As Meal' })[0]);
  expect(screen.getByRole('alert')).toHaveTextContent('at least two');
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'second' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Save As Meal' })[0]);
  await waitFor(() => expect(createSavedMeal).toHaveBeenCalledWith('My Meal', expect.arrayContaining([
    expect.objectContaining({ displayDescription: 'First' }), expect.objectContaining({ displayDescription: 'Second' }),
  ])));
  expect(createDiaryMeal).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.getByRole('list', { name: 'Meal entries' })).toBeInTheDocument();
});

test('copies a saved meal, allows independent correction and preserves the diary time', async () => {
  vi.mocked(listSavedMeals).mockResolvedValue([{
    id: props.profileId, name: 'Breakfast', version: 1,
    items: ['Apple', 'Pear'].map((displayDescription, position) => ({
      id: `${props.profileId.slice(0, -1)}${position + 2}`, position, kind: 'freeText' as const,
      ingredientId: null, recipeId: null, displayDescription, requestedAmountJson: '{}',
    })),
  }]);
  vi.mocked(createDiaryMeal).mockRejectedValue(new DiaryApiError('Try again.', 503));
  render(<DiaryMealComposer {...props} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Time'), { target: { value: '07:45' } });
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'savedMeal' } });
  await waitFor(() => expect(listSavedMeals).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('combobox', { name: 'Saved meal' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Breakfast' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit Apple' })[0]);
  fireEvent.change(screen.getByLabelText('Description for Apple'), { target: { value: 'green apple' } });
  fireEvent.change(screen.getByLabelText('Manual energy for Apple'), { target: { value: '35' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save item' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
  await waitFor(() => expect(createDiaryMeal).toHaveBeenCalledWith(props.profileId, props.date, '07:45',
    expect.arrayContaining([
      expect.objectContaining({ displayDescription: 'Green Apple', requestedAmountJson: '{"manualKcal":35}' }),
      expect.objectContaining({ displayDescription: 'Pear', requestedAmountJson: '{}' }),
    ]), expect.any(String)));
});

test('requires explicit correction of an unavailable source and malformed amount before logging', async () => {
  const replacement = { id: '019a0000-0000-7000-8000-000000000010', name: 'Oats' };
  vi.mocked(getIngredientList).mockResolvedValue({
    items: [{ ...replacement, categoryName: null, excludeFromGroceryList: false, archived: false, stores: [] }],
    totalCount: 1, page: 1, pageSize: 100,
  });

  vi.mocked(listSavedMeals).mockResolvedValue([{
    id: props.profileId, name: 'Breakfast', version: 1,
    items: [
      { id: '019a0000-0000-7000-8000-000000000002', position: 0, kind: 'ingredient',
        ingredientId: '019a0000-0000-7000-8000-000000000003', recipeId: null,
        displayDescription: 'Old Oats', requestedAmountJson: '{' },
      { id: '019a0000-0000-7000-8000-000000000004', position: 1, kind: 'freeText',
        ingredientId: null, recipeId: null, displayDescription: 'Fruit', requestedAmountJson: '{}' },
    ],
  }]);
  vi.mocked(createDiaryMeal).mockRejectedValue(new DiaryApiError('Try again.', 503));
  render(<DiaryMealComposer {...props} onClose={vi.fn()} onSaved={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'savedMeal' } });
  await waitFor(() => expect(getIngredientList).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('combobox', { name: 'Saved meal' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Breakfast' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
  expect(screen.getAllByRole('alert').some((alert) => alert.textContent?.includes('unavailable'))).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
  expect(createDiaryMeal).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit Old Oats' })[0]);
  fireEvent.click(screen.getByRole('combobox', { name: 'Replacement Ingredient' }));
  fireEvent.click(await screen.findByRole('option', { name: 'Oats' }));
  fireEvent.change(screen.getByLabelText('Amount for Old Oats'), { target: { value: '75' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save item' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add to diary' }));
  await waitFor(() => expect(createDiaryMeal).toHaveBeenCalledWith(
    props.profileId, props.date, expect.any(String),
    expect.arrayContaining([expect.objectContaining({
      ingredientId: replacement.id, displayDescription: 'Oats', requestedAmountJson: '{"basis":"grams","grams":75}',
    }), expect.objectContaining({ displayDescription: 'Fruit' })]), expect.any(String),
  ));
});

test('opens a template with malformed amount data and allows its correction', () => {
  const onClose = vi.fn();
  render(<DiaryMealComposer {...props} onSaved={vi.fn()} onClose={onClose} templateMode template={{
    id: props.profileId, name: 'Lunch', version: 1,
    items: [
      { id: '019a0000-0000-7000-8000-000000000002', position: 0, kind: 'freeText',
        ingredientId: null, recipeId: null, displayDescription: 'Snack', requestedAmountJson: '{' },
      { id: '019a0000-0000-7000-8000-000000000003', position: 1, kind: 'freeText',
        ingredientId: null, recipeId: null, displayDescription: 'Fruit', requestedAmountJson: '{}' },
    ],
  }} />);
  expect(screen.getByRole('dialog', { name: 'Edit Meal' })).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid amount');
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit Snack' })[0]);
  fireEvent.change(screen.getByLabelText('Manual energy for Snack'), { target: { value: '40' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save item' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
});

test('aborts saved-meal loading when food type changes or the composer unmounts', () => {
  vi.mocked(listSavedMeals).mockImplementation(() => new Promise(() => {}));
  const { unmount } = render(<DiaryMealComposer {...props} onSaved={vi.fn()} onClose={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'savedMeal' } });
  const first = vi.mocked(listSavedMeals).mock.calls[0][0]!;
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'recipe' } });
  expect(first.aborted).toBe(true);
  fireEvent.change(screen.getByLabelText('Food type'), { target: { value: 'savedMeal' } });
  const second = vi.mocked(listSavedMeals).mock.calls[1][0]!;
  unmount();
  expect(second.aborted).toBe(true);
});
