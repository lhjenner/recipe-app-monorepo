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

test('grid cards have equal heights across rows with and without tags', async ({ page }) => {
  await mockRecipeApi(page, {
    listResponse: (url) => ({
      status: 200,
      body: {
        items: recipes.slice(0, 8).map((recipe, index) => ({
          ...recipe,
          name: index === 6 ? 'A much longer recipe name with several words' : recipe.name,
          tags: index === 1 || index === 6
            ? (index === 1 ? ['breakfast'] : ['breakfast', 'dinner', 'vegetarian', 'quick'])
              .map((text, position) => ({ position, text }))
            : [],
        })),
        totalCount: 8,
        page: 1,
        pageSize: Number(url.searchParams.get('pageSize')),
      },
    }),
  });
  await page.addInitScript(() => localStorage.setItem('recipe-list-view', 'grid'));
  await page.goto('/recipes');
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(8);

  for (const width of [1920, 1280, 375]) {
    const mobileLoad = width === 375
      ? page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === '/api/recipes' && url.searchParams.get('pageSize') === '25';
      })
      : null;
    await page.setViewportSize({ width, height: 900 });
    if (mobileLoad) await mobileLoad;
    await expect(cards).toHaveCount(8);
    const boxes = await Promise.all((await cards.all()).map((card) => card.boundingBox()));
    for (const box of boxes) {
      expect(box).not.toBeNull();
      expect(Math.abs(box!.height - boxes[0]!.height)).toBeLessThan(1);
    }
    for (const index of [1, 6]) {
      const card = cards.nth(index);
      const tags = await card.getByLabel('Tags').boundingBox();
      const content = await card.locator('.recipe-grid-card-content').boundingBox();
      expect(Math.abs(tags!.x - boxes[index]!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(tags!.y + tags!.height - boxes[index]!.y - boxes[index]!.height)).toBeLessThanOrEqual(1);
      expect(content!.y + content!.height).toBeLessThanOrEqual(tags!.y);
    }
    const longCard = cards.nth(6);
    const lastTag = await longCard.getByText('Quick', { exact: true }).boundingBox();
    expect(lastTag!.y + lastTag!.height).toBeLessThanOrEqual(boxes[6]!.y + boxes[6]!.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  const emptyCardLink = cards.first().getByRole('link');
  const linkBox = await emptyCardLink.boundingBox();
  await emptyCardLink.click({ position: { x: 10, y: linkBox!.height - 4 } });
  await expect(page).toHaveURL(`/recipes/${recipes[0].id}`);
});

for (const { width, grid } of [
  { width: 375, grid: true },
  { width: 1280, grid: false },
  { width: 1280, grid: true },
]) {
  test(`initial loading is spaced below filters at ${width}px in ${grid ? 'grid' : 'list'} view`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    await mockRecipeApi(page, {
      listResponse: async (url) => {
        await gate;
        return {
          status: 200,
          body: {
            items: [recipes[0]],
            totalCount: 1,
            page: 1,
            pageSize: Number(url.searchParams.get('pageSize')),
          },
        };
      },
    });
    if (grid && width > 700) {
      await page.addInitScript(() => localStorage.setItem('recipe-list-view', 'grid'));
    }
    await page.goto('/recipes');
    const loading = page.getByText('Loading recipes…');
    await expect(loading).toBeVisible();
    const filters = await page.locator('.recipe-filter-row').boundingBox();
    const message = await loading.boundingBox();
    expect(message!.y - (filters!.y + filters!.height)).toBeGreaterThanOrEqual(32);
    release();
    await expect(page.getByRole('link', { name: /recipe 001/i })).toBeVisible();
  });
}

test('uses the Tags dropdown font for Source and Sort controls and options', async ({ page }) => {
  await mockRecipeApi(page);
  await page.route('**/api/recipes/filter-options', (route) => route.fulfill({
    json: { sources: ['Family'], tags: ['quick'], hasNoSource: false },
  }));
  await page.goto('/recipes');

  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const tagFont = await page.getByRole('button', { name: 'Tags' }).evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight];
    });
    for (const name of ['Source', 'Sort']) {
      const select = page.getByRole('combobox', { name });
      for (const control of [select, select.locator('option').nth(1)]) {
        expect(await control.evaluate((element) => {
          const style = getComputedStyle(element);
          return [style.fontFamily, style.fontSize, style.fontWeight, style.lineHeight];
        })).toEqual(tagFont);
      }
    }
  }
});

test('places mobile recipe controls in paired rows without changing desktop layout', async ({ page }) => {
  await mockRecipeApi(page);
  await page.route('**/api/recipes/filter-options', (route) => route.fulfill({
    json: { sources: ['Family'], tags: ['quick'], hasNoSource: false },
  }));
  await page.goto('/recipes');

  for (const width of [320, 375, 700]) {
    await page.setViewportSize({ width, height: 900 });
    const add = await page.getByRole('main').getByRole('link', { name: 'Add Recipe' }).boundingBox();
    const favourite = await page.getByRole('checkbox', { name: 'Favourites only' }).boundingBox();
    const source = await page.getByRole('combobox', { name: 'Source' }).boundingBox();
    const tags = await page.getByRole('button', { name: 'Tags' }).boundingBox();
    const sort = await page.getByRole('combobox', { name: 'Sort' }).boundingBox();
    const clear = await page.getByRole('button', { name: 'Clear Filters' }).boundingBox();
    const search = await page.getByRole('searchbox', { name: 'Search recipes' }).boundingBox();
    for (const [left, right] of [[add, favourite], [source, tags], [sort, clear]]) {
      expect(left).not.toBeNull();
      expect(right).not.toBeNull();
      expect(left!.x + left!.width).toBeLessThanOrEqual(right!.x);
      expect(Math.abs((left!.y + left!.height / 2) - (right!.y + right!.height / 2))).toBeLessThan(12);
    }
    expect(search!.y).toBeGreaterThanOrEqual(add!.y + add!.height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  await page.getByRole('searchbox', { name: 'Search recipes' }).fill('tofu');
  await page.getByRole('combobox', { name: 'Source' }).selectOption('Family');
  await page.getByRole('button', { name: 'Tags' }).click();
  await page.getByRole('checkbox', { name: 'Quick' }).check();
  await page.getByRole('combobox', { name: 'Sort' }).selectOption('name-desc');
  await page.getByRole('checkbox', { name: 'Favourites only' }).check();
  await page.getByRole('button', { name: 'Clear Filters' }).click();
  await expect(page.getByRole('checkbox', { name: 'Favourites only' })).not.toBeChecked();
  await expect(page.getByRole('combobox', { name: 'Source' })).toHaveValue('');
  await expect(page.getByRole('combobox', { name: 'Sort' })).toHaveValue('name-desc');
  await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toHaveValue('tofu');
  await expect(page).not.toHaveURL(/tag=quick/);
  await page.getByRole('checkbox', { name: 'Favourites only' }).check();

  for (const width of [701, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('checkbox', { name: 'Favourites only' })).toBeChecked();
    const desktopAdd = await page.getByRole('main').getByRole('link', { name: 'Add Recipe' }).boundingBox();
    const desktopFavourite = await page.getByRole('checkbox', { name: 'Favourites only' }).boundingBox();
    expect(desktopFavourite!.y).toBeGreaterThan(desktopAdd!.y + desktopAdd!.height);
    await expect(page.getByRole('group', { name: 'Recipe view' })).toBeVisible();
  }
});

test('places Add Recipe, search and view toggle together on desktop in both views', async ({ page }) => {
  await mockRecipeApi(page);
  await page.goto('/recipes?search=tofu');

  for (const width of [701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of ['List', 'Grid']) {
      await page.getByRole('button', { name: view, exact: true }).click();
      const add = page.getByRole('main').getByRole('link', { name: 'Add Recipe' });
      const search = page.getByRole('searchbox', { name: 'Search recipes' });
      await expect(add).toHaveAttribute('href', '/recipes/new');
      await expect(search).toHaveValue('tofu');
      await expect(search).toHaveAttribute('aria-describedby', 'recipe-search-help');
      const toggle = page.getByRole('group', { name: 'Recipe view' });
      const [addBox, searchBox, toggleBox] = await Promise.all([
        add.boundingBox(), search.boundingBox(), toggle.boundingBox(),
      ]);
      const addGap = searchBox!.x - (addBox!.x + addBox!.width);
      const toggleGap = toggleBox!.x - (searchBox!.x + searchBox!.width);
      expect(addGap).toBeGreaterThanOrEqual(0);
      expect(addGap).toBeLessThanOrEqual(24);
      expect(toggleGap).toBeGreaterThanOrEqual(0);
      expect(toggleGap).toBeLessThanOrEqual(24);
      expect(Math.abs(addBox!.y + addBox!.height / 2 - searchBox!.y - searchBox!.height / 2))
        .toBeLessThan(4);
      expect(Math.abs(toggleBox!.y + toggleBox!.height / 2 - searchBox!.y - searchBox!.height / 2))
        .toBeLessThan(4);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
  }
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
  const searchBox = await page.getByRole('searchbox', { name: 'Search recipes' }).boundingBox();
  const viewBox = await page.getByRole('group', { name: 'Recipe view' }).boundingBox();
  expect(viewBox!.x).toBeGreaterThanOrEqual(searchBox!.x + searchBox!.width);
  expect(Math.abs(viewBox!.y + viewBox!.height / 2 - searchBox!.y - searchBox!.height / 2))
    .toBeLessThan(4);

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
  const mobileLoad = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/api/recipes' && url.searchParams.get('pageSize') === '25';
  });
  await page.setViewportSize({ width: 375, height: 900 });
  await mobileLoad;
  await expect(cards).toHaveCount(5);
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
    return [style.borderWidth, style.padding, style.borderRadius, style.backgroundImage, style.color];
  });
  expect(badgeStyle[0]).toBe('0px');
  expect(badgeStyle[3]).toBe(await page.locator('.recipe-image-placeholder').first()
    .evaluate((element) => getComputedStyle(element).backgroundImage));
  expect(badgeStyle[4]).toBe('rgb(49, 91, 70)');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await expect(listTag).toHaveCSS('color', 'rgb(180, 225, 193)');
  expect(await listTag.evaluate((element) => getComputedStyle(element).backgroundImage))
    .toBe(await page.locator('.recipe-image-placeholder').first()
      .evaluate((element) => getComputedStyle(element).backgroundImage));
  await page.evaluate(() => { delete document.documentElement.dataset.theme; });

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
    return [style.borderWidth, style.padding, style.borderRadius, style.backgroundImage, style.color];
  })).toEqual(badgeStyle);
  await page.goto(`/recipes/${recipes[0].id}`);
  const detailTag = page.getByLabel('Recipe tags').getByText('quick', { exact: true });
  await expect(detailTag).toBeVisible();
  expect(await detailTag.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.borderWidth, style.padding, style.borderRadius, style.backgroundImage, style.color];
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
