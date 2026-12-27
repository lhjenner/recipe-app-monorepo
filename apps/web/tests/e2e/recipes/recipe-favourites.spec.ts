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
    isArchived: false,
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
        !recipe.isArchived
        && recipe.name.toLowerCase().includes(search)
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
  await page.route('**/api/recipes/*/archive', async (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2);
    const recipe = recipes.find((item) => item.id === id);
    const request = route.request().postDataJSON() as { version: number };
    if (!recipe || recipe.version !== request.version) {
      await route.fulfill({ status: 409, json: { detail: 'Recipe changed elsewhere.' } });
      return;
    }
    recipe.isArchived = true;
    recipe.isFavourite = false;
    recipe.version += 1;
    await route.fulfill({
      json: { id: recipe.id, isArchived: true, isFavourite: false, version: recipe.version },
    });
  });
  await page.route('**/api/recipes/*/restore', async (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-2);
    const recipe = recipes.find((item) => item.id === id);
    const request = route.request().postDataJSON() as { version: number };
    if (!recipe || recipe.version !== request.version) {
      await route.fulfill({ status: 409, json: { detail: 'Recipe changed elsewhere.' } });
      return;
    }
    recipe.isArchived = false;
    recipe.isFavourite = false;
    recipe.version += 1;
    await route.fulfill({
      json: { id: recipe.id, isArchived: false, isFavourite: false, version: recipe.version },
    });
  });
  await page.route('**/api/recipes/archived', (route) => route.fulfill({
    json: {
      items: recipes.filter((recipe) => recipe.isArchived),
      totalCount: recipes.filter((recipe) => recipe.isArchived).length,
      page: 1,
      pageSize: 25,
    },
  }));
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

test('PRD09 integrated: favourite, archive, archived restore, and unfavourite stay consistent', async ({ page }) => {
  const { recipes } = await setupRecipes(page, 0);
  await page.goto('/recipes');

  await page.getByRole('button', { name: 'Add Recipe 001 to favourites' }).click();
  await expect(page.getByRole('button', { name: 'Remove Recipe 001 from favourites' }))
    .toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Archive Recipe 001' }).click();
  const archiveDialog = page.getByRole('dialog', { name: 'Archive Recipe 001?' });
  await expect(archiveDialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await archiveDialog.getByRole('button', { name: 'Archive', exact: true }).click();

  await expect(page.getByRole('article', { name: 'Recipe 001' })).toHaveCount(0);
  expect(recipes[0].isFavourite).toBe(false);
  expect(recipes[0].isArchived).toBe(true);

  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/recipes/archived');
  const archivedCard = page.getByRole('article', { name: 'Recipe 001' });
  await expect(archivedCard).toBeVisible();
  await expect(archivedCard.getByRole('button', { name: /favourite/i })).toHaveCount(0);
  await archivedCard.getByRole('button', { name: 'Restore Recipe 001' }).click();
  await page.getByRole('dialog', { name: 'Restore Recipe 001?' })
    .getByRole('button', { name: 'Restore', exact: true }).click();

  await expect(page.getByText('No archived recipes')).toBeVisible();
  await page.goto('/recipes');
  await expect(page.getByRole('article', { name: 'Recipe 001' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Recipe 001 to favourites' }))
    .toHaveAttribute('aria-pressed', 'false');
  expect(recipes[0].isFavourite).toBe(false);
  expect(recipes[0].isArchived).toBe(false);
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

test('detail favourite sits left of Edit on desktop and moves into the mobile menu', async ({ page }) => {
  await setupRecipes(page, 0);
  await page.goto('/recipes');
  await page.getByRole('link', { name: /Recipe 001/ }).click();
  const edit = page.getByRole('link', { name: 'Edit', exact: true });
  let star = page.getByRole('button', { name: 'Add Recipe 001 to favourites' });
  const actions = page.locator('.recipe-detail-actions');

  await page.setViewportSize({ width: 701, height: 800 });
  await expect(actions.getByRole('button', { name: 'Add Recipe 001 to favourites' })).toBeVisible();
  const [starBox, editBox] = await Promise.all([star.boundingBox(), edit.boundingBox()]);
  expect(starBox).not.toBeNull();
  expect(editBox).not.toBeNull();
  expect(starBox!.x + starBox!.width).toBeLessThanOrEqual(editBox!.x);
  expect(Math.abs(starBox!.y - editBox!.y)).toBeLessThan(2);
  await star.click();
  star = page.getByRole('button', { name: 'Remove Recipe 001 from favourites' });
  await expect(star).toHaveAttribute('aria-pressed', 'true');

  await page.setViewportSize({ width: 700, height: 800 });
  await expect(star).toHaveCount(0);
  await expect(actions.getByRole('button', { name: /favourites/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Recipe actions' }).click();
  await expect(page.getByRole('button', { name: 'Remove Favourite' })).toBeVisible();

  await page.setViewportSize({ width: 701, height: 800 });
  await expect(actions.getByRole('button', { name: 'Remove Recipe 001 from favourites' }))
    .toHaveAttribute('aria-pressed', 'true');
});

test('mobile menu preserves favourite, archive, and restore state and versions', async ({ page }) => {
  const { recipes } = await setupRecipes(page, 0);
  const recipe = recipes[0];
  const requests: Array<{ action: string; version: number }> = [];
  await page.route(/\/api\/recipes\/[^/]+\/(archive|restore)$/, async (route) => {
    const action = new URL(route.request().url()).pathname.split('/').at(-1)!;
    const { version } = route.request().postDataJSON() as { version: number };
    requests.push({ action, version });
    if (version !== recipe.version) {
      await route.fulfill({ status: 409, json: { detail: 'Recipe changed elsewhere.' } });
      return;
    }
    recipe.version += 1;
    recipe.isFavourite = false;
    await route.fulfill({
      json: { id: recipe.id, isArchived: action === 'archive', isFavourite: false, version: recipe.version },
    });
  });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(`/recipes/${recipe.id}`);
  const trigger = page.getByRole('button', { name: 'Recipe actions' });
  await trigger.click();
  await page.getByRole('button', { name: 'Add Favourite' }).click();
  await trigger.click();
  await expect(page.getByRole('button', { name: 'Remove Favourite' })).toBeVisible();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  const archiveDialog = page.getByRole('dialog', { name: 'Archive Recipe 001?' });
  await expect(archiveDialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await archiveDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger).toBeFocused();
  expect(requests).toHaveLength(0);
  await trigger.click();
  await page.getByRole('button', { name: 'Archive', exact: true }).click();
  await archiveDialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await trigger.click();
  const menu = page.getByRole('group', { name: 'Recipe actions' });
  await expect(menu.locator('a, button')).toHaveText(['Edit', 'Restore']);
  await expect(menu.getByRole('button', { name: 'Restore' })).toHaveCSS('color', 'rgb(49, 91, 70)');
  await menu.getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('dialog', { name: 'Restore Recipe 001?' })
    .getByRole('button', { name: 'Restore', exact: true }).click();
  await trigger.click();
  await expect(menu.getByRole('button', { name: 'Add Favourite' })).toBeVisible();
  await menu.getByRole('button', { name: 'Add Favourite' }).click();
  await trigger.click();
  await expect(menu.getByRole('button', { name: 'Remove Favourite' })).toBeVisible();
  expect(requests).toEqual([
    { action: 'archive', version: recipe.version - 3 },
    { action: 'restore', version: recipe.version - 2 },
  ]);
});

for (const width of [1280]) {
  test(`detail favourite matches recipe list styling at ${width}px`, async ({ page }) => {
    await setupRecipes(page, 0);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/recipes');
    const listStar = page.getByRole('button', { name: 'Add Recipe 001 to favourites' });
    const properties = ['color', 'background-color', 'border-color', 'border-width',
      'border-style', 'border-radius', 'width', 'height', 'padding', 'cursor'];
    const listStyle = await listStar.evaluate((element, names) => {
      const style = getComputedStyle(element);
      return Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)]));
    }, properties);
    await listStar.hover();
    const hoverStyle = await listStar.evaluate((element) => {
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, border: style.borderColor };
    });

    await page.getByRole('link', { name: /Recipe 001/ }).click();
    await page.mouse.move(0, 0);
    const detailStar = page.getByRole('button', { name: 'Add Recipe 001 to favourites' });
    for (const [property, value] of Object.entries(listStyle)) {
      await expect(detailStar).toHaveCSS(property, value);
    }
    await detailStar.hover();
    await expect(detailStar).toHaveCSS('background-color', hoverStyle.background);
    await expect(detailStar).toHaveCSS('border-color', hoverStyle.border);
  });
}

test('recipe actions have hover feedback and the archive dialog keeps its button styles', async ({ page }) => {
  await setupRecipes(page, 0);
  await page.goto('/recipes');
  const star = page.getByRole('button', { name: 'Add Recipe 001 to favourites' });
  const background = await star.evaluate((element) => getComputedStyle(element).backgroundColor);
  await star.hover();
  await expect.poll(() => star.evaluate((element) => getComputedStyle(element).backgroundColor))
    .not.toBe(background);
  await page.mouse.move(0, 0);

  await page.getByRole('button', { name: 'Archive Recipe 001' }).click();
  const dialog = page.getByRole('dialog', { name: 'Archive Recipe 001?' });
  const confirm = dialog.getByRole('button', { name: 'Archive', exact: true });
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  await expect(dialog.getByRole('button')).toHaveText(['Archive', 'Cancel']);
  await expect(cancel).toBeFocused();
  await expect(confirm).toHaveCSS('background-color', 'rgb(201, 74, 74)');
  await expect(cancel).toHaveCSS('border-top-color', 'rgb(201, 74, 74)');
  await cancel.click();
  await expect(dialog).not.toBeVisible();
});

for (const view of ['list', 'grid', 'mobile', 'detail'] as const) {
  test(`archive uses danger-secondary styling in ${view}`, async ({ page }) => {
    await setupRecipes(page, 0);
    if (view === 'grid') {
      await page.addInitScript(() => localStorage.setItem('recipe-list-view', 'grid'));
    }
    if (view === 'mobile') await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/recipes');
    if (view === 'detail') await page.getByRole('link', { name: /Recipe 001/ }).click();
    const archive = page.getByRole('button', {
      name: view === 'detail' ? 'Archive' : 'Archive Recipe 001',
      exact: true,
    });
    await expect(archive).toHaveClass(/btn-danger-secondary/);
    await expect(archive).toHaveCSS('color', 'rgb(201, 74, 74)');
    await expect(archive).toHaveCSS('border-top-color', 'rgb(201, 74, 74)');
    if (view === 'grid' || view === 'mobile') {
      await expect(archive.locator('svg')).toBeVisible();
      await expect(archive.locator('svg')).toHaveAttribute('aria-hidden', 'true');
      await expect(archive.getByText('Archive')).toBeHidden();
    } else {
      await expect(archive.locator('svg')).toHaveCount(0);
      await expect(archive).toHaveText('Archive');
      if (view === 'list') await expect(archive.getByText('Archive')).toBeVisible();
    }
    await archive.hover();
    await expect(archive).toHaveCSS('color', 'rgb(140, 45, 45)');
    await expect(archive).toHaveCSS('border-top-color', 'rgb(140, 45, 45)');
  });
}

test('archived recipes use desktop list and mobile grid without stars and restore in place', async ({ page }) => {
  const archived = {
    ...recipeSummary({ id: recipeDetail.id, name: 'tofu bowl' }),
    sourceText: 'Family',
    tags: [{ position: 0, text: 'quick' }],
    isArchived: true,
  };
  let restored = false;
  await page.route('**/api/recipes/archived', (route) => route.fulfill({
    json: { items: restored ? [] : [archived], totalCount: restored ? 0 : 1, page: 1, pageSize: 1 },
  }));
  await page.route('**/api/recipes/*/restore', (route) => {
    restored = true;
    return route.fulfill({ json: { id: archived.id, isArchived: false, isFavourite: false, version: 2 } });
  });
  await page.goto('/recipes/archived');
  const row = page.locator('.recipe-list-row');
  await expect(row).toHaveCount(1);
  await expect(row.getByRole('link', { name: /tofu bowl/i })).toHaveAttribute('href', `/recipes/${archived.id}`);
  await expect(row.getByText('Family')).toBeVisible();
  await expect(row.getByText('Quick')).toBeVisible();
  await expect(row.getByRole('button', { name: /favourite/i })).toHaveCount(0);
  const desktopRestore = row.getByRole('button', { name: 'Restore Tofu Bowl' });
  await expect(desktopRestore.getByText('Restore')).toBeVisible();
  await expect(desktopRestore.locator('svg')).toHaveCount(0);
  await page.setViewportSize({ width: 700, height: 800 });
  const card = page.getByRole('article', { name: 'Tofu Bowl' });
  await expect(row).toHaveCount(0);
  await expect(card).toBeVisible();
  await expect(card.getByRole('link', { name: /tofu bowl/i })).toHaveAttribute('href', `/recipes/${archived.id}`);
  await expect(card.getByText('Source: Family')).toBeVisible();
  await expect(card.getByText('Quick')).toBeVisible();
  await expect(card.getByRole('button', { name: /favourite/i })).toHaveCount(0);
  await page.setViewportSize({ width: 701, height: 800 });
  await expect(row).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(card).toBeVisible();
  const restore = card.getByRole('button', { name: 'Restore Tofu Bowl' });
  await expect(restore).toHaveClass(/btn-secondary/);
  await expect(restore).toHaveCSS('background-color', 'rgb(213, 245, 35)');
  await expect(restore.locator('svg')).toBeVisible();
  await expect(restore.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  await expect(restore.getByText('Restore')).toBeHidden();
  await expect(restore).toHaveCSS('width', '36px');
  const background = await restore.evaluate((element) => getComputedStyle(element).backgroundColor);
  await restore.hover();
  await expect.poll(() => restore.evaluate((element) => getComputedStyle(element).backgroundColor))
    .not.toBe(background);
  await expect(restore).toHaveCSS('background-color', 'rgb(238, 241, 237)');
  await expect(restore).toHaveCSS('border-top-color', 'rgb(169, 181, 170)');
  await restore.click();
  const dialog = page.getByRole('dialog', { name: 'Restore Tofu Bowl?' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(card).toHaveCount(1);
  await restore.click();
  await dialog.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.getByText('No archived recipes')).toBeVisible();
  await expect(page).toHaveURL('/recipes/archived');
});

test('archived recipe view uses the secondary Restore button', async ({ page }) => {
  await mockRecipeApi(page, {
    detailResponse: () => ({ status: 200, body: { ...recipeDetail, isArchived: true } }),
  });
  await page.goto(`/recipes/${recipeDetail.id}`);
  const restore = page.getByRole('button', { name: 'Restore', exact: true });
  await expect(restore).toHaveClass(/btn-secondary/);
  await expect(restore).toHaveCSS('background-color', 'rgb(213, 245, 35)');
  await expect(restore.locator('svg')).toHaveCount(0);
  const edit = page.getByRole('link', { name: 'Edit', exact: true });
  for (const control of [restore, edit]) {
    await control.hover();
    await expect(control).toHaveCSS('background-color', 'rgb(238, 241, 237)');
    await expect(control).toHaveCSS('border-top-color', 'rgb(169, 181, 170)');
  }
  await restore.evaluate((element: HTMLButtonElement) => { element.disabled = true; });
  await restore.hover({ force: true });
  await expect(restore).toHaveCSS('background-color', 'rgb(179, 179, 179)');
  await expect(restore).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  await page.setViewportSize({ width: 375, height: 800 });
  const trigger = page.getByRole('button', { name: 'Recipe actions' });
  await trigger.click();
  const menu = page.getByRole('group', { name: 'Recipe actions' });
  await expect(menu.locator('a, button')).toHaveText(['Edit', 'Restore']);
  await menu.getByRole('button', { name: 'Restore' }).click();
  await page.getByRole('dialog', { name: 'Restore Tofu Bowl?' })
    .getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger).toBeFocused();
});
