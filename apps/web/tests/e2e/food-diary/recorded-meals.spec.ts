import { expect, test } from '@playwright/test';
import { diaryProfileIds, mockSavedMeals } from '../support/mockSavedMeals.ts';

for (const width of [1280, 390, 320]) {
  test(`shows rounded meal totals and a smaller minute-only time at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await mockSavedMeals(page);
    state.meals.set(diaryProfileIds[0], [{
      id: '019a0000-0000-7000-8000-000000000030',
      diaryDate: '2026-12-07', localTime: '08:15:33', mealNumber: 1, version: 1,
      entries: [100.4, 50.4].map((kcal, index) => ({
        id: `019a0000-0000-7000-8000-00000000003${index + 1}`,
        kind: 'freeText', ingredientId: null, recipeId: null,
        displayDescription: index === 0 ? 'Oats' : 'Drink',
        requestedAmountJson: '{}', energySnapshotJson: JSON.stringify({ kcal, kj: kcal * 4.184 }),
        completeness: 'Complete', calculationSnapshotJson: '{}', version: 1,
      })),
    }]);
    await page.goto('/food-diary');
    const recorded = page.getByRole('region', { name: 'Recorded meals' });
    const heading = recorded.getByRole('heading', { name: 'Meal 1 08:15' });
    await expect(heading).toBeVisible();
    await expect(recorded.getByText('100 calories', { exact: true })).toBeVisible();
    await expect(recorded.getByText('50 calories', { exact: true })).toBeVisible();
    await expect(recorded.getByText('Total: 151 calories', { exact: true })).toBeVisible();
    await expect(recorded.getByText(/kJ|08:15:33/)).toHaveCount(0);
    const typography = await heading.evaluate((element) => {
      const time = element.querySelector('time')!;
      return {
        headingSize: parseFloat(getComputedStyle(element).fontSize),
        timeSize: parseFloat(getComputedStyle(time).fontSize),
        headingWeight: Number(getComputedStyle(element).fontWeight),
        timeWeight: Number(getComputedStyle(time).fontWeight),
      };
    });
    expect(typography.timeSize).toBeLessThan(typography.headingSize);
    expect(typography.timeWeight).toBeLessThan(typography.headingWeight);
    await page.evaluate(() => document.fonts.ready);
    const article = recorded.getByRole('article');
    expect(await article.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    const remove = recorded.getByRole('button', { name: 'Delete meal', exact: true });
    if (width <= 700) {
      await expect(remove.locator('svg')).toBeVisible();
      await expect(remove.getByText('Delete meal', { exact: true })).toBeHidden();
      const bounds = await remove.boundingBox();
      expect(bounds!.width).toBeGreaterThanOrEqual(44);
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
    } else {
      await expect(remove.getByText('Delete meal', { exact: true })).toBeVisible();
      await expect(remove.locator('svg')).toBeHidden();
    }
    await remove.click();
    const confirmation = page.getByRole('dialog', { name: 'Delete this meal?' });
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(article).toBeVisible();
  });
}
