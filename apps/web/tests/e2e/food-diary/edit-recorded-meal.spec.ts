import { expect, test } from '@playwright/test';
import type { DiaryMeal, DiaryMealEntryUpdate } from '../../../src/features/food-diary/services/diaryApi.ts';
import { diaryProfileIds, mockSavedMeals, sampleSavedMeal } from '../support/mockSavedMeals.ts';

for (const width of [1280, 390, 320]) {
  test(`edits a prefilled recorded meal without creating another at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    const state = await mockSavedMeals(page);
    const original: DiaryMeal = {
      id: '019a0000-0000-7000-8000-000000000030',
      diaryDate: '2026-12-07', localTime: '08:15:33', mealNumber: 1, version: 7,
      entries: sampleSavedMeal().items.map((item) => ({
        ...item, version: 2, completeness: 'Complete',
        energySnapshotJson: JSON.stringify({ kcal: item.kind === 'ingredient' ? 75 : 100 }),
        calculationSnapshotJson: '{"historical":true}',
      })),
    };
    state.meals.set(diaryProfileIds[0], [structuredClone(original)]);
    let fail = true;
    let writes = 0;
    await page.route(`**/api/diary-meals/${original.id}`, async (route) => {
      expect(route.request().method()).toBe('PUT');
      const body = route.request().postDataJSON() as {
        diaryDate: string; localTime: string; version: number; entries: DiaryMealEntryUpdate[];
      };
      writes++;
      expect(body.version).toBe(7);
      if (fail) {
        await route.fulfill({ status: 503, json: { detail: 'Could not save the edit. Retry this draft.' } });
        return;
      }

      expect(body.localTime).toBe('09:00');
      expect(body.entries).toHaveLength(2);
      const oats = body.entries.find((item) => item.id === original.entries[0].id)!;
      expect(oats.entry.requestedAmountJson).toBe(original.entries[0].requestedAmountJson);
      expect(oats.entry.version).toBe(2);
      const drink = body.entries.find((item) => item.id === original.entries[2].id)!;
      expect(JSON.parse(drink.entry.requestedAmountJson)).toEqual({ manualKcal: 125 });
      const edited: DiaryMeal = {
        ...original, localTime: body.localTime, version: 8,
        entries: [original.entries[0], {
          ...original.entries[2], ...drink.entry, version: 3, energySnapshotJson: '{"kcal":125}',
        }],
      };
      state.meals.set(diaryProfileIds[0], [edited]);
      await route.fulfill({ json: edited });
    });
    await page.goto('/food-diary');
    const recorded = page.getByRole('region', { name: 'Recorded meals' });
    const edit = recorded.getByRole('button', { name: 'Edit meal', exact: true });
    const remove = recorded.getByRole('button', { name: 'Delete meal', exact: true });
    await expect(edit).toBeVisible();
    if (width <= 700) {
      await expect(edit.locator('svg')).toBeVisible();
      await expect(edit.getByText('Edit meal', { exact: true })).toBeHidden();
    } else {
      await expect(edit.locator('svg')).toBeHidden();
      await expect(edit.getByText('Edit meal', { exact: true })).toBeVisible();
    }
    await page.evaluate(() => document.fonts.ready);
    const [editBounds, removeBounds] = await Promise.all([edit, remove].map((button) => button.boundingBox()));
    expect(editBounds!.x + editBounds!.width).toBeLessThanOrEqual(removeBounds!.x);
    expect(Math.abs(editBounds!.y - removeBounds!.y)).toBeLessThanOrEqual(1);
    if (width <= 700) {
      expect(editBounds!.width).toBeGreaterThanOrEqual(44);
      expect(editBounds!.height).toBeGreaterThanOrEqual(44);
    }
    await edit.click();
    const dialog = page.getByRole('dialog', { name: 'Edit Entry', exact: true });
    await expect(dialog.getByLabel('Time')).toHaveValue('08:15');
    await expect(dialog.getByText('75 g', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(dialog.getByText('1.5 servings', { exact: true }).filter({ visible: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(writes).toBe(0);
    await edit.click();
    await dialog.getByLabel('Time').fill('09:00');
    await dialog.getByRole('button', { name: 'Edit Drink', exact: true }).filter({ visible: true }).click();
    await expect(dialog.getByLabel('Manual energy for Drink')).toHaveValue('418.4');
    await dialog.getByLabel('Manual energy for Drink').fill('125');
    await dialog.getByLabel('Energy unit', { exact: true }).last().selectOption('kcal');
    await dialog.getByRole('button', { name: 'Save item', exact: true }).click();
    const soup = dialog.getByRole('list', { name: 'Meal entries' }).locator('li').filter({ hasText: 'Soup' });
    await soup.getByRole('button', { name: width <= 700 ? 'Remove Soup' : 'Remove', exact: true }).click();
    await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Could not save the edit. Retry this draft.');
    await expect(dialog.getByLabel('Time')).toHaveValue('09:00');
    expect(state.diaryWrites).toHaveLength(0);
    fail = false;
    await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(recorded.getByRole('article')).toHaveCount(1);
    await expect(recorded.getByRole('heading', { name: 'Meal 1 09:00' })).toBeVisible();
    await expect(recorded.getByText('Total: 200 calories', { exact: true })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Total calories consumed' })).toHaveText('Total calories: 200');
    expect(state.diaryWrites).toHaveLength(0);
    await page.reload();
    await expect(recorded.getByRole('heading', { name: 'Meal 1 09:00' })).toBeVisible();
  });
}

test('corrects a recorded ingredient quantity even when its source is archived', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1000 });
  const state = await mockSavedMeals(page);
  state.ingredientAvailable = false;
  const original: DiaryMeal = {
    id: '019a0000-0000-7000-8000-000000000030',
    diaryDate: '2026-12-07', localTime: '08:15', mealNumber: 1, version: 7,
    entries: [{ ...sampleSavedMeal().items[0], version: 2, completeness: 'Complete',
      energySnapshotJson: '{"kcal":75}', calculationSnapshotJson: '{"historical":true}' }],
  };
  state.meals.set(diaryProfileIds[0], [original]);
  await page.route(`**/api/diary-meals/${original.id}`, async (route) => {
    const body = route.request().postDataJSON() as { entries: DiaryMealEntryUpdate[] };
    expect(body.entries).toHaveLength(1);
    expect(body.entries[0].id).toBe(original.entries[0].id);
    expect(JSON.parse(body.entries[0].entry.requestedAmountJson)).toEqual({ basis: 'grams', grams: 100 });
    const edited = { ...original, version: 8, entries: [{
      ...original.entries[0], ...body.entries[0].entry, version: 3, energySnapshotJson: '{"kcal":100}',
    }] };
    state.meals.set(diaryProfileIds[0], [edited]);
    await route.fulfill({ json: edited });
  });
  await page.goto('/food-diary');
  await page.getByRole('button', { name: 'Edit meal', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit Entry', exact: true });
  await dialog.getByRole('button', { name: 'Edit Oats', exact: true }).filter({ visible: true }).click();
  await dialog.getByLabel('Amount for Oats').fill('100');
  await dialog.getByRole('button', { name: 'Save item', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status', { name: 'Total calories consumed' })).toHaveText('Total calories: 100');
});
