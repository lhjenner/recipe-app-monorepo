import { expect, test } from 'vitest';
import { copySavedMealItems, validateDraftEntry } from '../../../src/features/food-diary/models/savedMealDraft';
import type { SavedMealItem } from '../../../src/features/food-diary/services/diaryApi';

const item: SavedMealItem = {
  id: '019a0000-0000-7000-8000-000000000001', position: 0, kind: 'ingredient',
  ingredientId: '019a0000-0000-7000-8000-000000000002', recipeId: null,
  displayDescription: 'Oats', requestedAmountJson: '{"basis":"grams","grams":75}',
};

test('copies all items independently and reports unavailable sources without silently omitting them', () => {
  const result = copySavedMealItems([item, { ...item, id: 'other', displayDescription: 'Missing', ingredientId: 'missing' }], [], []);
  expect(result).toHaveLength(2);
  expect(result[0].issue).toMatch(/unavailable/i);
  expect(result[1].issue).toMatch(/unavailable/i);
  expect(result[0].entry).not.toBe(item);
});

test('detects malformed and invalid amounts without throwing', () => {
  expect(validateDraftEntry({ ...item, requestedAmountJson: '{' })).toMatch(/amount/i);
  expect(validateDraftEntry({ ...item, requestedAmountJson: '{"basis":"grams","grams":0}' })).toMatch(/amount/i);
  expect(validateDraftEntry(item)).toBe('');
  expect(validateDraftEntry({ ...item, requestedAmountJson: '{"basis":"servings","servings":"0.1234"}' }))
    .toMatch(/amount/i);
});
