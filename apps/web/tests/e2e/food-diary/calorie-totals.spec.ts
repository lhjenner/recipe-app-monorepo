import { expect, test } from '@playwright/test';
import type { DiaryMeal } from '../../../src/features/food-diary/services/diaryApi.ts';
import { diaryProfileIds, mockSavedMeals } from '../support/mockSavedMeals.ts';

test.use({ hasTouch: true });

function meal(kcal: number | null, number = 1): DiaryMeal {
  return {
    id: `019a0000-0000-7000-8000-${String(number + 300).padStart(12, '0')}`,
    diaryDate: '2026-12-07', localTime: '08:15', mealNumber: number, version: 1,
    entries: [{
      id: `019a0000-0000-7000-8000-${String(number + 400).padStart(12, '0')}`,
      kind: 'freeText', ingredientId: null, recipeId: null, displayDescription: 'Breakfast',
      requestedAmountJson: '{}', energySnapshotJson: kcal === null ? null : JSON.stringify({ kcal }),
      completeness: kcal === null ? 'Unknown' : 'Complete', calculationSnapshotJson: '{}', version: 1,
    }],
  };
}

for (const width of [1280, 390, 320]) {
  test(`positions the blue calorie total and refreshes it for the selected profile/date at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.clock.setFixedTime(new Date('2026-12-07T00:00:00Z'));
    const state = await mockSavedMeals(page);
    state.meals.set(diaryProfileIds[0], [meal(10.4), meal(10.4, 2)]);
    state.meals.set(diaryProfileIds[1], [meal(null)]);
    await page.goto('/food-diary');
    const banner = page.getByRole('status', { name: 'Total calories consumed' });
    await expect(banner).toHaveCount(1);
    await expect(banner).toHaveText('Total calories: 21');
    await expect(banner.getByRole('button', { name: 'Missing calorie information' })).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    const anchor = width <= 700
      ? page.getByRole('group', { name: 'Weight averages', exact: true })
      : page.getByRole('group', { name: 'Diary actions', exact: true });
    const [totalBounds, anchorBounds] = await Promise.all([banner, anchor].map((locator) => locator.boundingBox()));
    expect(totalBounds!.y).toBeGreaterThanOrEqual(anchorBounds!.y + anchorBounds!.height);
    expect(Math.abs(totalBounds!.x - anchorBounds!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(totalBounds!.width - anchorBounds!.width)).toBeLessThanOrEqual(1);
    const averages = page.getByRole('group', { name: 'Weight averages', exact: true });
    if (width > 700) {
      const averageBounds = await averages.boundingBox();
      expect(Math.abs(totalBounds!.y + totalBounds!.height - averageBounds!.y - averageBounds!.height)).toBeLessThanOrEqual(1);
    }
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      const color = await banner.evaluate((element) => getComputedStyle(element).backgroundColor);
      const channels = color.match(/\d+/g)!.map(Number);
      expect(channels[2]).toBeGreaterThan(channels[0]);
      expect(channels[2]).toBeGreaterThan(channels[1]);
    }
    await page.getByLabel('Profile', { exact: true }).selectOption(diaryProfileIds[1]);
    await expect(banner).toHaveText('Total calories: Unknown');
    const warning = banner.getByRole('button', { name: 'Missing calorie information' });
    await expect(warning).toBeVisible();
    const [bannerBounds, textBounds, warningBounds] = await Promise.all(
      [banner, banner.locator('p'), warning].map((locator) => locator.boundingBox()),
    );
    expect(warningBounds!.x).toBeGreaterThan(textBounds!.x + textBounds!.width);
    expect(Math.abs((warningBounds!.y + warningBounds!.height / 2) - (textBounds!.y + textBounds!.height / 2))).toBeLessThanOrEqual(1);
    expect(bannerBounds!.x + bannerBounds!.width - warningBounds!.x - warningBounds!.width).toBeLessThanOrEqual(17);
    expect(warningBounds!.x + warningBounds!.width).toBeLessThan(bannerBounds!.x + bannerBounds!.width);
    const textHeight = await banner.locator('p').evaluate((element) => ({
      height: element.getBoundingClientRect().height,
      lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
    }));
    expect(textHeight.height).toBeLessThanOrEqual(textHeight.lineHeight + 1);
    const message = banner.getByText('Some calorie information is missing; this total may be incomplete.', { exact: true });
    await expect(warning).toHaveAttribute('aria-expanded', 'false');
    await expect(message).toHaveCount(0);
    if (width <= 700) {
      expect(warningBounds!.width).toBeGreaterThanOrEqual(44);
      expect(warningBounds!.height).toBeGreaterThanOrEqual(44);
      await warning.tap();
    } else {
      await warning.focus();
      await warning.press('Enter');
    }
    await expect(message).toBeVisible();
    await expect(warning).toHaveAttribute('aria-expanded', 'true');
    const [expandedBounds, messageBounds, headingBounds] = await Promise.all(
      [banner, message, banner.locator('p').first()].map((locator) => locator.boundingBox()),
    );
    expect(messageBounds!.y).toBeGreaterThanOrEqual(headingBounds!.y + headingBounds!.height);
    expect(messageBounds!.x).toBeGreaterThan(expandedBounds!.x);
    expect(messageBounds!.x + messageBounds!.width).toBeLessThan(expandedBounds!.x + expandedBounds!.width);
    if (width > 700) {
      const averageBounds = await averages.boundingBox();
      expect(Math.abs(expandedBounds!.y + expandedBounds!.height - averageBounds!.y - averageBounds!.height)).toBeLessThanOrEqual(1);
      await warning.press('Space');
    } else {
      await warning.tap();
    }
    await expect(message).toHaveCount(0);
    await expect(warning).toHaveAttribute('aria-expanded', 'false');
    state.meals.set(diaryProfileIds[1], [meal(25), meal(null, 2)]);
    await page.getByLabel('Date', { exact: true }).fill('2026-12-06');
    await expect(banner).toHaveText('Total calories: 25');
    await expect(warning).toBeVisible();
    state.meals.set(diaryProfileIds[0], [meal(0)]);
    await page.getByLabel('Profile', { exact: true }).selectOption(diaryProfileIds[0]);
    await expect(banner).toHaveText('Total calories: 0');
    await expect(warning).toHaveCount(0);
    state.meals.set(diaryProfileIds[0], []);
    await page.getByLabel('Date', { exact: true }).fill('2026-12-05');
    await expect(banner).toHaveText('Total calories: 0');
    state.meals.set(diaryProfileIds[0], [meal(50)]);
    await page.getByLabel('Date', { exact: true }).fill('2026-12-04');
    await expect(banner).toHaveText('Total calories: 50');
  });
}
