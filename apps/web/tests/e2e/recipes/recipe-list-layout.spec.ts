import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { mockRecipeApi, recipeSummary } from '../support/mockRecipeApi.ts';

const recipes = Array.from({ length: 130 }, (_, index) => recipeSummary({
  id: `019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
  name: `Recipe ${String(index + 1).padStart(3, '0')}`,
}));

test.beforeEach(async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
});

for (const width of [375, 1920]) {
  test(`grid retains cards and loads fixed-size pages at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    let failSecondPage = true;
    let releaseFailure: () => void = () => undefined;
    const failureGate = new Promise<void>((resolve) => { releaseFailure = resolve; });
    const api = await mockRecipeApi(page, {
      listResponse: async (url) => {
        const pageNumber = Number(url.searchParams.get('page'));
        const size = Number(url.searchParams.get('pageSize'));
        if (size > 100) return { status: 400, body: { title: 'Invalid page size' } };
        if (pageNumber === 2 && failSecondPage) {
          failSecondPage = false;
          await failureGate;
          return { status: 503, body: { title: 'Batch unavailable' } };
        }
        return {
          status: 200,
          body: {
            items: recipes.slice((pageNumber - 1) * size, pageNumber * size),
            totalCount: recipes.length,
            page: pageNumber,
            pageSize: size,
          },
        };
      },
    });
    if (width > 700) {
      await page.addInitScript(() => localStorage.setItem('recipe-list-view', 'grid'));
    }
    await page.goto('/recipes');
    const batchSize = width <= 700 ? 25 : 50;
    await expect(page.getByRole('article')).toHaveCount(batchSize);
    if (width > 700) {
      await page.keyboard.press('End');
    } else {
      await page.getByLabel('Load more recipes').scrollIntoViewIfNeeded();
    }
    await expect.poll(() => api.listRequests.some((query) => new URLSearchParams(query).get('page') === '2')).toBe(true);
    await expect(page.getByRole('article')).toHaveCount(batchSize);
    await expect(page.getByText('Loading more recipes…')).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    releaseFailure();
    await expect(page.getByText('Batch unavailable')).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(batchSize);
    await page.getByRole('button', { name: /retry more recipes/i }).click();
    await expect(page.getByRole('article')).toHaveCount(batchSize * 2);

    while (await page.getByRole('article').count() < recipes.length) {
      await page.getByLabel('Load more recipes').scrollIntoViewIfNeeded();
      const count = await page.getByRole('article').count();
      await expect.poll(() => page.getByRole('article').count()).toBeGreaterThan(count);
    }
    await expect(page.getByRole('article')).toHaveCount(recipes.length);
    const requests = api.listRequests.map((query) => new URLSearchParams(query));
    expect(requests.every((query) => Number(query.get('pageSize')) === batchSize)).toBe(true);
    expect(Math.max(...requests.map((query) => Number(query.get('page'))))).toBe(Math.ceil(recipes.length / batchSize));
  });
}

test('lays out summaries and provides a checkbox tags dropdown and inline view switch', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await mockRecipeApi(page, {
    listResponse: () => ({
      status: 200,
      body: {
        items: recipes.slice(0, 5).map((recipe) => ({
          ...recipe,
          sourceText: 'Family',
          tags: [{ position: 0, text: 'quick' }, { position: 1, text: 'dinner' }],
        })),
        totalCount: 5,
        page: 1,
        pageSize: 25,
      },
    }),
  });
  await page.route('**/api/recipes/filter-options', (route) => route.fulfill({
    json: { sources: ['Family'], tags: ['quick', 'dinner'], hasNoSource: false },
  }));
  await page.goto('/recipes');

  const first = page.getByRole('link', { name: /recipe 001/i });
  const thumbnail = first.locator('.recipe-summary-thumbnail');
  const name = first.getByText('Recipe 001');
  const source = first.getByText('Family');
  const tags = first.getByLabel('Tags');
  await expect(first).toBeVisible();
  const thumbBox = await thumbnail.boundingBox();
  const nameBox = await name.boundingBox();
  const sourceBox = await source.boundingBox();
  const tagsBox = await tags.boundingBox();
  expect(thumbBox!.x + thumbBox!.width).toBeLessThanOrEqual(nameBox!.x);
  expect(sourceBox!.y).toBeGreaterThan(nameBox!.y);
  expect(tagsBox!.y).toBeGreaterThan(sourceBox!.y);

  await page.getByRole('button', { name: /tags/i }).click();
  await page.getByRole('checkbox', { name: 'Quick' }).check();
  await page.getByRole('checkbox', { name: 'Dinner' }).check();
  await expect(page).toHaveURL(/tag=quick/);
  await expect(page).toHaveURL(/tag=dinner/);
  await page.reload();
  await page.getByRole('button', { name: 'Tags' }).click();
  await expect(page.getByRole('checkbox', { name: 'Quick' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Dinner' })).toBeChecked();
  await page.keyboard.press('Escape');
  const clearBox = await page.getByRole('button', { name: 'Clear Filters' }).boundingBox();
  const gridBox = await page.getByRole('button', { name: 'Grid' }).boundingBox();
  expect(gridBox!.x).toBeGreaterThan(clearBox!.x);
  expect(Math.abs(gridBox!.y - clearBox!.y)).toBeLessThan(8);

  await page.getByRole('button', { name: 'Grid' }).click();
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(5);
  const boxes = await Promise.all((await cards.all()).map((card) => card.boundingBox()));
  expect(boxes[0]!.y).toBe(boxes[3]!.y);
  expect(boxes[4]!.y).toBeGreaterThan(boxes[0]!.y);
  const gridThumbnail = await cards.first().locator('.recipe-summary-thumbnail').boundingBox();
  const gridTags = await cards.first().getByLabel('Tags').boundingBox();
  expect(gridTags!.y).toBeGreaterThanOrEqual(gridThumbnail!.y + gridThumbnail!.height);
  expect(gridTags!.x).toBeLessThanOrEqual(gridThumbnail!.x + 16);
  await page.setViewportSize({ width: 375, height: 900 });
  const mobileThumbnail = await cards.first().locator('.recipe-summary-thumbnail').boundingBox();
  const mobileTags = await cards.first().getByLabel('Tags').boundingBox();
  expect(mobileTags!.y).toBeGreaterThanOrEqual(mobileThumbnail!.y + mobileThumbnail!.height);
  expect(mobileTags!.x).toBeLessThanOrEqual(mobileThumbnail!.x + 16);
});

test('shares tag and toggle styling and makes the full tag option clickable', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await mockRecipeApi(page, {
    listResponse: () => ({
      status: 200,
      body: {
        items: [{ ...recipes[0], tags: [{ position: 0, text: 'quick' }] }],
        totalCount: 1,
        page: 1,
        pageSize: 25,
      },
    }),
  });
  await page.route('**/api/recipes/filter-options', (route) => route.fulfill({
    json: { sources: ['Family'], tags: ['quick'], hasNoSource: false },
  }));
  await page.goto('/recipes');

  const active = page.getByRole('button', { name: 'List', pressed: true });
  await expect(active).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(active.locator('svg')).toHaveCSS('color', 'rgb(255, 255, 255)');
  const listTag = page.getByRole('link', { name: /recipe 001/i }).getByText('Quick');
  const badgeStyle = await listTag.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.borderWidth, style.borderColor, style.padding, style.borderRadius, style.backgroundColor];
  });
  expect(badgeStyle[0]).toBe('1px');

  const toggle = page.getByRole('checkbox', { name: 'Favourites only' });
  await expect(toggle).toHaveCSS('appearance', 'none');
  await toggle.check();
  await expect(page).toHaveURL(/favourites=true/);

  const tagButton = page.getByRole('button', { name: 'Tags' });
  expect(await tagButton.evaluate((element) => getComputedStyle(element, '::before').content)).toBe('none');
  await tagButton.click();
  const option = page.getByRole('group', { name: 'Tags' }).getByText('Quick', { exact: true });
  await option.click();
  await expect(page.getByRole('checkbox', { name: 'Quick' })).toBeChecked();
  const optionBox = await option.boundingBox();
  await option.click({ position: { x: optionBox!.width - 4, y: optionBox!.height / 2 } });
  await expect(page.getByRole('checkbox', { name: 'Quick' })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Quick' }).check();
  await page.getByRole('heading', { name: 'Recipe List' }).click();
  await expect(tagButton).toHaveAttribute('aria-expanded', 'false');
  await expect(page).toHaveURL(/tag=quick/);

  for (const name of ['Source', 'Sort']) {
    const selectOption = page.getByRole('combobox', { name }).locator('option').nth(1);
    await expect(selectOption).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  }
  const grid = page.getByRole('button', { name: 'Grid' });
  await grid.click();
  await expect(grid).toHaveCSS('color', 'rgb(255, 255, 255)');
  const gridTag = page.getByRole('article').first().getByText('Quick');
  expect(await gridTag.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.borderWidth, style.borderColor, style.padding, style.borderRadius, style.backgroundColor];
  })).toEqual(badgeStyle);
  await page.goto(`/recipes/${recipes[0].id}`);
  const detailTag = page.getByLabel('Recipe tags').getByText('quick', { exact: true });
  await expect(detailTag).toBeVisible();
  expect(await detailTag.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.borderWidth, style.borderColor, style.padding, style.borderRadius, style.backgroundColor];
  })).toEqual(badgeStyle);
});

test.describe('touch tag selection', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 800 } });

  test('toggles a tag by tapping its text, row, and checkbox', async ({ page }) => {
    await mockRecipeApi(page);
    await page.route('**/api/recipes/filter-options', (route) => route.fulfill({
      json: { sources: [], tags: ['quick'], hasNoSource: false },
    }));
    await page.goto('/recipes');
    await page.getByRole('button', { name: 'Tags' }).tap();
    const option = page.getByRole('group', { name: 'Tags' }).getByText('Quick', { exact: true });
    const checkbox = page.getByRole('checkbox', { name: 'Quick' });
    await option.tap();
    await expect(checkbox).toBeChecked();
    const box = await option.boundingBox();
    await option.tap({ position: { x: box!.width - 4, y: box!.height / 2 } });
    await expect(checkbox).not.toBeChecked();
    await checkbox.tap();
    await expect(checkbox).toBeChecked();
  });
});
