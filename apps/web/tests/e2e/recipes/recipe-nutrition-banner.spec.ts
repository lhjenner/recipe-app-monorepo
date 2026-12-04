import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { mockRecipeApi, recipeId } from '../support/mockRecipeApi.ts';
import { completeSettings } from '../support/mockRecipeNutritionApi.ts';

test('places the missing-information action inside a themed responsive warning banner', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockRecipeApi(page);
  const settings = completeSettings(4, 1, recipeId);
  settings.completeness = 'partial';
  settings.lineCompleteness = 'partial';
  settings.lines.push({
    ...settings.lines[0]!,
    recipeStepItemId: '019a0000-0000-7000-8000-000000000021',
    ingredientName: 'fresh basil',
    energyKcal: null,
    energyKj: null,
    unresolvedReason: 'Ingredient nutrition is unknown.',
  });
  await page.route('**/nutrition-settings', (route) => route.fulfill({ json: settings }));

  for (const width of [320, 375, 700, 701, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/recipes/${recipeId}`);
    const panel = page.getByRole('region', { name: 'Nutrition per serving' });
    await expect(panel.getByText('Calories per serve: 300 kcal · 1,255.2 kJ')).toBeVisible();
    const banner = panel.getByRole('status');
    const message = banner.getByText(/Nutrition information is incomplete/);
    const action = banner.getByRole('button', { name: 'View missing information', exact: true });
    await expect(message).toHaveText('Nutrition information is incomplete.');
    await expect(action).toBeVisible();
    const messageBounds = (await message.boundingBox())!;
    const actionBounds = (await action.boundingBox())!;
    const bannerBounds = (await banner.boundingBox())!;
    if (width <= 700) {
      expect(actionBounds.y).toBeGreaterThanOrEqual(messageBounds.y + messageBounds.height);
      const insets = await banner.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          left: parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
          right: parseFloat(style.borderRightWidth) + parseFloat(style.paddingRight),
        };
      });
      expect(actionBounds.x).toBeCloseTo(bannerBounds.x + insets.left, 0);
      expect(actionBounds.x + actionBounds.width)
        .toBeCloseTo(bannerBounds.x + bannerBounds.width - insets.right, 0);
    } else {
      expect(actionBounds.x).toBeGreaterThanOrEqual(messageBounds.x + messageBounds.width);
      expect(actionBounds.x + actionBounds.width).toBeGreaterThan(bannerBounds.x + bannerBounds.width - 24);
    }
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    await action.click();
    await expect(page.getByRole('dialog', { name: 'Recipe nutrition details' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(action).toBeFocused();
  }

  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => document.documentElement.dataset.theme = value, theme);
    const banner = page.getByRole('region', { name: 'Nutrition per serving' }).getByRole('status');
    const colors = await banner.evaluate((element) => {
      const style = getComputedStyle(element);
      const expected = document.createElement('span');
      expected.style.color = 'var(--color-warning)';
      expected.style.backgroundColor = 'var(--color-warning-surface)';
      element.append(expected);
      const expectedStyle = getComputedStyle(expected);
      const result = {
        actual: [style.color, style.backgroundColor],
        expected: [expectedStyle.color, expectedStyle.backgroundColor],
      };
      expected.remove();
      return result;
    });
    expect(colors.actual).toEqual(colors.expected);
  }
});
