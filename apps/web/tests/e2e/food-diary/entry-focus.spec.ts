import { expect, test } from '@playwright/test';
import { mockSavedMeals } from '../support/mockSavedMeals.ts';

for (const activation of ['click', 'tap', 'Enter'] as const) {
  test.describe(`Add item via ${activation}`, () => {
    test.use({
      hasTouch: activation === 'tap',
      viewport: { width: activation === 'tap' ? 390 : 1280, height: 900 },
    });

    test('accepts .5, returns selector focus and shows unknown energy only once per entry', async ({ page }) => {
      const state = await mockSavedMeals(page);
      await page.goto('/food-diary');
      await page.getByRole('button', { name: 'Add Entry', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Add Meal', exact: true });
      const ingredient = dialog.getByRole('combobox', { name: 'Ingredient', exact: true });
      await ingredient.click();
      await dialog.getByRole('option', { name: 'Oats', exact: true }).click();
      await dialog.getByLabel('Amount basis', { exact: true }).selectOption('units');
      await dialog.getByLabel('Amount', { exact: true }).fill('.5');
      const add = dialog.getByRole('button', { name: 'Add item', exact: true });
      if (activation === 'Enter') {
        await add.focus();
        await add.press('Enter');
      } else if (activation === 'tap') {
        await add.tap();
      } else {
        await add.click();
      }
      await expect(ingredient).toBeFocused();
      await expect(ingredient).toHaveValue('');
      await expect(dialog.getByRole('list', { name: 'Meal entries' })).toContainText('0.5 units');
      await dialog.getByRole('button', { name: 'Add to diary', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      expect(JSON.parse(state.diaryWrites[0].entries[0].requestedAmountJson))
        .toEqual({ basis: 'units', units: '0.5' });
      const recorded = page.getByRole('region', { name: 'Recorded meals' });
      await expect(recorded.getByRole('list').getByText('Unknown', { exact: true })).toBeVisible();
      await expect(recorded.getByRole('list').getByText('Energy unknown', { exact: true })).toHaveCount(0);
      await expect(recorded.getByText('Total: Energy unknown', { exact: true })).toBeVisible();
    });
  });
}
