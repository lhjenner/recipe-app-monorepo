import { expect, test } from 'vitest';
import { groupGroceryItems } from '../../../src/features/grocery-list/models/groceryGrouping';
import type { GroceryItem } from '../../../src/features/grocery-list/services/groceryListApi';

const storeId = '00000000-0000-7000-8000-000000000001';

function item(
  id: string,
  name: string,
  storeMappings: GroceryItem['storeMappings'] = [],
): GroceryItem {
  return {
    id,
    ingredientId: null,
    name,
    note: null,
    state: 'outstanding',
    dimension: null,
    countLabel: null,
    requirementAmount: null,
    requirementUnit: null,
    outstandingPurchaseQuantity: 1,
    purchaseUnit: 'item',
    ingredientVersion: null,
    storeMappings,
    adHocStoreId: null,
    adHocDepartmentId: null,
    adHocDepartmentName: null,
    contributions: [],
  };
}

test('groups mapped, not-stocked, and unmapped items for the selected store', () => {
  const grouped = groupGroceryItems([
    item('00000000-0000-7000-8000-000000000003', 'zucchini', [
      { storeId, state: 'mapped', departmentId: null, departmentName: 'Produce' },
    ]),
    item('00000000-0000-7000-8000-000000000002', 'pear', [
      { storeId, state: 'notStocked', departmentId: null, departmentName: null },
    ]),
    item('00000000-0000-7000-8000-000000000001', 'apples'),
  ], storeId);

  expect(grouped.map((group) => group.name)).toEqual([
    'Produce',
    'Uncategorised',
    'Not stocked here',
  ]);
  expect(grouped[0].items.map((groceryItem) => groceryItem.name)).toEqual(['zucchini']);
});

test('prioritises Produce and puts unmapped and not-stocked items after alphabetical departments', () => {
  const mapped = (name: string): GroceryItem['storeMappings'] => [
    { storeId, state: 'mapped', departmentId: null, departmentName: name },
  ];
  const grouped = groupGroceryItems([
    item('1', 'unmapped'),
    item('2', 'frozen', mapped('frozen')),
    item('3', 'not stocked', [{ storeId, state: 'notStocked', departmentId: null, departmentName: null }]),
    item('4', 'baking', mapped(' baking')),
    item('5', 'vegetables', mapped(' PRODUCE ')),
    item('6', 'butter', mapped('dairy')),
    item('7', 'apples', mapped(' PRODUCE ')),
  ], storeId);

  expect(grouped.map((group) => group.name)).toEqual([
    ' PRODUCE ', ' Baking', 'Dairy', 'Frozen', 'Uncategorised', 'Not stocked here',
  ]);
  expect(grouped[0].items.map((groceryItem) => groceryItem.name)).toEqual(['apples', 'vegetables']);
});

test('sorts department numbers numerically while preserving alphabetical order', () => {
  const grouped = groupGroceryItems([
    item('1', 'tea', [{ storeId, state: 'mapped', departmentId: null, departmentName: 'Pantry' }]),
    item('2', 'milk', [{ storeId, state: 'mapped', departmentId: null, departmentName: 'Dairy' }]),
    item('3', 'one', [{ storeId, state: 'mapped', departmentId: null, departmentName: 'Aisle 1' }]),
    item('4', 'eleven', [{ storeId, state: 'mapped', departmentId: null, departmentName: 'Aisle 11' }]),
    item('5', 'two', [{ storeId, state: 'mapped', departmentId: null, departmentName: 'Aisle 2' }]),
    item('6', 'two b', [{ storeId, state: 'mapped', departmentId: null, departmentName: 'Aisle 2b' }]),
  ], storeId);

  expect(grouped.map((group) => group.name)).toEqual([
    'Aisle 1', 'Aisle 2', 'Aisle 2b', 'Aisle 11', 'Dairy', 'Pantry',
  ]);
  expect(groupGroceryItems(grouped.flatMap((group) => group.items), null).map((group) => group.name))
    .toEqual(['Uncategorised']);
});

test('uses stable item IDs to break case-insensitive name ties', () => {
  const grouped = groupGroceryItems([
    item('00000000-0000-7000-8000-000000000002', 'apples'),
    item('00000000-0000-7000-8000-000000000001', 'Apples'),
  ], null);

  expect(grouped[0].items.map((groceryItem) => groceryItem.id)).toEqual([
    '00000000-0000-7000-8000-000000000001',
    '00000000-0000-7000-8000-000000000002',
  ]);
});
