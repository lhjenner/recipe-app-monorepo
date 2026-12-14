import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { mockRecipeApi, recipeId } from '../support/mockRecipeApi.ts';

const pages = [
  { route: '/home', heading: 'Home' },
  { route: '/grocery-list', heading: 'Grocery List' },
  { route: '/food-diary', heading: 'Food Diary' },
  { route: '/ingredient-maintenance', heading: 'Ingredient Maintenance' },
  { route: '/recipes', heading: 'Recipe List' },
  { route: `/recipes/${recipeId}`, heading: 'Tofu Bowl' },
  { route: '/recipes/new', heading: 'Add Recipe' },
  { route: `/recipes/${recipeId}/edit`, heading: 'Edit Recipe' },
  { route: '/meal-planner', heading: 'Meal Planner' },
  { route: '/recipes/archived', heading: 'Archived Recipes' },
];

test.describe('Shared page layout', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockRecipeApi(page);
    await page.route('**/api/recipes/authoring-options', (route) =>
      route.fulfill({ json: { tags: [], units: [], sources: [] } }));
    await page.route(`**/api/recipes/${recipeId}/edit`, (route) =>
      route.fulfill({ json: {
        id: recipeId, name: 'Tofu Bowl', sourceText: null, sourceUrl: null,
        servingsText: null, prepTimeText: null, cookTimeText: null,
        dateAddedAtUtc: null, version: 1, tags: [], steps: [],
      } }));
    await page.route('**/api/supermarkets', (route) =>
      route.fulfill({ json: [] }));
    await page.route('**/api/ingredients**', (route) =>
      route.fulfill({ json: { items: [], totalCount: 0, page: 1, pageSize: 25 } }));
  });

  for (const width of [320, 390, 700, 701, 1280, 1920]) {
    for (const destination of pages) {
      test(`${destination.heading} fills the available width at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(destination.route);

        const panel = page.getByRole('region', { name: destination.heading, exact: true });
        await expect(panel).toBeVisible();
        if (destination.heading === 'Add Recipe' || destination.heading === 'Edit Recipe') {
          await expect(panel.getByRole('textbox', { name: 'Recipe name' })).toBeVisible();
        }
        const bounds = await panel.boundingBox();
        if (!bounds) {
          throw new Error('The page panel has no bounding box.');
        }

        const gutter = width <= 700 ? 16 : 32;
        expect(bounds.x).toBeCloseTo(gutter, 0);
        expect(bounds.width).toBeCloseTo(width - (2 * gutter), 0);
        expect(width - bounds.x - bounds.width).toBeCloseTo(gutter, 0);
        const padding = width <= 700 ? 16 : Math.min(64, Math.max(32, width / 20));
        await expect(panel).toHaveCSS('padding-left', `${padding}px`);
        await expect(panel).toHaveCSS('padding-right', `${padding}px`);
        expect(await page.evaluate(() =>
          document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
      });
    }
  }
});
