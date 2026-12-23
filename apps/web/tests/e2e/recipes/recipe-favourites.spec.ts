import { expect, test, type Page } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { mockRecipeApi, recipeDetail, recipeSummary } from '../support/mockRecipeApi.ts';

async function setupRecipes(page: Page, favouriteCount: number) {
  const recipes = Array.from({ length: 60 }, (_, index) => ({
    ...recipeSummary({
      id: `019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
      name: `Recipe ${String(index + 1).padStart(3, '0')}`,
    }),
    isFavourite: index < favouriteCount,
    sourceText: 'Family',
    tags: [{ position: 0, text: 'Quick' }, { position: 1, text: 'Vegan' }],
  }));
  const api = await mockRecipeApi(page, {
    listResponse: (url) => {
      const search = url.searchParams.get('search')?.toLowerCase() ?? '';
      const source = url.searchParams.get('source')?.toLowerCase();
      const tags = url.searchParams.getAll('tags').map((tag) => tag.toLowerCase());
      const favouritesOnly = url.searchParams.get('favouritesOnly') === 'true';
      const matched = recipes.filter((recipe) =>
        recipe.name.toLowerCase().includes(search)
        && (!source || recipe.sourceText.toLowerCase() === source)
        && tags.every((tag) => recipe.tags.some((item) => item.text.toLowerCase() === tag))
        && (!favouritesOnly || recipe.isFavourite));
      const pageNumber = Number(url.searchParams.get('page') ?? 1);
      const pageSize = Number(url.searchParams.get('pageSize') ?? 25);
      if (pageNumber > Math.max(1, Math.ceil(matched.length / pageSize))) {
        return { status: 400, body: { errors: { Page: ['Page is out of range.'] } } };
      }
      return {
        status: 200,
        body: {
          items: matched.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
          totalCount: matched.length,
          page: pageNumber,
          pageSize,
        },
      };
    },
    detailResponse: (url) => {
      const recipe = recipes.find((item) => item.id === url.pathname.split('/').at(-1));
      return recipe
        ? { status: 200, body: { ...recipeDetail, ...recipe, image: null } }
        : { status: 404, body: { title: 'Not Found' } };
    },
  });
  await page.route('**/api/recipes/*/favourite', async (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2);
    const recipe = recipes.find((item) => item.id === id);
    const request = route.request().postDataJSON() as { isFavourite: boolean; version: number };
    if (!recipe || recipe.version !== request.version) {
      await route.fulfill({ status: 409, json: { detail: 'Recipe changed elsewhere.' } });
      return;
    }
    recipe.isFavourite = request.isFavourite;
    recipe.version += 1;
    await route.fulfill({ json: { id: recipe.id, isFavourite: recipe.isFavourite, version: recipe.version } });
  });
  await page.route('**/api/recipes/filter-options', (route) => route.fulfill({
    json: { sources: ['Family'], tags: ['Quick', 'Vegan'], hasNoSource: false },
  }));
  return { api, recipes };
}

test.beforeEach(async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await page.setViewportSize({ width: 1280, height: 600 });
});

for (const view of ['list', 'grid'] as const) {
  test(`favouriting in ${view} keeps the list, URL and scroll position`, async ({ page }) => {
    const { api } = await setupRecipes(page, 0);
    if (view === 'grid') {
      await page.addInitScript(() => localStorage.setItem('recipe-list-view', 'grid'));
    }
    await page.goto('/recipes');
    const star = page.getByRole('button', { name: 'Add Recipe 012 to favourites' });
    await star.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    const requestsBefore = api.listRequests.length;
    await star.click();
    await expect(page.getByRole('button', { name: 'Remove Recipe 012 from favourites' }))
      .toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    expect(api.listRequests).toHaveLength(requestsBefore);
    await expect(page).toHaveURL('/recipes');
  });
}

test('favourites filter combines with search and reconciles the final list page', async ({ page }) => {
  await setupRecipes(page, 26);
  await page.goto('/recipes?search=Recipe&source=Family&tag=Quick&tag=Vegan&favourites=true');
  await expect(page.getByText('Showing 1–25 of 26')).toBeVisible();
  await page.getByRole('button', { name: 'Page 2' }).click();
  await page.getByRole('button', { name: 'Remove Recipe 026 from favourites' }).click();
  await expect(page.getByText('Showing 1–25 of 25')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Recipe 026 from favourites' })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Favourites only' })).toBeChecked();
});

test('unfavouriting reconciles every loaded grid batch without losing later recipes', async ({ page }) => {
  await setupRecipes(page, 60);
  await page.addInitScript(() => localStorage.setItem('recipe-list-view', 'grid'));
  await page.goto('/recipes?favourites=true');
  await expect(page.getByRole('article')).toHaveCount(50);
  await page.getByLabel('Load more recipes').scrollIntoViewIfNeeded();
  await expect(page.getByRole('article')).toHaveCount(60);
  const star = page.getByRole('button', { name: 'Remove Recipe 001 from favourites' });
  await star.scrollIntoViewIfNeeded();
  await star.click();
  await expect(page.getByRole('article')).toHaveCount(59);
  await expect(page.getByText('Showing 59 of 59')).toBeVisible();
  await expect(page.getByRole('article', { name: 'Recipe 060' })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Recipe 001' })).toHaveCount(0);
});

test('detail star persists on return and conflicts can be reloaded', async ({ page }) => {
  const { recipes } = await setupRecipes(page, 0);
  await page.goto('/recipes');
  await page.getByRole('link', { name: /Recipe 001/ }).click();
  await page.getByRole('button', { name: 'Add Recipe 001 to favourites' }).click();
  await expect(page.getByRole('button', { name: 'Remove Recipe 001 from favourites' })).toBeVisible();
  recipes[0].version += 1;
  await page.getByRole('button', { name: 'Remove Recipe 001 from favourites' }).click();
  await expect(page.getByRole('alert')).toContainText('Recipe changed elsewhere');
  await page.getByRole('button', { name: 'Reload recipe' }).click();
  await page.getByRole('button', { name: 'Remove Recipe 001 from favourites' }).click();
  await expect(page.getByRole('button', { name: 'Add Recipe 001 to favourites' })).toBeVisible();
});
