import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useCommonItems } from '../../../src/features/grocery-list/hooks/useCommonItems';
import { getCommonItems, type GrocerySavedItem } from '../../../src/features/grocery-list/services/groceryListApi';

vi.mock('../../../src/features/grocery-list/services/groceryListApi', () => ({
  getCommonItems: vi.fn(),
}));

const read = vi.mocked(getCommonItems);
const item: GrocerySavedItem = {
  id: '00000000-0000-7000-8000-000000000001',
  ingredientId: null,
  name: 'Oats',
  quantity: 1,
  version: 1,
};

beforeEach(() => {
  vi.useFakeTimers();
  read.mockReset();
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
});

afterEach(() => vi.useRealTimers());

test('preserves the last collection after a failed check and clears staleness on recovery', async () => {
  read.mockResolvedValueOnce([item])
    .mockRejectedValueOnce(new Error('Connection lost'))
    .mockResolvedValue([{ ...item, quantity: 2, version: 2 }]);
  const { result } = renderHook(() => useCommonItems());
  await act(async () => {});

  await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
  expect(result.current.data).toEqual([item]);
  expect(result.current.isStale).toBe(true);
  expect(result.current.error).toBe('Connection lost');

  await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
  expect(result.current.data?.[0].quantity).toBe(2);
  expect(result.current.isStale).toBe(false);
  expect(result.current.error).toBeNull();
});

test('pauses while hidden and refreshes on visibility return', async () => {
  read.mockResolvedValue([item]);
  renderHook(() => useCommonItems());
  await act(async () => {});

  act(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(30_000);
  });
  expect(read).toHaveBeenCalledTimes(1);
  await act(async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(read).toHaveBeenCalledTimes(2);
});
