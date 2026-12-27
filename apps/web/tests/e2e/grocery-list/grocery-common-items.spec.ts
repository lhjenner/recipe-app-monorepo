import { expect, test } from '@playwright/test';
import type {
  GroceryCommonItemsAddCommand,
  GrocerySavedItem,
  GrocerySavedItemCreateCommand,
  GrocerySavedItemQuantityCommand,
} from '../../../src/features/grocery-list/services/groceryListApi.ts';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { groceryList, mockGroceryApi } from '../support/mockGroceryApi.ts';
import { mockIngredientApi } from '../support/mockIngredientListApi.ts';

for (const width of [390, 1280]) {
  test(`saves, updates, promotes and deletes a Common item at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await mockAuthApi(page, { hasSession: true });
    await mockGroceryApi(page);
    await mockIngredientApi(page, []);

    const saved: GrocerySavedItem[] = [];
    const list = structuredClone(groceryList);
    let promotion: GroceryCommonItemsAddCommand | null = null;
    await page.route('**/api/grocery-list', (route) => route.fulfill({ json: list }));
    await page.route('**/api/grocery-list/common-items', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ json: saved });
        return;
      }
      const request = route.request().postDataJSON() as GrocerySavedItemCreateCommand;
      saved.push({
        id: '00000000-0000-7000-8000-000000000601',
        ingredientId: request.ingredientId,
        name: request.name,
        quantity: request.quantity,
        version: 1,
      });
      await route.fulfill({ status: 201, json: saved[0] });
    });
    await page.route('**/api/grocery-list/common-items/*', async (route) => {
      if (route.request().method() === 'DELETE') {
        saved.splice(0, 1);
        await route.fulfill({ status: 204 });
        return;
      }
      const request = route.request().postDataJSON() as GrocerySavedItemQuantityCommand;
      expect(request.expectedItemVersion).toBe(saved[0].version);
      saved[0].quantity = request.quantity;
      saved[0].version += 1;
      await route.fulfill({ json: saved[0] });
    });
    await page.route('**/api/grocery-list/common-items/add', async (route) => {
      promotion = route.request().postDataJSON() as GroceryCommonItemsAddCommand;
      list.version += 1;
      await route.fulfill({
        status: 201,
        json: { commandId: promotion.commandId, resultListVersion: list.version, resultIds: [saved[0].id] },
      });
    });

    await page.goto('/grocery-list');
    const openCommonItems = async () => {
      if (width <= 700) await page.getByRole('button', { name: 'Grocery List actions' }).click();
      await page.getByRole('button', { name: 'Common items' }).click();
    };
    await openCommonItems();
    const dialog = page.getByRole('dialog', { name: 'Common Items' });
    await expect(dialog.getByText('No Common Items saved yet.')).toBeVisible();
    const saveButton = dialog.getByRole('button', { name: 'Save Common item' });
    const addButton = dialog.getByRole('button', { name: 'Add selected to Grocery List' });
    const cancelButton = dialog.getByRole('button', { name: 'Cancel' });
    await expect(saveButton.locator('..').getByRole('button')).toHaveText([
      'Save Common item', 'Add selected to Grocery List', 'Cancel',
    ]);
    const [saveBox, addBox, cancelBox] = await Promise.all([
      saveButton.boundingBox(), addButton.boundingBox(), cancelButton.boundingBox(),
    ]);
    if (!saveBox || !addBox || !cancelBox) {
      throw new Error('Common Items action buttons must be visible');
    }
    if (width <= 700) {
      expect(saveBox.y + saveBox.height).toBeLessThanOrEqual(addBox.y);
      expect(addBox.y + addBox.height).toBeLessThanOrEqual(cancelBox.y);
    } else {
      expect(saveBox.x + saveBox.width).toBeLessThanOrEqual(addBox.x);
      expect(addBox.x + addBox.width).toBeLessThanOrEqual(cancelBox.x);
      expect(Math.max(saveBox.y, addBox.y, cancelBox.y)).toBeLessThan(
        Math.min(saveBox.y + saveBox.height, addBox.y + addBox.height, cancelBox.y + cancelBox.height),
      );
    }
    await dialog.getByRole('combobox', { name: 'Name' }).fill('oats');
    await dialog.getByRole('button', { name: 'Save Common item' }).click();
    await expect(dialog.getByText('Oats', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Increase quantity for Oats' }).click();
    await expect(dialog.getByRole('spinbutton', { name: 'Quantity for Oats' })).toHaveValue('2');
    await expect.poll(() => saved[0].quantity).toBe(2);
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await page.reload();
    await openCommonItems();
    await expect(dialog.getByRole('spinbutton', { name: 'Quantity for Oats' })).toHaveValue('2');
    await dialog.getByRole('checkbox', { name: 'Select Oats' }).check();
    await dialog.getByRole('button', { name: 'Add selected to Grocery List' }).click();
    await expect(dialog).toBeHidden();
    expect(promotion).toMatchObject({ items: [{ id: saved[0].id, expectedVersion: 2 }] });
    await openCommonItems();
    await expect(dialog.getByRole('spinbutton', { name: 'Quantity for Oats' })).toHaveValue('2');
    const deleteButton = dialog.getByRole('button', { name: 'Delete Oats from Common Items' });
    const deleteIcon = deleteButton.locator('svg');
    const deleteText = deleteButton.getByText('Delete', { exact: true });
    if (width <= 700) {
      await expect(deleteIcon).toBeVisible();
      await expect(deleteText).toBeHidden();
      const bounds = await deleteButton.boundingBox();
      expect(bounds!.width).toBeGreaterThanOrEqual(44);
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
    } else {
      await expect(deleteIcon).toBeHidden();
      await expect(deleteText).toBeVisible();
    }
    await deleteButton.click();
    await expect(dialog.getByText('No Common Items saved yet.')).toBeVisible();
  });
}
