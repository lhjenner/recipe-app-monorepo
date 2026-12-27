import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import GroceryCommonItemsModal from '../../../src/features/grocery-list/components/GroceryCommonItemsModal';
import type { GrocerySavedItem } from '../../../src/features/grocery-list/services/groceryListApi';
import { GroceryListApiError } from '../../../src/features/grocery-list/services/groceryListApi';

const mocks = vi.hoisted(() => ({
  addCommonItems: vi.fn(),
  createCommonItem: vi.fn(),
  deleteCommonItem: vi.fn(),
  updateCommonItemQuantity: vi.fn(),
  useGroceryIngredientOptions: vi.fn(),
}));

vi.mock('../../../src/features/grocery-list/hooks/useGroceryIngredientOptions', () => ({
  useGroceryIngredientOptions: mocks.useGroceryIngredientOptions,
}));

vi.mock('../../../src/features/grocery-list/services/groceryListApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/grocery-list/services/groceryListApi')>(),
  addCommonItems: mocks.addCommonItems,
  createCommonItem: mocks.createCommonItem,
  deleteCommonItem: mocks.deleteCommonItem,
  updateCommonItemQuantity: mocks.updateCommonItemQuantity,
}));

const item: GrocerySavedItem = {
  id: '00000000-0000-7000-8000-000000000001',
  ingredientId: null,
  name: 'oats',
  quantity: 2,
  version: 7,
};

function renderModal(items: GrocerySavedItem[] = []) {
  const onClose = vi.fn();
  const onReload = vi.fn();
  const onGroceryReload = vi.fn();
  render(
    <GroceryCommonItemsModal
      items={items}
      isLoading={false}
      error={null}
      isStale={false}
      listVersion={3}
      onReload={onReload}
      onGroceryReload={onGroceryReload}
      onClose={onClose}
    />,
  );
  return { onClose, onReload, onGroceryReload };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useGroceryIngredientOptions.mockReturnValue({ items: [], error: null });
  mocks.createCommonItem.mockResolvedValue(item);
  mocks.updateCommonItemQuantity.mockResolvedValue({ ...item, quantity: 3, version: 8 });
  mocks.deleteCommonItem.mockResolvedValue(undefined);
  mocks.addCommonItems.mockResolvedValue({
    commandId: '00000000-0000-7000-8000-000000000010',
    resultListVersion: 4,
    resultIds: [item.id],
  });
});

test('saves typed Common entries as ad-hoc items with quantity one', async () => {
  const { onReload } = renderModal();
  const name = screen.getByRole('combobox', { name: 'Name' });
  fireEvent.change(name, { target: { value: 'rolled oats' } });
  fireEvent.blur(name);
  fireEvent.click(screen.getByRole('button', { name: 'Save Common item' }));

  await waitFor(() => expect(mocks.createCommonItem).toHaveBeenCalledWith({
    commandId: expect.any(String),
    name: 'Rolled Oats',
    quantity: 1,
    ingredientId: null,
  }));
  expect(onReload).toHaveBeenCalledOnce();
});

test('requires selection for promotion and saves item-specific quantity changes', async () => {
  const { onReload, onGroceryReload, onClose } = renderModal([item]);
  const addSelected = screen.getByRole('button', { name: 'Add selected to Grocery List' });
  expect(addSelected).toBeDisabled();

  const increase = screen.getByRole('button', { name: 'Increase quantity for Oats' });
  fireEvent.click(increase);
  await waitFor(() => expect(mocks.updateCommonItemQuantity).toHaveBeenCalledWith(item.id, {
    commandId: expect.any(String),
    expectedItemVersion: 7,
    quantity: 3,
  }));
  expect(onReload).toHaveBeenCalledOnce();

  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Oats' }));
  expect(addSelected).toBeEnabled();
  fireEvent.click(addSelected);
  await waitFor(() => expect(mocks.addCommonItems).toHaveBeenCalledWith(expect.objectContaining({
    expectedListVersion: 3,
    items: [{ id: item.id, expectedVersion: 8 }],
  })));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onGroceryReload).toHaveBeenCalledOnce();
});

test('reviews duplicate Common promotion and skips the duplicate without removing the saved entry', async () => {
  const secondItem: GrocerySavedItem = {
    ...item,
    id: '00000000-0000-7000-8000-000000000002',
    name: 'tea',
    version: 9,
  };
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
  mocks.addCommonItems.mockRejectedValueOnce(
    new GroceryListApiError('Review duplicates', 409, {}, [duplicate]),
  );
  const { onReload, onGroceryReload, onClose } = renderModal([item, secondItem]);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Oats' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Tea' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add selected to Grocery List' }));

  await screen.findByRole('dialog', { name: 'Review matching grocery items' });
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Skip duplicates and add other items' }));

  await waitFor(() => expect(mocks.addCommonItems).toHaveBeenCalledTimes(2));
  expect(mocks.addCommonItems.mock.calls[1][0]).toMatchObject({
    reviewedDuplicates: [duplicate],
    skippedItemIds: [item.id],
  });
  expect(onReload).toHaveBeenCalledOnce();
  expect(onGroceryReload).toHaveBeenCalledOnce();
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(screen.queryByRole('dialog', { name: 'Review matching grocery items' })).not.toBeInTheDocument();
  expect(screen.getByText('Oats')).toBeInTheDocument();
});

test('preserves a dirty quantity and does not overwrite a newer saved version', async () => {
  const props = {
    items: [item],
    isLoading: false,
    error: null,
    isStale: false,
    listVersion: 3,
    onReload: vi.fn(),
    onGroceryReload: vi.fn(),
    onClose: vi.fn(),
  };
  const { rerender } = render(<GroceryCommonItemsModal {...props} />);
  const quantity = screen.getByRole('spinbutton', { name: 'Quantity for Oats' });
  fireEvent.change(quantity, { target: { value: '4' } });

  rerender(<GroceryCommonItemsModal {...props} items={[{ ...item, quantity: 3, version: 8 }]} />);
  expect(quantity).toHaveValue(4);
  expect(screen.getByText(/Common Items changed elsewhere/)).toBeVisible();
  fireEvent.blur(quantity);

  expect(mocks.updateCommonItemQuantity).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Discard quantity drafts and use latest values' }));
  expect(quantity).toHaveValue(3);
  expect(screen.queryByText(/Common Items changed elsewhere/)).not.toBeInTheDocument();
});

test('allows an explicit review to retain and save a quantity draft against the latest version', async () => {
  const props = {
    items: [item],
    isLoading: false,
    error: null,
    isStale: false,
    listVersion: 3,
    onReload: vi.fn(),
    onGroceryReload: vi.fn(),
    onClose: vi.fn(),
  };
  const { rerender } = render(<GroceryCommonItemsModal {...props} />);
  const quantity = screen.getByRole('spinbutton', { name: 'Quantity for Oats' });
  fireEvent.change(quantity, { target: { value: '4' } });
  rerender(<GroceryCommonItemsModal {...props} items={[{ ...item, quantity: 3, version: 8 }]} />);

  expect(screen.getByText('Latest saved quantity: 3')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Keep quantity drafts after review' }));
  expect(quantity).toHaveValue(4);
  fireEvent.blur(quantity);
  await waitFor(() => expect(mocks.updateCommonItemQuantity).toHaveBeenCalledWith(item.id, {
    commandId: expect.any(String),
    expectedItemVersion: 8,
    quantity: 4,
  }));
});

test('retries an uncertain create with the original command', async () => {
  mocks.createCommonItem.mockRejectedValueOnce(new GroceryListApiError('Connection lost', 0));
  renderModal();
  fireEvent.change(screen.getByRole('combobox', { name: 'Name' }), { target: { value: 'oats' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Common item' }));
  const retry = await screen.findByRole('button', { name: 'Retry original request' });
  expect(screen.getByRole('combobox', { name: 'Name' })).toHaveValue('oats');
  fireEvent.click(retry);

  await waitFor(() => expect(mocks.createCommonItem).toHaveBeenCalledTimes(2));
  expect(mocks.createCommonItem.mock.calls[1][0]).toEqual(mocks.createCommonItem.mock.calls[0][0]);
});

test('refreshes both collections after a stale promotion', async () => {
  mocks.addCommonItems.mockRejectedValueOnce(new GroceryListApiError('Common item changed', 409));
  const { onReload, onGroceryReload, onClose } = renderModal([item]);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Oats' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add selected to Grocery List' }));

  expect(await screen.findByText('Common item changed')).toBeVisible();
  expect(onReload).toHaveBeenCalledOnce();
  expect(onGroceryReload).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
});

test('closes after successfully retrying an uncertain promotion', async () => {
  mocks.addCommonItems.mockRejectedValueOnce(new GroceryListApiError('Connection lost', 0));
  const { onClose, onGroceryReload } = renderModal([item]);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Select Oats' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add selected to Grocery List' }));
  const retry = await screen.findByRole('button', { name: 'Retry original request' });
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(retry);

  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onGroceryReload).toHaveBeenCalledOnce();
  expect(mocks.addCommonItems.mock.calls[1][0]).toEqual(mocks.addCommonItems.mock.calls[0][0]);
});
