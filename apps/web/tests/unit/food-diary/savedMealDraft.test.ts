import { expect, test } from 'vitest';
import { amountLabel, copySavedMealItems, ingredientAmount, validateDraftEntry } from '../../../src/features/food-diary/models/savedMealDraft';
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

test('preserves fractional units when copying a saved meal', () => {
  const units = { ...item, requestedAmountJson: '{"basis":"units","units":"0.5"}' };
  const copied = copySavedMealItems([units], [{ id: item.ingredientId!, name: 'Oats' }], [])[0];
  expect(validateDraftEntry(copied.entry)).toBe('');
  expect(copied.entry.requestedAmountJson).toBe(units.requestedAmountJson);
  expect(copied.amountLabel).toBe('0.5 units');
  expect(amountLabel({ ...units, requestedAmountJson: '{"basis":"units","units":"1"}' })).toBe('1 unit');
});

test('accepts exactly representable fractional unit counts', () => {
  expect(validateDraftEntry({ ...item, requestedAmountJson: '{"basis":"units","units":"1/2"}' })).toBe('');
});

test.each(['grams', 'servings', 'units'] as const)('normalizes a leading decimal point for %s', (basis) => {
  const amount = ingredientAmount(basis, '.5');
  const entry = { ...item, requestedAmountJson: JSON.stringify(amount) };
  expect(validateDraftEntry(entry)).toBe('');
  expect(amount).toEqual(basis === 'grams' ? { basis, grams: 0.5 }
    : basis === 'servings' ? { basis, servings: '0.5' } : { basis, units: '0.5' });
  expect(amountLabel(entry)).toBe(basis === 'grams' ? '0.5 g' : `0.5 ${basis}`);
});

test.each(['0', '-1', '0.1234', '100001', '1/3', '1/400', '1/10000000000000'])('rejects invalid unit counts: %s', (units) => {
  expect(validateDraftEntry({ ...item, requestedAmountJson: JSON.stringify({ basis: 'units', units }) }))
    .toMatch(/amount/i);
});
