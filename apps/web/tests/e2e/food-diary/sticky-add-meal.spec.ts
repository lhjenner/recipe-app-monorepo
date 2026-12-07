import { expect, test, type Locator } from '@playwright/test';
import { diaryProfileIds, mockSavedMeals } from '../support/mockSavedMeals.ts';

async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

for (const width of [1280, 390, 320]) {
  for (const count of [1, 12]) {
    test(`keeps Add Entry visible for ${count} meals at ${width}px`, async ({ page }) => {
      const height = 1400;
      await page.setViewportSize({ width, height });
      const state = await mockSavedMeals(page);
      state.meals.set(diaryProfileIds[0], Array.from({ length: count }, (_, index) => ({
        id: `019a0000-0000-7000-8000-${String(index + 100).padStart(12, '0')}`,
        diaryDate: '2026-12-07', localTime: '08:15', mealNumber: index + 1, version: 1,
        entries: [{
          id: `019a0000-0000-7000-8000-${String(index + 200).padStart(12, '0')}`,
          kind: 'freeText', ingredientId: null, recipeId: null,
          displayDescription: 'Breakfast', requestedAmountJson: '{}',
          energySnapshotJson: '{"kcal":75}', completeness: 'Complete',
          calculationSnapshotJson: '{}', version: 1,
        }],
      })));
      await page.goto('/food-diary');
      const recorded = page.getByRole('region', { name: 'Recorded meals' });
      const lastMeal = recorded.getByRole('article').last();
      const add = page.getByRole('button', { name: 'Add Entry', exact: true });
      await expect(lastMeal).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const initial = await bounds(add);
      const meals = await bounds(recorded);
      expect(initial.y).toBeGreaterThanOrEqual(0);
      expect(initial.y + initial.height).toBeLessThanOrEqual(height - 16 + 1);
      expect(Math.abs(initial.x - meals.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(initial.width - meals.width)).toBeLessThanOrEqual(1);

      if (count === 1) {
        const last = await bounds(lastMeal);
        expect(initial.y).toBeGreaterThanOrEqual(last.y + last.height);
      } else {
        expect((await bounds(lastMeal)).y).toBeGreaterThan(height);
        expect(Math.abs(initial.y + initial.height - (height - 16))).toBeLessThanOrEqual(1);
        await page.evaluate(() => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2));
        await expect.poll(async () => {
          const floating = await bounds(add);
          return Math.abs(floating.y + floating.height - (height - 16));
        }).toBeLessThanOrEqual(1);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await expect.poll(async () => {
          const [anchored, last] = await Promise.all([bounds(add), bounds(lastMeal)]);
          return anchored.y >= last.y + last.height && anchored.y + anchored.height <= height - 16 + 1;
        }).toBe(true);
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect.poll(async () => {
          const floating = await bounds(add);
          return Math.abs(floating.y + floating.height - (height - 16));
        }).toBeLessThanOrEqual(1);
      }
      await add.click();
      await expect(page.getByRole('dialog', { name: 'Add Meal', exact: true })).toBeVisible();
    });
  }
}
