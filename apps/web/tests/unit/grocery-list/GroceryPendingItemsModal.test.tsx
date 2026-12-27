import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import GroceryPendingItemsModal from '../../../src/features/grocery-list/components/GroceryPendingItemsModal';
import {
  GroceryListApiError,
  type GrocerySavedItem,
} from '../../../src/features/grocery-list/services/groceryListApi';

const mocks = vi.hoisted(() => ({
  addPendingItems: vi.fn(),
  createPendingItem: vi.fn(),
  deletePendingItem: vi.fn(),
  updatePendingItemQuantity: vi.fn(),
  useGroceryIngredientOptions: vi.fn(),
}));

vi.mock('../../../src/features/grocery-list/hooks/useGroceryIngredientOptions', () => ({
  useGroceryIngredientOptions: mocks.useGroceryIngredientOptions,
}));

vi.mock('../../../src/features/grocery-list/services/groceryListApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/grocery-list/services/groceryListApi')>(),
  addPendingItems: mocks.addPendingItems,
  createPendingItem: mocks.createPendingItem,
  deletePendingItem: mocks.deletePendingItem,
  updatePendingItemQuantity: mocks.updatePendingItemQuantity,
}));

const oats: GrocerySavedItem = {
  id: '00000000-0000-7000-8000-000000000001',
  ingredientId: null,
  name: 'oats',
  quantity: 2,
  version: 7,
};
const tea: GrocerySavedItem = {
  id: '00000000-0000-7000-8000-000000000002',
  ingredientId: null,
  name: 'tea',
  quantity: 1,
  version: 9,
};

function renderModal(items: GrocerySavedItem[] = [oats, tea]) {
  const props = {
    items,
    isLoading: false,
    error: null,
    isStale: false,
    listVersion: 3,
    onReload: vi.fn(),
    onGroceryReload: vi.fn(),
    onClose: vi.fn(),
  };
  render(<GroceryPendingItemsModal {...props} />);
  return props;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useGroceryIngredientOptions.mockReturnValue({ items: [], error: null });
  mocks.createPendingItem.mockResolvedValue(oats);
  mocks.updatePendingItemQuantity.mockResolvedValue(oats);
  mocks.deletePendingItem.mockResolvedValue(undefined);
  mocks.addPendingItems.mockResolvedValue({
    commandId: '00000000-0000-7000-8000-000000000010',
    resultListVersion: 4,
    resultIds: [oats.id, tea.id],
  });
});

test('promotes every Pending entry with Add all without requiring selection', async () => {
  const props = renderModal();
  fireEvent.click(screen.getByRole('button', { name: 'Add all to Grocery List' }));

  await waitFor(() => expect(mocks.addPendingItems).toHaveBeenCalledWith(expect.objectContaining({
    expectedListVersion: 3,
    items: [
      { id: oats.id, expectedVersion: 7 },
      { id: tea.id, expectedVersion: 9 },
    ],
  })));
  expect(props.onClose).toHaveBeenCalledOnce();
  expect(props.onGroceryReload).toHaveBeenCalledOnce();
});

test('skips a reviewed duplicate and leaves only accepted Pending entries for promotion', async () => {
  const duplicate = {
    entryIndex: 0,
    targetItemId: '00000000-0000-7000-8000-000000000101',
    targetEntryIndex: null,
    existingQuantity: 1,
    increment: 2,
    resultingQuantity: 3,
    itemName: 'Oats',
    purchaseUnit: 'item',
  };
  mocks.addPendingItems.mockRejectedValueOnce(
    new GroceryListApiError('Review duplicates', 409, {}, [duplicate]),
  );
  const props = renderModal();
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Oats' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Tea' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add selected to Grocery List' }));

  await screen.findByRole('dialog', { name: 'Review matching grocery items' });
  fireEvent.click(screen.getByRole('button', { name: 'Skip duplicates and add other items' }));

  await waitFor(() => expect(mocks.addPendingItems).toHaveBeenCalledTimes(2));
  expect(mocks.addPendingItems.mock.calls[1][0]).toMatchObject({
    reviewedDuplicates: [duplicate],
    skippedItemIds: [oats.id],
  });
  expect(props.onGroceryReload).toHaveBeenCalledOnce();
});

test('retries an uncertain quantity update with the original command', async () => {
  mocks.updatePendingItemQuantity.mockRejectedValueOnce(new GroceryListApiError('Connection lost', 0));
  renderModal();
  fireEvent.click(screen.getByRole('button', { name: 'Increase quantity for Oats' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry original request' }));

  await waitFor(() => expect(mocks.updatePendingItemQuantity).toHaveBeenCalledTimes(2));
  expect(mocks.updatePendingItemQuantity.mock.calls[1]).toEqual(mocks.updatePendingItemQuantity.mock.calls[0]);
});

test('retries an uncertain deletion with the original command', async () => {
  mocks.deletePendingItem.mockRejectedValueOnce(new GroceryListApiError('Connection lost', 0));
  renderModal();
  fireEvent.click(screen.getByRole('button', { name: 'Delete Oats from Pending Items' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry original request' }));

  await waitFor(() => expect(mocks.deletePendingItem).toHaveBeenCalledTimes(2));
  expect(mocks.deletePendingItem.mock.calls[1]).toEqual(mocks.deletePendingItem.mock.calls[0]);
});

test('preserves and resolves a quantity draft after a remote change', async () => {
  const props = {
    items: [oats],
    isLoading: false,
    error: null,
    isStale: false,
    listVersion: 3,
    onReload: vi.fn(),
    onGroceryReload: vi.fn(),
    onClose: vi.fn(),
  };
  const { rerender } = render(<GroceryPendingItemsModal {...props} />);
  const quantity = screen.getByRole('spinbutton', { name: 'Quantity for Oats' });
  fireEvent.change(quantity, { target: { value: '4' } });
  rerender(<GroceryPendingItemsModal {...props} items={[{ ...oats, quantity: 3, version: 8 }]} />);

  expect(quantity).toHaveValue(4);
  expect(screen.getByText('Latest saved quantity: 3')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Keep quantity drafts after review' }));
  fireEvent.blur(quantity);
  await waitFor(() => expect(mocks.updatePendingItemQuantity).toHaveBeenCalledWith(
    oats.id,
    expect.objectContaining({ expectedItemVersion: 8, quantity: 4 }),
  ));
});
