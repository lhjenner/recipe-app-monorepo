import { expect, test } from '@playwright/test';
import { diaryProfileIds, mockSavedMeals } from '../support/mockSavedMeals.ts';

for (const width of [1280, 390]) {
  test(`creates, edits and reuses fractional unit amounts at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await mockSavedMeals(page);
    await page.goto('/food-diary');
    await page.getByRole('button', { name: 'Create Meal', exact: true }).click();
    const create = page.getByRole('dialog', { name: 'Create Meal', exact: true });
    await create.getByLabel('Meal name').fill('Counted breakfast');
    await create.getByRole('combobox', { name: 'Ingredient', exact: true }).click();
    await create.getByRole('option', { name: 'Oats', exact: true }).click();
    await create.getByLabel('Amount basis', { exact: true }).selectOption('units');
    await create.getByLabel('Amount', { exact: true }).fill('0.5');
    await create.getByRole('button', { name: 'Add item', exact: true }).click();
    await expect(create.getByRole('list', { name: 'Meal entries' })).toContainText('0.5 units');
    await create.getByLabel('Food type').selectOption('freeText');
    await create.getByLabel('Description', { exact: true }).fill('Water');
    await create.getByRole('button', { name: 'Add item', exact: true }).click();
    await create.getByRole('button', { name: 'Save As Meal', exact: true }).click();
    await expect(create).toHaveCount(0);

    await page.getByRole('button', { name: 'Edit Meals', exact: true }).click();
    await page.getByRole('button', { name: 'Edit Counted Breakfast', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Edit Meal', exact: true });
    await editor.getByRole('button', { name: 'Edit Oats', exact: true }).click();
    await expect(editor.getByLabel('Amount basis', { exact: true }).last()).toHaveValue('units');
    await expect(editor.getByLabel('Amount for Oats')).toHaveValue('0.5');
    await editor.getByLabel('Amount for Oats').fill('0.25');
    await editor.getByRole('button', { name: 'Save item', exact: true }).click();
    await editor.getByRole('button', { name: 'Save As Meal', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await page.getByRole('dialog', { name: 'Edit Meals', exact: true })
      .getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.reload();
    await page.getByRole('button', { name: 'Add Meal', exact: true }).click();
    const diary = page.getByRole('dialog', { name: 'Add Meal', exact: true });
    await diary.getByLabel('Time', { exact: true }).fill('08:15');
    await diary.getByLabel('Food type').selectOption('savedMeal');
    await diary.getByRole('combobox', { name: 'Saved meal', exact: true }).click();
    await diary.getByRole('option', { name: 'Counted Breakfast', exact: true }).click();
    await diary.getByRole('button', { name: 'Add item', exact: true }).click();
    await expect(diary.getByRole('list', { name: 'Meal entries' })).toContainText('0.25 units');
    await diary.getByRole('button', { name: 'Edit Oats', exact: true }).click();
    await expect(diary.getByLabel('Amount basis', { exact: true })).toHaveValue('units');
    await diary.getByLabel('Amount for Oats').fill('0.5');
    await diary.getByRole('button', { name: 'Save item', exact: true }).click();
    await expect(diary.getByLabel('Time', { exact: true })).toHaveValue('08:15');
    await diary.getByRole('button', { name: 'Add to diary', exact: true }).click();
    await expect(diary).toHaveCount(0);
    expect(JSON.parse(state.templates[0].items[0].requestedAmountJson)).toEqual({ basis: 'units', units: '0.25' });
    expect(JSON.parse(state.meals.get(diaryProfileIds[0])![0].entries[0].requestedAmountJson))
      .toEqual({ basis: 'units', units: '0.5' });
  });
}
