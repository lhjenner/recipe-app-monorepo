import { expect, test, type Locator } from '@playwright/test';
import { diaryProfileIds, mockSavedMeals, sampleSavedMeal } from '../support/mockSavedMeals.ts';

async function addIngredient(dialog: Locator) {
  await dialog.getByRole('combobox', { name: 'Ingredient', exact: true }).click();
  await dialog.getByRole('option', { name: 'Oats', exact: true }).click();
  await dialog.getByLabel('Amount', { exact: true }).fill('75');
  await dialog.getByRole('button', { name: 'Add item', exact: true }).click();
}

async function addDrink(dialog: Locator) {
  await dialog.getByLabel('Food type').selectOption('freeText');
  await dialog.getByLabel('Description', { exact: true }).fill('Drink');
  await dialog.getByLabel('Manual energy (optional)').fill('418.4');
  await dialog.getByLabel('Manual energy unit').selectOption('kJ');
  await dialog.getByRole('button', { name: 'Add item', exact: true }).click();
}

async function addSavedMeal(dialog: Locator, name: string) {
  await dialog.getByLabel('Food type').selectOption('savedMeal');
  await dialog.getByRole('combobox', { name: 'Saved meal', exact: true }).click();
  await dialog.getByRole('option', { name, exact: true }).click();
  await dialog.getByRole('button', { name: 'Add item', exact: true }).click();
}

for (const width of [1280, 390, 320]) {
  test(`creates, reuses, edits and deletes saved meals independently at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await mockSavedMeals(page);
    await page.goto('/food-diary');
    const add = page.getByRole('button', { name: 'Add Entry', exact: true });
    const create = page.getByRole('button', { name: 'Create Meal', exact: true });
    const edit = page.getByRole('button', { name: 'Edit Meals', exact: true });
    await expect(create).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await create.evaluate((element) => getComputedStyle(element).backgroundColor))
      .toBe(await add.evaluate((element) => getComputedStyle(element).backgroundColor));
    const bounds = await Promise.all([add, create, edit].map((button) => button.boundingBox()));
    expect(Math.abs(bounds[1]!.y - bounds[2]!.y)).toBeLessThan(2);
    expect(bounds[1]!.x + bounds[1]!.width).toBeLessThanOrEqual(bounds[2]!.x);
    if (width <= 700) {
      const actions = page.getByRole('group', { name: 'Meal actions', exact: true });
      await expect(actions.getByRole('button')).toHaveText(['Create Meal', 'Edit Meals']);
      const [row, createBounds, editBounds, addBounds, empty] = await Promise.all([
        actions, create, edit, add, page.getByText('No meals recorded for this date.', { exact: true }),
      ].map((locator) => locator.boundingBox()));
      expect(Math.abs(createBounds!.width - editBounds!.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(createBounds!.x - row!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(editBounds!.x + editBounds!.width - row!.x - row!.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(addBounds!.x - row!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(addBounds!.width - row!.width)).toBeLessThanOrEqual(1);
      expect(addBounds!.y).toBeGreaterThanOrEqual(empty!.y + empty!.height);
    } else {
      const [profile, date, graph] = await Promise.all([
        page.getByLabel('Profile', { exact: true }), page.getByLabel('Date', { exact: true }),
        page.getByRole('button', { name: 'View Graph', exact: true }),
      ].map((locator) => locator.boundingBox()));
      expect(bounds[1]!.y).toBeGreaterThanOrEqual(profile!.y + profile!.height);
      expect(Math.abs(bounds[1]!.x - profile!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(bounds[1]!.width - bounds[2]!.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(bounds[1]!.width - graph!.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(graph!.x + graph!.width - date!.x - date!.width)).toBeLessThanOrEqual(1);
    }

    await create.click();
    const composer = page.getByRole('dialog', { name: 'Create Meal', exact: true });
    await expect(composer.getByLabel('Time', { exact: true })).toHaveCount(0);
    await expect(composer.getByRole('button', { name: 'Add to diary' })).toHaveCount(0);
    await composer.getByLabel('Meal name').fill('usual lunch');
    await addIngredient(composer);
    await composer.getByRole('button', { name: 'Save As Meal', exact: true }).click();
    await expect(composer.getByRole('alert')).toContainText('at least two');
    await composer.getByLabel('Food type').selectOption('recipe');
    await composer.getByRole('combobox', { name: 'Recipe', exact: true }).click();
    await composer.getByRole('option', { name: 'Soup', exact: true }).click();
    await composer.getByLabel('Recipe servings').fill('1.5');
    await composer.getByRole('button', { name: 'Add item', exact: true }).click();
    await addDrink(composer);
    await composer.getByRole('button', { name: 'Save As Meal', exact: true }).click();
    await expect(composer).toHaveCount(0);
    expect(state.templates).toHaveLength(1);
    expect(state.templates[0].name).toBe('Usual Lunch');
    expect(state.templates[0].items.map((item) => item.kind)).toEqual(['ingredient', 'recipe', 'freeText']);
    expect(state.diaryWrites).toHaveLength(0);
    await page.reload();

    await add.click();
    const diary = page.getByRole('dialog', { name: 'Add Meal', exact: true });
    await diary.getByLabel('Time', { exact: true }).fill('08:15');
    await diary.getByLabel('Food type').selectOption('freeText');
    await diary.getByLabel('Description', { exact: true }).fill('Extra');
    await diary.getByRole('button', { name: 'Add item', exact: true }).click();
    await addSavedMeal(diary, 'Usual Lunch');
    await expect(diary.getByRole('list', { name: 'Meal entries' }).getByRole('listitem')).toHaveCount(4);
    await expect(diary.getByLabel('Time', { exact: true })).toHaveValue('08:15');
    await diary.getByRole('button', { name: 'Edit Oats', exact: true }).click();
    await diary.getByLabel('Amount for Oats').fill('100');
    await diary.getByRole('button', { name: 'Save item', exact: true }).click();
    await diary.getByRole('button', { name: 'Add to diary', exact: true }).click();
    await expect(diary).toHaveCount(0);
    expect(JSON.parse(state.templates[0].items[0].requestedAmountJson).grams).toBe(75);
    const logged = state.meals.get(diaryProfileIds[0])![0];
    expect(JSON.parse(logged.entries.find((entry) => entry.kind === 'ingredient')!.requestedAmountJson).grams).toBe(100);
    if (width <= 700) {
      const recorded = page.getByRole('region', { name: 'Recorded meals' });
      await expect(recorded).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const [mealsBounds, addBounds] = await Promise.all([recorded, add].map((locator) => locator.boundingBox()));
      expect(addBounds!.y).toBeGreaterThanOrEqual(mealsBounds!.y + mealsBounds!.height);
    }

    await page.getByLabel('Profile', { exact: true }).selectOption(diaryProfileIds[1]);
    await add.click();
    await addSavedMeal(diary, 'Usual Lunch');
    await diary.getByRole('button', { name: 'Add to diary', exact: true }).click();
    await expect(diary).toHaveCount(0);
    expect(JSON.parse(state.meals.get(diaryProfileIds[1])![0].entries[0].requestedAmountJson).grams).toBe(75);

    await edit.click();
    const manager = page.getByRole('dialog', { name: 'Edit Meals', exact: true });
    await manager.getByRole('button', { name: 'Edit Usual Lunch', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Edit Meal', exact: true });
    await editor.getByLabel('Meal name').fill('updated lunch');
    await editor.getByRole('button', { name: 'Edit Oats', exact: true }).click();
    await editor.getByLabel('Amount for Oats').fill('50');
    await editor.getByRole('button', { name: 'Save item', exact: true }).click();
    await editor.getByRole('button', { name: 'Save As Meal', exact: true }).click();
    await expect(editor).toHaveCount(0);
    await expect(manager.getByText('Updated Lunch', { exact: true })).toBeVisible();
    expect(JSON.parse(logged.entries.find((entry) => entry.kind === 'ingredient')!.requestedAmountJson).grams).toBe(100);
    await manager.getByRole('button', { name: 'Delete Updated Lunch', exact: true }).click();
    const confirmation = page.getByRole('dialog', { name: 'Delete this saved meal?', exact: true });
    await expect(confirmation.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
    await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(state.templates).toHaveLength(1);
    await manager.getByRole('button', { name: 'Delete Updated Lunch', exact: true }).click();
    await expect(confirmation.getByRole('button')).toHaveText(['Delete meal', 'Cancel']);
    await confirmation.getByRole('button', { name: 'Delete meal', exact: true }).click();
    await expect(manager.getByText('No saved meals.', { exact: true })).toBeVisible();
    expect(state.deletedVersions).toEqual([2]);
    expect(state.meals.get(diaryProfileIds[0])).toHaveLength(1);
    expect(state.meals.get(diaryProfileIds[1])).toHaveLength(1);
  });

  test(`saving a template retains the diary draft and safe retries at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await mockSavedMeals(page);
    await page.goto('/food-diary');
    await page.getByRole('button', { name: 'Add Entry', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Add Meal', exact: true });
    await addIngredient(dialog);
    await addDrink(dialog);
    const templateButton = dialog.getByRole('button', { name: 'Save As Meal', exact: true });
    if (width <= 700) {
      const addBounds = await dialog.getByRole('button', { name: 'Add item', exact: true }).boundingBox();
      const templateBounds = await templateButton.boundingBox();
      expect(templateBounds!.y).toBeGreaterThanOrEqual(addBounds!.y + addBounds!.height);
    } else {
      const [addBounds, templateBounds, cancelBounds] = await Promise.all([
        dialog.getByRole('button', { name: 'Add to diary', exact: true }),
        templateButton, dialog.getByRole('button', { name: 'Cancel', exact: true }),
      ].map((button) => button.boundingBox()));
      expect(addBounds!.x + addBounds!.width).toBeLessThanOrEqual(templateBounds!.x);
      expect(templateBounds!.x + templateBounds!.width).toBeLessThanOrEqual(cancelBounds!.x);
    }
    await templateButton.click();
    await dialog.getByLabel('Meal name').fill('usual snack');
    state.failTemplateSave = true;
    await templateButton.click();
    await expect(dialog.getByRole('alert')).toContainText('Could not save the meal template.');
    await expect(dialog.getByLabel('Meal name')).toHaveValue('Usual Snack');
    await expect(dialog.getByRole('list', { name: 'Meal entries' }).getByRole('listitem')).toHaveCount(2);
    state.failTemplateSave = false;
    await templateButton.click();
    await expect(dialog.getByLabel('Meal name')).toHaveCount(0);
    await expect(dialog).toBeVisible();
    expect(state.templates).toHaveLength(1);
    expect(state.diaryWrites).toHaveLength(0);
    state.failDiarySave = true;
    await dialog.getByRole('button', { name: 'Add to diary', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('Retry this draft.');
    state.failDiarySave = false;
    await dialog.getByRole('button', { name: 'Add to diary', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(state.diaryWrites).toHaveLength(2);
    expect(state.diaryWrites[1].commandId).toBe(state.diaryWrites[0].commandId);
  });
}

test('unavailable template sources require explicit correction rather than partial logging', async ({ page }) => {
  const state = await mockSavedMeals(page, [sampleSavedMeal()]);
  state.ingredientAvailable = false;
  await page.goto('/food-diary');
  await page.getByRole('button', { name: 'Add Entry', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add Meal', exact: true });
  await addSavedMeal(dialog, 'Usual Lunch');
  await expect(dialog.getByRole('list', { name: 'Meal entries' }).getByRole('listitem')).toHaveCount(3);
  await expect(dialog.getByRole('alert').filter({ hasText: /Oats.*unavailable/ })).toBeVisible();
  await dialog.getByRole('button', { name: 'Add to diary', exact: true }).click();
  expect(state.diaryWrites).toHaveLength(0);
  await dialog.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Edit Oats', exact: true }) })
    .getByRole('button', { name: 'Remove', exact: true }).click();
  await dialog.getByRole('button', { name: 'Add to diary', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(state.diaryWrites[0].entries.map((entry) => entry.kind)).toEqual(['recipe', 'freeText']);
});

test('failed template loading can be retried and stale edits retain the draft', async ({ page }) => {
  const state = await mockSavedMeals(page, [sampleSavedMeal()]);
  state.failTemplateRead = true;
  await page.goto('/food-diary');
  await page.getByRole('button', { name: 'Edit Meals', exact: true }).click();
  const manager = page.getByRole('dialog', { name: 'Edit Meals', exact: true });
  await expect(manager.getByRole('alert')).toContainText('Could not load saved meals.');
  await expect(manager.getByText('No saved meals.', { exact: true })).toHaveCount(0);
  state.failTemplateRead = false;
  await manager.getByRole('button', { name: 'Retry loading meals', exact: true }).click();
  await manager.getByRole('button', { name: 'Edit Usual Lunch', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit Meal', exact: true });
  await editor.getByLabel('Meal name').fill('my pending name');
  state.templates[0].version += 1;
  await editor.getByRole('button', { name: 'Save As Meal', exact: true }).click();
  await expect(editor.getByRole('alert')).toContainText('changed');
  await expect(editor.getByLabel('Meal name')).toHaveValue('My Pending Name');
  await expect(editor.getByRole('list', { name: 'Meal entries' }).getByRole('listitem')).toHaveCount(3);
  expect(state.templates[0].name).toBe('Usual Lunch');
  await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(editor).toHaveCount(0);
});
