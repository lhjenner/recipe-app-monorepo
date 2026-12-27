import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import {
  mockRecipeApi,
  recipeSummary,
  recipeDetail,
  recipeId,
  secondRecipeId,
} from '../support/mockRecipeApi.ts';

test.beforeEach(async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
});

for (const width of [390, 1280]) {
  test(`floating Add Recipe follows the original and preserves the list at ${width}px`, async ({ page }) => {
    const summaries = Array.from({ length: 20 }, (_, index) => ({
      id: `00000000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
      name: `Recipe ${String(index + 1).padStart(2, '0')}`,
    }));
    await mockRecipeApi(page, { summaries });
    await page.route('**/api/ingredients?**', (route) =>
      route.fulfill({ json: { items: [], totalCount: 0, page: 1, pageSize: 100 } }));
    await page.route('**/api/recipes/authoring-options', (route) =>
      route.fulfill({ json: { tags: [], units: [], sources: [] } }));
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/recipes?search=Recipe');
    const original = page.getByRole('region', { name: 'Recipe List' }).getByRole('link', { name: 'Add Recipe', exact: true });
    const floating = page.getByRole('link', { name: 'Quick add recipe' });
    await expect(original).toBeVisible();
    await expect(floating).toHaveCount(0);
    await expect(page.getByText('Recipe 01', { exact: true })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(floating).toBeVisible();
    await expect(floating).toHaveAttribute('href', '/recipes/new');
    const [floatingBox, lastActionBox] = await Promise.all([
      floating.boundingBox(), page.getByRole('button', { name: 'Archive Recipe 20' }).boundingBox(),
    ]);
    if (!floatingBox || !lastActionBox) throw new Error('Recipe actions must be visible');
    expect(lastActionBox.y + lastActionBox.height).toBeLessThanOrEqual(floatingBox.y);
    await floating.focus();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(floating).toHaveCount(0);
    await expect(original).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await floating.click();
    await expect(page).toHaveURL('/recipes/new');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('dialog', { name: 'Leave recipe editor?' })
      .getByRole('button', { name: 'Leave' }).click();
    await expect(page).toHaveURL('/recipes?search=Recipe');
  });
}

test('restores search and page from the URL and returns from a GUID detail route', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await mockRecipeApi(page, {
    summaries: [{ id: recipeId, name: 'Tofu bowl' }],
    details: { [recipeId]: recipeDetail },
    listResponse: () => ({
      status: 200,
      body: { items: [recipeSummary({ id: recipeId, name: 'Tofu bowl' })], totalCount: 26, page: 2, pageSize: 25 },
    }),
  });
  await page.goto('/recipes?search=tofu&page=2');

  await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toHaveValue('tofu');
  await expect(page.getByRole('link', { name: /tofu bowl/i })).toHaveAttribute('href', `/recipes/${recipeId}`);
  await page.getByRole('link', { name: /tofu bowl/i }).click();
  await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
  await page.getByRole('link', { name: /back to recipes/i }).click();

  await expect(page).toHaveURL('/recipes?search=tofu&page=2');
  await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toHaveValue('tofu');
});

test('debounces changed searches, resets to page one, and ignores a late stale response', async ({ page }) => {
  const api = await mockRecipeApi(page, {
    summaries: [
      { id: recipeId, name: 'Tofu bowl' },
      { id: secondRecipeId, name: 'Pasta bake' },
    ],
    listResponse: async (url) => {
      const search = url.searchParams.get('search') ?? '';
      if (search === 'tofu') {
        await new Promise((resolve) => setTimeout(resolve, 500));
        return {
          status: 200,
          body: { items: [recipeSummary({ id: recipeId, name: 'Tofu bowl' })], totalCount: 1, page: 1, pageSize: 25 },
        };
      }
      if (search === 'pasta') {
        return {
          status: 200,
          body: { items: [recipeSummary({ id: secondRecipeId, name: 'Pasta bake' })], totalCount: 1, page: 1, pageSize: 25 },
        };
      }
      return {
        status: 200,
        body: { items: [], totalCount: 0, page: 1, pageSize: 25 },
      };
    },
  });
  await page.goto('/recipes?page=2');
  const search = page.getByRole('searchbox', { name: 'Search recipes' });
  await search.fill('tofu');
  await expect.poll(() => api.listRequests.some((query) => query.includes('search=tofu'))).toBe(true);
  await search.fill('pasta');

  await expect(page).toHaveURL(/\/recipes\?search=pasta$/);
  await expect(page.getByRole('link', { name: 'Pasta bake' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Tofu bowl' })).toBeHidden();
});

test('shows distinct empty, no-match, invalid-response, and retryable error states', async ({ page }) => {
  let shouldFail = true;
  await mockRecipeApi(page, {
    listResponse: (url) => {
      if (url.searchParams.get('search')) {
        return { status: 200, body: { items: [], totalCount: 0, page: 1, pageSize: 25 } };
      }
      if (shouldFail) {
        return { status: 503, body: { status: 503, title: 'Service unavailable' } };
      }
      return { status: 200, body: { items: [], totalCount: 0, page: 1, pageSize: 25 } };
    },
  });
  await page.goto('/recipes');
  await expect(page.getByRole('button', { name: /retry/i })).toBeVisible();
  shouldFail = false;
  await page.getByRole('button', { name: /retry/i }).click();
  await expect(page.getByText('No recipes yet')).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search recipes' }).fill('absent');
  await expect(page.getByText(/no (recipes|results).*match/i)).toBeVisible();
});

test('rejects malformed GUID summary data instead of treating it as an empty list', async ({ page }) => {
  await mockRecipeApi(page, {
    listResponse: () => ({
      status: 200,
      body: { items: [recipeSummary({ id: 'legacy-id', name: 'Invalid' })], totalCount: 1, page: 1, pageSize: 25 },
    }),
  });
  await page.goto('/recipes');

  await expect(page.getByText('No recipes yet')).toBeHidden();
  await expect(page.getByRole('button', { name: /retry/i })).toBeVisible();
});

test('keeps the recipe list keyboard-accessible and free of horizontal overflow on mobile and desktop', async ({ page }) => {
  await mockRecipeApi(page);

  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/recipes');
    const recipeLink = page.getByRole('link', { name: /tofu bowl/i });
    await expect(recipeLink).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search recipes' }).focus();
    await page.keyboard.press('Tab');
    if (width > 700) {
      await expect(page.getByRole('button', { name: 'List', exact: true })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Grid', exact: true })).toBeFocused();
      await page.keyboard.press('Tab');
    }
    await expect(page.getByRole('combobox', { name: 'Source' })).toBeFocused();
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});
