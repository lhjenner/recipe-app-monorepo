import { expect, test } from 'vitest';
import { formatWeightKg } from '../../../src/features/food-diary/models/weightDisplay';

test('formats trend values to one decimal with midpoint ties away from zero', () => {
  expect(formatWeightKg(78.642857)).toBe('78.6');
  expect(formatWeightKg(79.55)).toBe('79.6');
  expect(formatWeightKg(-79.55)).toBe('-79.6');
});
