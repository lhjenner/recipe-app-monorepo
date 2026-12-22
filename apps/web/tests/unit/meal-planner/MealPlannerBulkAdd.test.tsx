import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MealPlannerBulkAdd from '../../../src/features/meal-planner/components/MealPlannerBulkAdd';
import { getSevenDates } from '../../../src/features/meal-planner/models/mealPlannerDates';
import type { MealPlannerRange } from '../../../src/features/meal-planner/services/mealPlannerApi';
import {
  addRecipeToGroceryList,
  getRecipeGroceryPreview,
  GroceryListApiError,
  type GroceryRecipePreview,
} from '../../../src/features/grocery-list/services/groceryListApi';

vi.mock('../../../src/features/grocery-list/services/groceryListApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/grocery-list/services/groceryListApi')>(),
  addRecipeToGroceryList: vi.fn(),
  getRecipeGroceryPreview: vi.fn(),
}));

const previewMock = vi.mocked(getRecipeGroceryPreview);
const addMock = vi.mocked(addRecipeToGroceryList);
const firstRecipeId = '019a0000-0000-7000-8000-000000000001';
const secondRecipeId = '019a0000-0000-7000-8000-000000000002';
const thirdRecipeId = '019a0000-0000-7000-8000-000000000003';
const firstOccurrenceId = '019a0000-0000-7000-8000-000000000011';
const secondOccurrenceId = '019a0000-0000-7000-8000-000000000012';
const thirdOccurrenceId = '019a0000-0000-7000-8000-000000000013';

function makePreview(recipeId: string, recipeName: string, repeat = false): GroceryRecipePreview {
  return {
    recipeId,
    recipeName,
    recipeVersion: 4,
    ingredientFingerprint: 'A'.repeat(64),
    groceryListId: null,
    listVersion: 0,
    hasOutstandingAddition: repeat,
    included: [{
      recipeStepId: firstOccurrenceId,
      stepPosition: 0,
      recipeStepItemId: secondOccurrenceId,
      itemPosition: 0,
      ingredientId: thirdOccurrenceId,
      ingredientName: 'tomato',
      ingredientIsArchived: false,
      originalNameText: 'tomato',
      originalAmountText: '1',
      originalUnitText: 'item',
      originalNotesText: null,
      interpretationStatus: 'known',
      interpretedAmount: 1,
      dimension: 'count',
      canonicalUnit: 'item',
      countLabel: 'item',
      unresolvedReason: null,
    }],
    excluded: [{ stepPosition: 0, itemPosition: 1, text: 'water', reason: 'ineligible ingredient' }],
  };
}

function makeRange(occurrences: Array<{
  id: string;
  recipeId: string;
  name: string;
  mealType: 'lunch' | 'dinner';
  position: number;
  isArchived?: boolean;
  isAvailable?: boolean;
  dateOffset?: number;
}>): MealPlannerRange {
  const dates = getSevenDates('2026-12-19');
  return {
    from: dates[0],
    to: dates[6],
    days: dates.map((date, dayIndex) => ({
      id: null,
      date,
      note: null,
      version: null,
      occurrences: occurrences
        .filter((occurrence) => (occurrence.dateOffset ?? 0) === dayIndex)
        .map((occurrence) => ({
          id: occurrence.id,
          recipeId: occurrence.recipeId,
          name: occurrence.name,
          mealType: occurrence.mealType,
          position: occurrence.position,
          isArchived: occurrence.isArchived ?? false,
          isAvailable: occurrence.isAvailable ?? true,
        })),
    })),
  };
}

function renderBulkAdd(range: MealPlannerRange) {
  return render(<MealPlannerBulkAdd start={range.from} range={range} />);
}

async function openReview() {
  fireEvent.click(screen.getByRole('button', { name: 'Add all to Grocery List' }));
  const review = await screen.findByRole('dialog', { name: 'Add Recipes to Grocery List' });
  await waitFor(() => expect(
    within(review).getByRole('button', { name: 'Add to Grocery List' }),
  ).toBeEnabled());
  return review;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  previewMock.mockImplementation(async (recipeId: string) => makePreview(recipeId, 'tomato soup'));
  addMock.mockResolvedValue({
    commandId: '019a0000-0000-7000-8000-000000000020',
    resultListVersion: 1,
    resultIds: [],
  });
});

afterEach(() => {
  sessionStorage.clear();
});

test('reviews the ordered occurrence list, warns about planned repeats, and adds once approved', async () => {
  const range = makeRange([
    { id: thirdOccurrenceId, recipeId: thirdRecipeId, name: 'later dinner', mealType: 'dinner', position: 0, dateOffset: 1 },
    { id: secondOccurrenceId, recipeId: secondRecipeId, name: 'first dinner', mealType: 'dinner', position: 0 },
    { id: firstOccurrenceId, recipeId: firstRecipeId, name: 'second lunch', mealType: 'lunch', position: 1 },
    { id: '019a0000-0000-7000-8000-000000000014', recipeId: thirdRecipeId, name: 'first lunch', mealType: 'lunch', position: 0 },
  ]);
  previewMock.mockImplementation(async (recipeId: string) => makePreview(
    recipeId,
    'tomato soup',
    addMock.mock.calls.some(([addedRecipeId]) => addedRecipeId === recipeId),
  ));
  renderBulkAdd(range);

  const review = await openReview();
  const initialRecipes = Array.from(review.querySelectorAll('.meal-planner-bulk-add-results > li summary'))
    .map((summary) => summary.textContent);
  expect(initialRecipes).toEqual(['First Lunch', 'Second Lunch', 'First Dinner', 'Later Dinner']);
  const firstAccordion = review.querySelector('details')!;
  expect(firstAccordion).not.toHaveAttribute('open');
  fireEvent.click(firstAccordion.querySelector('summary')!);
  expect(within(firstAccordion).getByText('Tomato')).toBeVisible();
  expect(within(firstAccordion).getByRole('listitem')).toHaveTextContent('1 item');
  expect(within(firstAccordion).queryByText('Water')).not.toBeInTheDocument();
  fireEvent.click(within(review).getByRole('button', { name: 'Exclude Second Lunch from Grocery List' }));
  fireEvent.click(within(review).getByRole('button', { name: 'Add to Grocery List' }));

  const repeatDialog = await screen.findByRole('dialog', { name: 'Some recipes are already on the Grocery List' });
  expect(within(repeatDialog).getByText(/Repeated in this week/)).toBeVisible();
  expect(addMock).not.toHaveBeenCalled();
  fireEvent.click(within(repeatDialog).getByRole('button', { name: 'Confirm and continue' }));
  const results = await screen.findByRole('dialog', { name: 'Grocery List Results' });

  expect(addMock.mock.calls.map(([, command]) => command.mealPlanRecipeOccurrenceId))
    .toEqual(['019a0000-0000-7000-8000-000000000014', secondOccurrenceId, thirdOccurrenceId]);
  expect(addMock.mock.calls.map(([, command]) => command.confirmRepeat)).toEqual([false, false, true]);
  expect(new Set(addMock.mock.calls.map(([, command]) => command.commandId)).size).toBe(3);
  expect(within(results).getAllByRole('listitem').map((row) => row.textContent))
    .toEqual(expect.arrayContaining([
      expect.stringContaining('First Lunch'),
      expect.stringContaining('First Dinner'),
      expect.stringContaining('Later Dinner'),
    ]));
});

test('backs from the repeat warning to exclude an existing duplicate before proceeding', async () => {
  const range = makeRange([
    { id: firstOccurrenceId, recipeId: firstRecipeId, name: 'tomato soup', mealType: 'lunch', position: 0 },
  ]);
  previewMock.mockResolvedValue(makePreview(firstRecipeId, 'tomato soup', true));
  renderBulkAdd(range);

  const initialReview = await openReview();
  fireEvent.click(within(initialReview).getByRole('button', { name: 'Add to Grocery List' }));
  const repeatDialog = await screen.findByRole('dialog', { name: 'Some recipes are already on the Grocery List' });
  expect(within(repeatDialog).getByText(/Already on the Grocery List/)).toBeVisible();
  fireEvent.click(within(repeatDialog).getByRole('button', { name: 'Back to review' }));

  const review = await screen.findByRole('dialog', { name: 'Add Recipes to Grocery List' });
  fireEvent.click(within(review).getByRole('button', { name: 'Exclude Tomato Soup from Grocery List' }));
  expect(within(review).getByRole('status')).toHaveTextContent('No recipes remain selected to add.');
  expect(within(review).getByRole('button', { name: 'Add to Grocery List' })).toBeDisabled();
  expect(addMock).not.toHaveBeenCalled();
});

test('continues after a successful addition and retries an uncertain result with the same command', async () => {
  const range = makeRange([
    { id: firstOccurrenceId, recipeId: firstRecipeId, name: 'tomato soup', mealType: 'lunch', position: 0 },
    { id: secondOccurrenceId, recipeId: secondRecipeId, name: 'lentil soup', mealType: 'dinner', position: 0 },
  ]);
  previewMock.mockImplementation(async (recipeId: string) => makePreview(
    recipeId,
    recipeId === firstRecipeId ? 'tomato soup' : 'lentil soup',
  ));
  addMock.mockResolvedValueOnce({
    commandId: '019a0000-0000-7000-8000-000000000021',
    resultListVersion: 1,
    resultIds: [],
  }).mockRejectedValueOnce(new GroceryListApiError('Response lost.', 0))
    .mockResolvedValueOnce({
      commandId: '019a0000-0000-7000-8000-000000000022',
      resultListVersion: 2,
      resultIds: [],
    });
  renderBulkAdd(range);

  const review = await openReview();
  fireEvent.click(within(review).getByRole('button', { name: 'Add to Grocery List' }));
  const processing = await screen.findByRole('dialog', { name: 'Adding recipes to Grocery List' });
  fireEvent.click(await within(processing).findByRole('button', { name: 'Retry original command' }));
  expect(within(processing).getByRole('progressbar', { name: 'Recipe addition progress' }))
    .toHaveAttribute('value', '1');

  const results = await screen.findByRole('dialog', { name: 'Grocery List Results' });
  expect(addMock).toHaveBeenCalledTimes(3);
  expect(addMock.mock.calls[2]).toEqual(addMock.mock.calls[1]);
  expect(addMock.mock.calls[0]?.[1].commandId).not.toBe(addMock.mock.calls[1]?.[1].commandId);
  expect(within(results).getAllByRole('img', { name: 'Added to Grocery List' })).toHaveLength(2);
  expect(within(results).getByRole('progressbar', { name: 'Recipe addition progress' }))
    .toHaveAttribute('value', '2');
  expect(within(results).queryByText(/ — Added/)).not.toBeInTheDocument();
});

test('resumes an uncertain occurrence with the original command after the page is reloaded', async () => {
  const range = makeRange([
    { id: firstOccurrenceId, recipeId: firstRecipeId, name: 'tomato soup', mealType: 'lunch', position: 0 },
  ]);
  addMock.mockRejectedValueOnce(new GroceryListApiError('Response lost.', 0))
    .mockResolvedValueOnce({
      commandId: '019a0000-0000-7000-8000-000000000023',
      resultListVersion: 1,
      resultIds: [],
    });
  const page = renderBulkAdd(range);
  const review = await openReview();
  fireEvent.click(within(review).getByRole('button', { name: 'Add to Grocery List' }));
  const processing = await screen.findByRole('dialog', { name: 'Adding recipes to Grocery List' });
  await within(processing).findByRole('button', { name: 'Retry original command' });
  page.unmount();

  renderBulkAdd(range);
  const resumed = await screen.findByRole('dialog', { name: 'Adding recipes to Grocery List' });
  fireEvent.click(await within(resumed).findByRole('button', { name: 'Retry original command' }));
  await screen.findByRole('dialog', { name: 'Grocery List Results' });
  expect(addMock).toHaveBeenCalledTimes(2);
  expect(addMock.mock.calls[1]).toEqual(addMock.mock.calls[0]);
});

test('reports unavailable and ineligible occurrences without adding them', async () => {
  const range = makeRange([
    {
      id: firstOccurrenceId, recipeId: firstRecipeId, name: 'archived soup',
      mealType: 'dinner', position: 0, isArchived: true,
    },
    {
      id: secondOccurrenceId, recipeId: secondRecipeId, name: 'empty soup',
      mealType: 'lunch', position: 0, dateOffset: 1,
    },
  ]);
  previewMock.mockResolvedValue({ ...makePreview(secondRecipeId, 'empty soup'), included: [] });
  renderBulkAdd(range);

  const review = await openReview();
  fireEvent.click(within(review).getByRole('button', { name: 'Add to Grocery List' }));

  const results = await screen.findByRole('dialog', { name: 'Grocery List Results' });
  const rows = within(results).getAllByRole('listitem').map((row) => row.textContent);
  expect(rows[0]).toContain('This recipe is archived. Restore it before adding it to the Grocery List.');
  expect(rows[1]).toContain('This recipe has no eligible ingredients. Nothing was added.');
  expect(addMock).not.toHaveBeenCalled();
});

test('reports an empty week without opening the bulk review', async () => {
  renderBulkAdd(makeRange([]));
  fireEvent.click(screen.getByRole('button', { name: 'Add all to Grocery List' }));

  expect(await screen.findByRole('status')).toHaveTextContent('No recipes are planned for this week.');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(previewMock).not.toHaveBeenCalled();
  expect(addMock).not.toHaveBeenCalled();
});
