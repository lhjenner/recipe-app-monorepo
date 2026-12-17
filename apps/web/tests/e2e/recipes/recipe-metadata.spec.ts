import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { mockRecipeApi, recipeDetail, recipeId } from '../support/mockRecipeApi.ts';

test('shows metadata without Date added and spaces it below mobile actions', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  const details = {
    [recipeId]: {
      ...recipeDetail,
      sourceText: 'A very long recipe source name that wraps within its metadata column',
      cookTimeText: '3 minutes',
    },
  };
  await mockRecipeApi(page, { details });

  for (const width of [320, 375, 700, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/recipes/${recipeId}`);
    const metadata = page.locator('.recipe-metadata');
    await expect(metadata.getByText('3 minutes', { exact: true })).toBeVisible();
    await expect(metadata.getByText('Date added', { exact: true })).toHaveCount(0);
    const bounds = await metadata.locator(':scope > div').evaluateAll((elements) =>
      Object.fromEntries(elements.map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return [element.querySelector('dt')!.textContent!, { x, y, width, height }];
      })));

    if (width <= 700) {
      const panel = await metadata.boundingBox();
      const actions = await page.locator('.recipe-detail-actions').boundingBox();
      expect(bounds.Source!.y - (actions!.y + actions!.height)).toBeGreaterThanOrEqual(16);
      expect(bounds.Source!.y).toBe(bounds.Servings!.y);
      expect(bounds.Source!.x).toBe(bounds['Prep time']!.x);
      expect(bounds.Source!.width).toBeGreaterThan(bounds.Servings!.width);
      expect(bounds.Source!.x + bounds.Source!.width).toBeLessThan(bounds.Servings!.x);
      expect(bounds.Servings!.x + bounds.Servings!.width).toBeCloseTo(panel!.x + panel!.width, 1);
      expect(bounds['Prep time']!.y).toBe(bounds['Cook time']!.y);
      expect(bounds['Cook time']!.x).toBeCloseTo(bounds.Servings!.x, 1);
      expect(bounds['Prep time']!.width).toBeCloseTo(bounds.Source!.width, 1);
      expect(bounds['Cook time']!.width).toBeCloseTo(bounds.Servings!.width, 1);
      expect(bounds['Prep time']!.y).toBeGreaterThanOrEqual(bounds.Source!.y + bounds.Source!.height);
    } else {
      expect(bounds.Source!.x).toBeLessThan(bounds.Servings!.x);
      expect(bounds.Servings!.x).toBeLessThan(bounds['Prep time']!.x);
      expect(bounds['Prep time']!.x).toBeLessThan(bounds['Cook time']!.x);
    }
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
  }

  details[recipeId] = {
    ...details[recipeId],
    sourceText: '',
    prepTimeText: '',
  };
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto(`/recipes/${recipeId}`);
  const metadata = page.locator('.recipe-metadata');
  await expect(metadata.locator('dt')).toHaveText(['Servings', 'Cook time']);
  const cook = await metadata.locator('div').filter({ hasText: 'Cook time' }).boundingBox();
  const servings = await metadata.locator('div').filter({ hasText: 'Servings' }).boundingBox();
  const panel = await metadata.boundingBox();
  expect(servings!.x + servings!.width).toBeCloseTo(panel!.x + panel!.width, 1);
  expect(cook!.x).toBeCloseTo(servings!.x, 1);
  expect(cook!.y).toBeGreaterThan(servings!.y);

  details[recipeId] = {
    ...details[recipeId],
    sourceText: 'Family recipe',
    servingsText: 'A very long serving description that needs to wrap',
  };
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(`/recipes/${recipeId}`);
  const source = await metadata.locator('.recipe-metadata-source').boundingBox();
  const longServings = await metadata.locator('.recipe-metadata-servings').boundingBox();
  const longCook = await metadata.locator('.recipe-metadata-cook').boundingBox();
  expect(source!.x + source!.width).toBeLessThan(longServings!.x);
  expect(longCook!.x).toBeCloseTo(longServings!.x, 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
