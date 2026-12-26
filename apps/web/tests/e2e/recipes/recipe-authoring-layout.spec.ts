import { expect, test, type Page } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { ingredient, type IngredientSummary } from '../support/mockIngredientListApi.ts';
import { syntheticPngBytes } from '../support/mockRecipeApi.ts';

async function setupEditor(page: Page, ingredients: IngredientSummary[] = []) {
  await mockAuthApi(page, { hasSession: true });
  await page.route('**/api/ingredients?**', (route) => route.fulfill({
    json: { items: ingredients, totalCount: ingredients.length, page: 1, pageSize: 100 },
  }));
  await page.route('**/api/recipes/authoring-options', (route) => route.fulfill({
    json: { tags: ['quick'], units: ['g'], sources: ['Family Cookbook', 'Online recipes'] },
  }));
  await page.goto('/recipes/new');
  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
}

test('shows the photo placeholder beside editor fields on desktop and below them on mobile', async ({ page }) => {
  await setupEditor(page);
  for (const width of [701, 1280, 320, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const fields = await page.locator('.recipe-authoring-grid').boundingBox();
    const photo = await page.getByRole('button', { name: 'Add photo' }).boundingBox();
    expect(fields && photo).toBeTruthy();
    await expect(page.getByRole('img', { name: 'No recipe image' })).toBeVisible();
    if (width > 700) {
      expect(photo!.x).toBeGreaterThanOrEqual(fields!.x + fields!.width);
      expect(photo!.y).toBeCloseTo(fields!.y, 1);
      expect(photo!.width).toBeCloseTo(200, 1);
    } else {
      await expect.poll(async () => {
        const currentFields = await page.locator('.recipe-authoring-grid').boundingBox();
        const currentPhoto = await page.getByRole('button', { name: 'Add photo' }).boundingBox();
        return currentFields !== null && currentPhoto !== null
          && currentPhoto.y >= currentFields.y + currentFields.height;
      }).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('previews a staged photo and returns to the placeholder when it is removed', async ({ page }) => {
  let writes = 0;
  await page.route('**/api/recipes/*/image', async (route) => {
    if (route.request().method() !== 'GET') writes++;
    await route.fulfill({ status: 200, contentType: 'image/png', body: syntheticPngBytes });
  });
  await setupEditor(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add photo' }).click();
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: syntheticPngBytes });
  await page.getByRole('button', { name: 'Use cropped photo' }).click();
  await expect(page.getByRole('img', { name: 'recipe recipe' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Replace photo' })).toBeVisible();
  await page.getByRole('button', { name: 'Replace photo' }).hover();
  await page.getByRole('button', { name: 'Remove photo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove photo' }).click();
  await expect(page.getByRole('img', { name: 'No recipe image' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add photo' })).toBeVisible();
  expect(writes).toBe(0);
});

test('shows the saved photo in edit and stages removal without changing storage', async ({ page }) => {
  const recipeId = '019a0000-0000-7000-8000-000000000001';
  let writes = 0;
  let imageAvailable = false;
  await page.route(`**/api/recipes/${recipeId}/edit`, (route) => route.fulfill({ json: {
    id: recipeId, name: 'Soup', sourceText: null, sourceUrl: null, hasImage: true,
    servingsText: null, prepTimeText: null, cookTimeText: null,
    dateAddedAtUtc: null, version: 1, tags: [], steps: [],
  } }));
  await page.route(`**/api/recipes/${recipeId}/image`, async (route) => {
    if (route.request().method() !== 'GET') writes++;
    else if (!imageAvailable) {
      await route.fulfill({ status: 500, json: { title: 'Image unavailable' } });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'image/png', body: syntheticPngBytes });
  });
  await setupEditor(page);
  await page.goto(`/recipes/${recipeId}/edit`);
  await expect(page.getByRole('alert').getByText(/Recipe image unavailable/)).toBeVisible();
  imageAvailable = true;
  await page.getByRole('button', { name: 'Retry image' }).click();
  await expect(page.getByRole('img', { name: 'Soup recipe' })).toBeVisible();
  await page.getByRole('button', { name: 'Replace photo' }).hover();
  await page.getByRole('button', { name: 'Remove photo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove photo' }).click();
  await expect(page.getByRole('img', { name: 'No recipe image' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove photo' })).toHaveCount(0);
  expect(writes).toBe(0);
});

test('refreshes the saved photo after replacing it and keeps the new version for subsequent saves', async ({ page }) => {
  const recipeId = '019a0000-0000-7000-8000-000000000001';
  const edit = {
    id: recipeId, name: 'Soup', sourceText: null, sourceUrl: null, hasImage: true,
    servingsText: null, prepTimeText: null, cookTimeText: null,
    dateAddedAtUtc: null, version: 1, tags: [], steps: [],
  };
  const versions: number[] = [];
  let reads = 0;
  let photoSaves = 0;
  await page.route(`**/api/recipes/${recipeId}/edit`, (route) => route.fulfill({ json: edit }));
  await page.route(`**/api/recipes/${recipeId}/with-photo`, async (route) => {
    photoSaves++;
    expect(route.request().method()).toBe('PUT');
    expect(route.request().headers()['content-type']).toContain('multipart/form-data');
    await route.fulfill({ json: { ...edit, version: 2, imageCleanupPending: false } });
  });
  await page.route(`**/api/recipes/${recipeId}`, async (route) => {
    versions.push(route.request().postDataJSON().version);
    await route.fulfill({ json: { ...edit, version: 3 } });
  });
  await page.route(`**/api/recipes/${recipeId}/image`, async (route) => {
    reads++;
    await route.fulfill({ status: 200, contentType: 'image/png', body: syntheticPngBytes });
  });
  await setupEditor(page);
  await page.goto(`/recipes/${recipeId}/edit`);
  await expect(page.getByRole('img', { name: 'Soup recipe' })).toBeVisible();
  const initialReads = reads;
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Replace photo' }).click();
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: syntheticPngBytes });
  await page.getByRole('button', { name: 'Use cropped photo' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Photo prepared' })).toBeVisible();
  expect(photoSaves).toBe(0);
  await page.getByRole('button', { name: 'Save and continue editing' }).click();
  await expect.poll(() => photoSaves).toBe(1);
  await expect.poll(() => reads).toBeGreaterThan(initialReads);
  await expect(page.getByRole('img', { name: 'Soup recipe' })).toBeVisible();
  await page.getByRole('button', { name: 'Save and continue editing' }).click();
  await expect.poll(() => versions.length).toBe(1);
  expect(versions).toEqual([2]);
  expect(photoSaves).toBe(1);
});

test('saves a new recipe and photo in one request and preserves the draft on failure', async ({ page }) => {
  const contentTypes: string[] = [];
  let separateImageWrites = 0;
  await page.route('**/api/recipes/with-photo', async (route) => {
    contentTypes.push(route.request().headers()['content-type'] ?? '');
    await route.fulfill({
      status: 503,
      json: { detail: 'Nothing was saved because photo storage is unavailable.' },
    });
  });
  await page.route('**/api/recipes/*/image', async (route) => {
    separateImageWrites++;
    await route.fulfill({ status: 500 });
  });
  await setupEditor(page);
  await page.getByLabel('Recipe name').fill('Soup');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add photo' }).click();
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: syntheticPngBytes });
  await page.getByRole('button', { name: 'Use cropped photo' }).click();
  await page.getByRole('button', { name: 'Save and continue editing' }).click();
  await expect(page.getByRole('alert')).toContainText('Nothing was saved');
  await expect(page.getByLabel('Recipe name')).toHaveValue('Soup');
  await expect(page.getByRole('status').filter({ hasText: 'Photo prepared' })).toBeVisible();
  expect(contentTypes).toHaveLength(1);
  expect(contentTypes[0]).toContain('multipart/form-data');
  expect(separateImageWrites).toBe(0);
});

test('reports pending cleanup after an atomic recipe and photo save', async ({ page }) => {
  const recipeId = '019a0000-0000-7000-8000-000000000001';
  const edit = {
    id: recipeId, name: 'Soup', sourceText: null, sourceUrl: null, hasImage: true,
    imageCleanupPending: true, servingsText: null, prepTimeText: null, cookTimeText: null,
    dateAddedAtUtc: null, version: 2, tags: [], steps: [],
  };
  await page.route('**/api/recipes/with-photo', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['content-type']).toContain('multipart/form-data');
    await route.fulfill({ status: 201, json: edit });
  });
  await page.route(`**/api/recipes/${recipeId}`, (route) => route.fulfill({ json: {
    id: recipeId, name: 'Soup', sourceText: null, sourceUrl: null,
    servingsText: null, prepTimeText: null, cookTimeText: null,
    dateAddedAtUtc: null, isFavourite: false, isArchived: false, version: 2,
    tags: [], steps: [], image: {
      url: `/api/recipes/${recipeId}/image`, width: 1, height: 1, sha256: 'b'.repeat(64),
    },
  } }));
  await page.route(`**/api/recipes/${recipeId}/image`, (route) => route.fulfill({
    status: 200, contentType: 'image/png', body: syntheticPngBytes,
  }));
  await setupEditor(page);
  await page.getByLabel('Recipe name').fill('Soup');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add photo' }).click();
  await (await chooser).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: syntheticPngBytes });
  await page.getByRole('button', { name: 'Use cropped photo' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Save and remove empty Steps' }).click();
  await expect(page).toHaveURL(`/recipes/${recipeId}`);
  await expect(page.getByRole('status').filter({ hasText: 'The photo changed, but' }))
    .toContainText('cleanup of the previous image is queued');
});

async function setupIngredientMaintenanceLookups(page: Page) {
  await page.route('**/api/supermarkets', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/categories', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/departments', (route) => route.fulfill({ json: [] }));
}

test('creates an Ingredient without losing the Recipe draft', async ({ page }) => {
  await setupEditor(page);
  await setupIngredientMaintenanceLookups(page);
  await page.getByLabel('Recipe name').fill('Red soup');
  await page.getByLabel('Quantity').fill('2');

  await page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' }).click();
  await page.getByRole('option', { name: 'New Ingredient' }).click();
  await expect(page.getByRole('heading', { name: 'Add Ingredient' })).toBeVisible();

  await page.route('**/api/ingredients', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 201,
      json: {
        id: '019a0000-0000-7000-8000-000000000099',
        name: 'Red Onion',
        categoryId: null,
        categoryName: null,
        excludeFromGroceryList: false,
        nutrition: null,
        nutritionSource: null,
        nutritionUpdatedAtUtc: null,
        createdAtUtc: '2026-10-25T00:00:00Z',
        updatedAtUtc: '2026-10-25T00:00:00Z',
        archivedAtUtc: null,
        version: 1,
        storeMappings: [],
        productLinks: [],
      },
    });
  });

  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Red onion');
  await page.getByRole('button', { name: 'Save ingredient' }).click();

  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
  await expect(page.getByLabel('Recipe name')).toHaveValue('Red Soup');
  await expect(page.getByLabel('Quantity')).toHaveValue('2');
  await expect(page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' }))
    .toHaveValue('Red Onion');
});

test('cancels or fails Ingredient creation and preserves the Recipe draft', async ({ page }) => {
  await setupEditor(page);
  await setupIngredientMaintenanceLookups(page);
  await page.getByLabel('Recipe name').fill('Draft soup');
  await page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' }).click();
  await page.getByRole('option', { name: 'New Ingredient' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
  await expect(page.getByLabel('Recipe name')).toHaveValue('Draft Soup');

  await page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' }).click();
  await page.getByRole('option', { name: 'New Ingredient' }).click();
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Failed onion');
  await page.route('**/api/ingredients', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 400,
        json: { title: 'Ingredient could not be created', errors: {} },
      });
    } else {
      await route.fallback();
    }
  });
  await page.getByRole('button', { name: 'Save ingredient' }).click();
  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
  await expect(page.getByLabel('Recipe name')).toHaveValue('Draft Soup');
  await expect(page.getByText('Ingredient could not be created')).toBeVisible();
});

test('offers New Ingredient first for filtered and selected Ingredients with keyboard access', async ({ page }) => {
  await setupEditor(page, [ingredient('red onion'), ingredient('carrot')]);
  await setupIngredientMaintenanceLookups(page);
  const field = page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' });
  const list = page.getByRole('listbox', { name: 'Ingredient for item 1 in step 1' });

  await field.click();
  await expect(list.getByRole('option')).toHaveText(['New Ingredient', 'Red Onion', 'Carrot']);
  const newOption = list.getByRole('option', { name: 'New Ingredient' });
  const normalOption = list.getByRole('option', { name: 'Red Onion' });
  expect(await newOption.evaluate((element) => getComputedStyle(element).color))
    .not.toBe(await normalOption.evaluate((element) => getComputedStyle(element).color));

  await field.fill('onion');
  await expect(list.getByRole('option')).toHaveText(['New Ingredient', 'Red Onion']);
  await field.press('ArrowDown');
  await field.press('ArrowDown');
  await field.press('Enter');
  await expect(field).toHaveValue('Red Onion');
  await field.click();
  await expect(list.getByRole('option').first()).toHaveText('New Ingredient');

  await field.fill('not found');
  await expect(list.getByRole('option')).toHaveText(['New Ingredient']);
  await field.press('ArrowDown');
  await expect(field).toHaveAttribute('aria-activedescendant', await newOption.getAttribute('id') ?? '');
  await field.press('Enter');
  await expect(page.getByRole('heading', { name: 'Add Ingredient' })).toBeVisible();
});

test('selected Ingredient names remain title cased without changing typed input', async ({ page }) => {
  await setupEditor(page, [ingredient('red onion')]);
  const field = page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' });
  await field.fill('red o');
  await expect(field).toHaveValue('red o');
  await page.getByRole('option', { name: 'Red Onion' }).click();
  await expect(field).toHaveValue('Red Onion');
  await page.getByLabel('Recipe name').click();
  await expect(field).toHaveValue('Red Onion');
});

test('existing Ingredient names use title case without rewriting saved item text', async ({ page }) => {
  const recipeId = '019a0000-0000-7000-8000-000000000001';
  const active = ingredient('red onion');
  const archived = ingredient('green pepper', { archived: true });
  let saved: { steps: { items: { ingredientId: string; text: string }[] }[] } | undefined;
  await page.route(`**/api/recipes/${recipeId}/edit`, (route) => route.fulfill({ json: {
    id: recipeId, name: 'Soup', sourceText: null, sourceUrl: null,
    servingsText: null, prepTimeText: null, cookTimeText: null,
    dateAddedAtUtc: '2026-10-25T00:00:00Z', version: 1, tags: [], steps: [{
      id: '019a0000-0000-7000-8000-000000000002', position: 0, instructions: '', items:
        [active, archived].map((value, position) => ({
          id: `019a0000-0000-7000-8000-00000000000${position + 3}`,
          position, kind: 'ingredient', ingredientId: value.id, text: value.name,
          quantityText: null, unitText: null, notesText: null,
        })),
    }],
  } }));
  await page.route(`**/api/recipes/${recipeId}`, async (route) => {
    saved = route.request().postDataJSON();
    await route.fulfill({ status: 400, json: { title: 'Test validation error' } });
  });
  await setupEditor(page, [active]);
  await page.goto(`/recipes/${recipeId}/edit`);
  await expect(page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' })).toHaveValue('Red Onion');
  await expect(page.getByRole('combobox', { name: 'Ingredient for item 2 in step 1' })).toHaveValue('Green Pepper');
  await page.getByRole('button', { name: 'Save and continue editing' }).click();
  await expect.poll(() => saved).toBeDefined();
  expect(saved?.steps[0].items).toMatchObject([
    { ingredientId: active.id, text: 'red onion' },
    { ingredientId: archived.id, text: 'green pepper' },
  ]);
});

async function expectMobileMetadataRows(page: Page) {
  const box = async (label: string) => {
    const bounds = await page.getByLabel(label, { exact: true }).boundingBox();
    expect(bounds).not.toBeNull();
    return bounds!;
  };
  await expect.poll(async () => (await box('Servings')).y === (await box('Recipe tag')).y).toBe(true);

  const rows = await Promise.all([
    ['Recipe name'], ['Servings', 'Recipe tag'], ['Prep time', 'Cook time'], ['Source'], ['Source URL'],
  ].map((labels) => Promise.all(labels.map(box))));
  for (let index = 1; index < rows.length; index++) {
    expect(rows[index][0].y).toBeGreaterThan(rows[index - 1][0].y);
  }
  for (const row of [rows[1], rows[2]]) {
    expect(row[0].y).toBeCloseTo(row[1].y, 1);
    expect(row[0].x).toBeCloseTo(rows[0][0].x, 1);
    expect(row[0].x + row[0].width).toBeLessThan(row[1].x);
    expect(row[1].x + row[1].width).toBeCloseTo(rows[0][0].x + rows[0][0].width, 1);
  }
  for (const row of [rows[3], rows[4]]) {
    expect(row[0].x).toBeCloseTo(rows[0][0].x, 1);
    expect(row[0].width).toBeCloseTo(rows[0][0].width, 1);
  }
}

test('Steps container fills the form width on desktop and mobile', async ({ page }) => {
  await setupEditor(page);
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const form = await page.locator('.recipe-authoring form').boundingBox();
    const steps = await page.getByRole('group', { name: 'Steps', exact: true }).boundingBox();
    const step = await page.locator('.recipe-authoring-step').first().boundingBox();
    const fields = await page.locator('.recipe-authoring-overview').boundingBox();
    expect(form).not.toBeNull();
    expect(steps).not.toBeNull();
    expect(step).not.toBeNull();
    expect(fields).not.toBeNull();
    expect(steps!.x).toBeCloseTo(form!.x, 1);
    expect(steps!.width).toBeCloseTo(form!.width, 1);
    expect(steps!.x + steps!.width).toBeCloseTo(fields!.x + fields!.width, 1);
    expect(step!.x - steps!.x).toBeLessThanOrEqual(1);
    expect((steps!.x + steps!.width) - (step!.x + step!.width)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('Unit dropdown uses the shared dropdown styling on desktop and mobile', async ({ page }) => {
  await setupEditor(page);
  const unit = page.getByRole('combobox', { name: 'Unit', exact: true });
  const ingredient = page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' });
  const style = (element: Element) => {
    const css = getComputedStyle(element);
    return {
      minHeight: css.minHeight,
      border: css.border,
      borderRadius: css.borderRadius,
      backgroundColor: css.backgroundColor,
      backgroundImage: css.backgroundImage,
      paddingRight: css.paddingRight,
      font: css.font,
      color: css.color,
    };
  };
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await unit.evaluate(style)).toEqual(await ingredient.evaluate(style));
    await unit.selectOption('g');
    await expect(unit).toHaveValue('g');
  }
});

test('lays out step ingredients and instructions for desktop and mobile', async ({ page }) => {
  await setupEditor(page);
  const step = page.locator('.recipe-authoring-step').first();
  const stepContainer = step.locator('..');
  const ingredients = step.locator('.recipe-authoring-items');
  const instructions = step.getByLabel('Instructions');
  const ingredient = step.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' });
  const quantity = step.getByLabel('Quantity');
  const unit = step.getByRole('combobox', { name: 'Unit', exact: true });
  const notes = step.getByLabel('Notes');
  const bounds = async (locator: typeof instructions) => {
    const box = await locator.boundingBox();
    expect(box).not.toBeNull();
    return box!;
  };

  for (const width of [701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const left = await bounds(ingredients);
    const right = await bounds(instructions);
    const header = await bounds(step.locator('summary'));
    expect(left.x).toBeLessThan(right.x);
    expect(left.width).toBeCloseTo(right.width, 0);
    expect(left.x - header.x).toBeCloseTo(12, 1);
    expect(header.x + header.width - right.x - right.width).toBeCloseTo(12, 1);
    expect(Math.abs(left.y - right.y)).toBeLessThan(50);
    const [ingredientBox, quantityBox, unitBox, notesBox] = await Promise.all(
      [ingredient, quantity, unit, notes].map(bounds),
    );
    const handle = step.getByRole('button', { name: 'Drag item 1 in Step 1' });
    const handleBox = await bounds(handle);
    expect(Math.abs(handleBox.y - ingredientBox.y)).toBeLessThan(5);
    expect(handleBox.x - header.x).toBeGreaterThanOrEqual(8);
    expect(ingredientBox.x).toBeCloseTo(handleBox.x + handleBox.width + 8, 1);
    expect(ingredientBox.y).toBeCloseTo(quantityBox.y, 1);
    expect(quantityBox.y).toBeCloseTo(unitBox.y, 1);
    expect(right.y).toBeCloseTo(ingredientBox.y, 1);
    await expect(instructions).toHaveCSS('border-top-color', await ingredient.evaluate(
      (element) => getComputedStyle(element).borderTopColor,
    ));
    expect(ingredientBox.x).toBeLessThan(quantityBox.x);
    expect(quantityBox.x).toBeLessThan(unitBox.x);
    expect(notesBox.y).toBeGreaterThan(ingredientBox.y);
    expect(notesBox.x).toBeCloseTo(ingredientBox.x, 1);
    const addIngredientBox = await bounds(step.getByRole('button', { name: 'Add ingredient' }));
    const addHeadingBox = await bounds(step.getByRole('button', { name: 'Add heading' }));
    const deleteItemBox = await bounds(step.getByRole('button', { name: 'Delete item' }));
    const itemBox = await bounds(ingredients.locator('.recipe-authoring-item').first());
    expect(addIngredientBox.x).toBeGreaterThanOrEqual(notesBox.x + notesBox.width);
    expect(addHeadingBox.x).toBeGreaterThanOrEqual(addIngredientBox.x + addIngredientBox.width);
    expect(deleteItemBox.x).toBeGreaterThanOrEqual(addHeadingBox.x + addHeadingBox.width);
    expect(Math.abs(addIngredientBox.y + addIngredientBox.height - notesBox.y - notesBox.height)).toBeLessThan(1);
    expect(addIngredientBox.width).toBe(44);
    expect(addHeadingBox.width).toBe(44);
    expect(deleteItemBox.width).toBe(44);
    expect(deleteItemBox.x + deleteItemBox.width).toBeCloseTo(unitBox.x + unitBox.width, 1);
    expect(itemBox.x + itemBox.width - (unitBox.x + unitBox.width)).toBeGreaterThanOrEqual(8);
    for (const name of ['Add ingredient', 'Add heading', 'Delete item']) {
      const button = step.getByRole('button', { name });
      await expect(button.locator('svg').first()).toBeVisible();
      await expect(button.locator('.recipe-authoring-item-action-label')).toBeHidden();
    }
    expect((await bounds(stepContainer.getByRole('button', { name: 'Add step', exact: true }))).y)
      .toBeLessThan((await bounds(step.getByRole('button', { name: 'Add ingredient' }))).y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  await ingredient.focus();
  for (const control of [
    quantity, unit, notes, step.getByRole('button', { name: 'Add ingredient' }),
    step.getByRole('button', { name: 'Add heading' }),
    instructions, stepContainer.getByRole('button', { name: 'Add step', exact: true }),
    stepContainer.getByRole('button', { name: 'Delete step' }),
  ]) {
    await page.keyboard.press('Tab');
    await expect(control).toBeFocused();
  }

  for (const width of [320, 375, 700]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(async () => {
      const itemBounds = await bounds(ingredients);
      return (await bounds(instructions.locator('..'))).y >= itemBounds.y + itemBounds.height;
    }).toBe(true);
    const [ingredientBox, quantityBox, unitBox, notesBox] = await Promise.all(
      [ingredient, quantity, unit, notes].map(bounds),
    );
    const handleBox = await bounds(step.getByRole('button', { name: 'Drag item 1 in Step 1' }));
    const itemBox = await bounds(ingredients.locator('.recipe-authoring-item').first());
    expect(Math.abs(handleBox.y - ingredientBox.y)).toBeLessThan(5);
    expect(ingredientBox.x - itemBox.x).toBeGreaterThanOrEqual(8);
    expect(handleBox.x).toBeCloseTo(ingredientBox.x + ingredientBox.width + 4, 1);
    expect(ingredientBox.y).toBeLessThan(quantityBox.y);
    expect(quantityBox.y).toBeCloseTo(unitBox.y, 1);
    expect(quantityBox.x + quantityBox.width).toBeLessThan(unitBox.x);
    expect(unitBox.y).toBeLessThan(notesBox.y);
    expect(notesBox.x).toBeCloseTo(ingredientBox.x, 1);
    expect(notesBox.x + notesBox.width).toBeCloseTo(handleBox.x + handleBox.width, 1);
    expect((await bounds(step.getByRole('button', { name: 'Add ingredient' }))).x)
      .toBeCloseTo(notesBox.x, 1);
    expect(unitBox.x + unitBox.width).toBeCloseTo(handleBox.x + handleBox.width, 1);
    expect(itemBox.x + itemBox.width - (unitBox.x + unitBox.width)).toBeGreaterThanOrEqual(8);
    expect((await bounds(step.getByRole('button', { name: 'Add ingredient' }))).y)
      .toBeGreaterThanOrEqual(notesBox.y + notesBox.height);
    for (const name of ['Add ingredient', 'Add heading', 'Delete item']) {
      await expect(step.getByRole('button', { name }).locator('.recipe-authoring-item-action-label')).toBeVisible();
    }
    await expect(instructions).toHaveCSS('border-top-color', await ingredient.evaluate(
      (element) => getComputedStyle(element).borderTopColor,
    ));
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await ingredient.focus();
  for (const control of [
    quantity, unit, notes, step.getByRole('button', { name: 'Add ingredient' }),
    step.getByRole('button', { name: 'Add heading' }), instructions,
  ]) {
    await page.keyboard.press('Tab');
    await expect(control).toBeFocused();
  }
});

test('desktop Item icons identify their actions and show tooltips', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setupEditor(page);
  const addIngredient = page.getByRole('button', { name: 'Add ingredient' });
  const addHeading = page.getByRole('button', { name: 'Add heading' });
  const deleteItem = page.getByRole('button', { name: 'Delete item' });
  await expect(addIngredient.locator('.lucide-carrot')).toBeVisible();
  await expect(addIngredient.locator('.lucide-plus')).toBeVisible();
  await expect(addHeading.locator('.lucide-heading')).toBeVisible();
  await expect(addHeading.locator('.lucide-plus')).toBeVisible();
  await expect(deleteItem.locator('.lucide-trash-2')).toBeVisible();
  await expect(deleteItem).toBeDisabled();
  await addIngredient.hover();
  await expect(addIngredient.locator('.icon-button-tooltip')).toBeVisible();
  await addHeading.focus();
  await expect(addHeading.locator('.icon-button-tooltip')).toBeVisible();
});

test('mobile steps show all ingredient and heading items before instructions', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await setupEditor(page);
  const steps = page.locator('.recipe-authoring-step-container');
  await steps.first().getByRole('button', { name: 'Add heading' }).click();
  await steps.first().getByRole('button', { name: 'Add step', exact: true }).click();
  await steps.nth(1).getByRole('button', { name: 'Add heading' }).click();
  for (const width of [320, 375, 700]) {
    await page.setViewportSize({ width, height: 900 });
    for (const step of await steps.all()) {
      const items = step.locator('.recipe-authoring-item');
      await expect(items).toHaveCount(2);
      const itemBounds = await items.last().boundingBox();
      const instructionsBounds = await step.getByLabel('Instructions').locator('..').boundingBox();
      expect(itemBounds).not.toBeNull();
      expect(instructionsBounds).not.toBeNull();
      expect(instructionsBounds!.y).toBeGreaterThanOrEqual(itemBounds!.y + itemBounds!.height);
      await items.last().getByRole('button', { name: 'Delete item' }).focus();
      await page.keyboard.press('Tab');
      await expect(step.getByLabel('Instructions')).toBeFocused();
    }
  }
});

test('instructions use ingredient field border colors in both themes', async ({ page }) => {
  await setupEditor(page);
  const instructions = page.getByLabel('Instructions');
  const ingredient = page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' });
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      await expect(instructions).toHaveCSS('border-top-color', await ingredient.evaluate(
        (element) => getComputedStyle(element).borderTopColor,
      ));
    }
  }
});

test('mobile fields and item containers align with the accordion header', async ({ page }) => {
  await setupEditor(page);
  const step = page.locator('.recipe-authoring-step').first();
  const items = step.locator('.recipe-authoring-item');
  await items.first().getByRole('button', { name: 'Add heading' }).click();
  const instructions = step.getByLabel('Instructions');
  const instructionsPanel = instructions.locator('..');
  for (const width of [320, 375, 700]) {
    await page.setViewportSize({ width, height: 900 });
    const headerBox = await step.locator('summary').boundingBox();
    const panelBox = await instructionsPanel.boundingBox();
    const textBox = await instructions.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(panelBox).not.toBeNull();
    expect(textBox).not.toBeNull();
    expect(textBox!.x - headerBox!.x).toBeCloseTo(12, 1);
    expect(headerBox!.width - textBox!.width).toBeCloseTo(24, 1);
    for (const [index, item] of (await items.all()).entries()) {
      const itemBox = await item.boundingBox();
      const field = index === 0
        ? item.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' })
        : item.getByLabel('Heading text');
      const fieldBox = await field.boundingBox();
      expect(itemBox).not.toBeNull();
      expect(fieldBox).not.toBeNull();
      expect(itemBox!.x).toBeCloseTo(panelBox!.x, 1);
      expect(itemBox!.width).toBeCloseTo(panelBox!.width, 1);
      if (index === 0) {
        const handleBox = await item.getByRole('button', { name: 'Drag item 1 in Step 1' }).boundingBox();
        expect(handleBox).not.toBeNull();
        expect(fieldBox!.x - textBox!.x).toBeGreaterThanOrEqual(8);
        expect(handleBox!.x).toBeCloseTo(fieldBox!.x + fieldBox!.width + 4, 1);
        expect(textBox!.x + textBox!.width - (handleBox!.x + handleBox!.width)).toBeGreaterThanOrEqual(8);
        expect(fieldBox!.width).toBeLessThan(textBox!.width);
      } else {
        expect(fieldBox!.x).toBeCloseTo(textBox!.x, 1);
        expect(fieldBox!.width).toBeCloseTo(textBox!.width, 1);
      }
    }
  }
  const instructionsHeading = instructions.locator('..').getByText('Instructions', { exact: true });
  const ingredientHeading = step.locator('.recipe-authoring-step-ingredients > strong');
  for (const property of ['font-weight', 'font-size', 'font-family', 'color']) {
    await expect(instructionsHeading).toHaveCSS(property, await ingredientHeading.evaluate(
      (element, name) => getComputedStyle(element).getPropertyValue(name), property,
    ));
  }
});

test('aligns desktop instructions with the first heading field', async ({ page }) => {
  await setupEditor(page);
  await page.evaluate(() => document.fonts.ready);
  const step = page.locator('.recipe-authoring-step').first();
  const items = step.locator('.recipe-authoring-item');
  await items.first().getByRole('button', { name: 'Add heading' }).click();
  await items.first().getByRole('button', { name: 'Delete item' }).click();
  await expect(items.first().getByText('Heading text', { exact: true })).toHaveCount(0);
  await items.first().getByLabel('Heading text').fill('Toppings');
  await items.first().getByRole('button', { name: 'Add ingredient' }).click();
  for (const width of [701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const heading = await items.first().getByLabel('Heading text').boundingBox();
    const instructions = await step.getByLabel('Instructions').boundingBox();
    const header = await step.locator('summary').boundingBox();
    const ingredientColumn = await step.locator('.recipe-authoring-items').boundingBox();
    expect(heading).not.toBeNull();
    expect(instructions).not.toBeNull();
    expect(header).not.toBeNull();
    expect(ingredientColumn).not.toBeNull();
    expect(heading!.x - header!.x).toBeCloseTo(12, 1);
    expect(heading!.width).toBeCloseTo(ingredientColumn!.width, 1);
    expect(header!.x + header!.width - instructions!.x - instructions!.width).toBeCloseTo(12, 1);
    expect(instructions!.y).toBeCloseTo(heading!.y, 1);
  }
});

test('shows one Ingredients heading per step on desktop and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setupEditor(page);
  const step = page.locator('.recipe-authoring-step').first();
  const ingredientHeading = step.locator('.recipe-authoring-step-ingredients > strong');
  const instructionsHeading = step.getByLabel('Instructions').locator('..').locator('strong');
  const items = step.locator('.recipe-authoring-item');
  await expect(ingredientHeading).toHaveText('Ingredients');
  await expect(instructionsHeading).toHaveText('Instructions');
  await expect(items.first().locator('.recipe-authoring-item-header strong')).toHaveCount(0);

  for (const width of [701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const [ingredientBox, instructionsBox] = await Promise.all([
      ingredientHeading.boundingBox(), instructionsHeading.boundingBox(),
    ]);
    expect(ingredientBox!.y).toBeCloseTo(instructionsBox!.y, 1);
    expect(ingredientBox!.x).toBeLessThan(instructionsBox!.x);
    for (const property of ['font-weight', 'font-size', 'font-family', 'color']) {
      await expect(instructionsHeading).toHaveCSS(property, await ingredientHeading.evaluate(
        (element, name) => getComputedStyle(element).getPropertyValue(name), property,
      ));
    }
  }
  await step.getByRole('button', { name: 'Add ingredient' }).click();
  await items.nth(1).getByRole('button', { name: 'Add heading' }).click();
  await expect(items.nth(1).locator('.recipe-authoring-item-header strong')).toHaveCount(0);
  await expect(items.nth(2).locator('.recipe-authoring-item-header strong')).toHaveText('Heading');
  await step.locator('..').getByRole('button', { name: 'Add step', exact: true }).click();
  const secondStep = page.locator('.recipe-authoring-step').nth(1);
  await expect(secondStep.locator('.recipe-authoring-step-ingredients > strong')).toHaveText('Ingredients');
  await expect(secondStep.getByLabel('Instructions').locator('..').locator('strong')).toHaveText('Instructions');

  for (const width of [320, 700]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(ingredientHeading).toHaveText('Ingredients');
    await expect(items.first().locator('.recipe-authoring-item-header strong')).toHaveCount(0);
    await expect(items.nth(1).locator('.recipe-authoring-item-header strong')).toHaveCount(0);
    await expect(items.nth(2).locator('.recipe-authoring-item-header strong')).toHaveText('Heading');
    await expect(secondStep.locator('.recipe-authoring-step-ingredients > strong')).toHaveText('Ingredients');
    const headingBox = await ingredientHeading.boundingBox();
    const itemBox = await items.first().boundingBox();
    expect(headingBox!.y + headingBox!.height).toBeLessThanOrEqual(itemBox!.y);
    await expect(step.getByLabel('Instructions').locator('..').locator('strong')).toHaveText('Instructions');
  }
});

test('Step drag handles scroll behind the app header on desktop and mobile', async ({ page }) => {
  for (const width of [375, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await setupEditor(page);
    await page.getByRole('button', { name: 'Add step', exact: true }).click();
    const handle = page.getByRole('button', { name: 'Drag Step 1' });
    await expect(handle).toBeVisible();
    const header = page.locator('.app-header');
    const headerBox = await header.boundingBox();
    const handleBox = await handle.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(handleBox).not.toBeNull();
    await page.evaluate(({ top, headerHeight }) => {
      window.scrollBy(0, top - headerHeight / 2);
    }, { top: handleBox!.y + handleBox!.height / 2, headerHeight: headerBox!.height });
    await expect.poll(() => handle.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return Boolean(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        ?.closest('.app-header'));
    })).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await handle.click();
    await handle.focus();
    await expect(handle).toBeFocused();
  }
});

test('shares button border widths without enlarging buttons or drag handles', async ({ page }) => {
  await setupEditor(page);
  await page.evaluate(() => document.fonts.ready);
  const save = page.getByRole('button', { name: 'Save', exact: true });
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true });
  const add = page.getByRole('button', { name: 'Add step', exact: true });
  const handles = [
    page.getByRole('button', { name: 'Drag Step 1' }),
    page.getByRole('button', { name: 'Drag item 1 in Step 1' }),
  ];
  const buttons = [save, cancel, add, ...handles];
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const button of buttons) {
      for (const side of ['top', 'right', 'bottom', 'left']) {
        await expect(button).toHaveCSS(`border-${side}-width`, '1px');
      }
    }
    expect((await save.boundingBox())!.height).toBe(width === 320 ? 40 : 42);
    expect((await cancel.boundingBox())!.height).toBe(42);
    for (const button of [add, ...handles]) {
      const box = (await button.boundingBox())!;
      expect(box.width).toBe(44);
      expect(box.height).toBe(44);
    }
  }
  await expect(save).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
  await cancel.hover();
  await expect(cancel).toHaveCSS('border-top-width', '1px');
  await page.evaluate(() => document.documentElement.style.setProperty('--button-border-width', '2px'));
  for (const button of buttons) {
    await expect(button).toHaveCSS('border-top-width', '2px');
  }
});

test('drag handles show an outline for keyboard focus but not mouse hover', async ({ page }) => {
  await setupEditor(page);
  const handles = [
    page.getByRole('button', { name: 'Drag Step 1' }),
    page.getByRole('button', { name: 'Drag item 1 in Step 1' }),
  ];
  for (const handle of handles) {
    expect(await handle.evaluate((element) => getComputedStyle(element, '::before').content)).toBe('"⋮⋮"');
    await expect(handle.locator('svg')).toHaveCount(0);
  }
  const headerBackground = await handles[0].evaluate((element) => getComputedStyle(element).backgroundColor);
  const headerColor = await handles[0].evaluate((element) => getComputedStyle(element).color);
  await expect(handles[1]).toHaveCSS('background-color', headerColor);
  await expect(handles[1]).toHaveCSS('color', headerBackground);
  await expect(handles[1]).toHaveCSS('border-top-color', headerBackground);
  await handles[0].hover();
  const hoverBackground = await handles[0].evaluate((element) => getComputedStyle(element).backgroundColor);

  for (const handle of handles) {
    await handle.hover();
    await expect(handle).toHaveCSS('outline-style', 'none');
  }
  await expect(handles[1]).toHaveCSS('background-color', headerColor);
  await expect(handles[1]).toHaveCSS('color', hoverBackground);
  await expect(handles[1]).toHaveCSS('border-top-color', hoverBackground);

  await page.keyboard.press('Tab');
  for (const handle of handles) {
    await handle.focus();
    await expect(handle).toHaveCSS('outline-style', 'solid');
  }
  await expect(handles[1]).toHaveCSS('background-color', headerColor);
});

for (const width of [320, 375, 700, 1280]) {
  test(`places step actions at the top and keeps them usable when collapsed at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupEditor(page);
    const steps = page.locator('.recipe-authoring-step-container');
    const first = steps.first();
    const details = first.locator('.recipe-authoring-step');
    const toggle = details.locator('summary');
    const add = first.getByRole('button', { name: 'Add step', exact: true });
    const remove = first.getByRole('button', { name: 'Delete step', exact: true });
    await expect(details).toHaveAttribute('open', '');
    await expect(first.getByRole('button', { name: /move (up|down)|move step/i })).toHaveCount(0);
    for (const button of [add, remove]) {
      await expect(button.locator('svg')).toHaveCount(1);
      await expect(button.locator('svg')).toHaveAttribute('aria-hidden', 'true');
      await expect(button.locator('.icon-button-tooltip')).toBeHidden();
    }
    if (width <= 700) {
      await expect(first.locator('.recipe-authoring-step-ingredients > strong')).toHaveText('Ingredients');
    }
    const [stepBox, toggleBox, addBox, removeBox] = await Promise.all([
      first.boundingBox(), toggle.locator('span').boundingBox(), add.boundingBox(), remove.boundingBox(),
    ]);
    expect(toggleBox!.x + toggleBox!.width).toBeLessThanOrEqual(addBox!.x);
    expect(addBox!.x + addBox!.width).toBeLessThanOrEqual(removeBox!.x);
    expect(removeBox!.x + removeBox!.width).toBeLessThanOrEqual(stepBox!.x + stepBox!.width);
    expect(Math.abs((toggleBox!.y + toggleBox!.height / 2) - (addBox!.y + addBox!.height / 2))).toBeLessThan(4);
    expect(Math.abs(addBox!.y - removeBox!.y)).toBeLessThan(2);
    expect(addBox!.height).toBeGreaterThanOrEqual(44);
    expect(removeBox!.height).toBeGreaterThanOrEqual(44);
    expect(addBox!.width).toBeGreaterThanOrEqual(44);
    expect(removeBox!.width).toBeGreaterThanOrEqual(44);

    if (width > 700) {
      await add.focus();
      await expect(add.locator('.icon-button-tooltip')).toBeVisible();
    }

    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(details).not.toHaveAttribute('open');
    await expect(first.getByLabel('Instructions')).toBeHidden();
    await expect(add).toBeVisible();
    await expect(remove).toBeVisible();
    await add.click();
    await expect(steps).toHaveCount(2);
    await expect(details).not.toHaveAttribute('open');
    await expect(steps.nth(1).locator('.recipe-authoring-step')).toHaveAttribute('open', '');
    await steps.nth(1).getByLabel('Instructions').fill('Existing second step');
    await add.click();
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(1).getByLabel('Instructions')).toHaveValue('');
    await expect(steps.nth(2).getByLabel('Instructions')).toHaveValue('Existing second step');
    await steps.nth(1).getByRole('button', { name: 'Delete step', exact: true }).click();
    await expect(steps.nth(1).getByLabel('Instructions')).toHaveValue('Existing second step');
    await steps.nth(1).getByRole('button', { name: 'Delete step', exact: true }).click();
    await expect(steps).toHaveCount(1);
    await toggle.locator('span').click();
    await expect(details).toHaveAttribute('open', '');
    await expect(first.getByLabel('Instructions')).toBeVisible();
    if (width === 320) {
      for (let index = 1; index < 10; index++) {
        await steps.last().getByRole('button', { name: 'Add step', exact: true }).click();
      }
      const last = steps.last();
      const titleBox = await last.locator('summary span').boundingBox();
      const addStepBox = await last.getByRole('button', { name: 'Add step', exact: true }).boundingBox();
      await expect(last.locator('summary span')).toHaveText('Step 10');
      expect(titleBox!.height).toBeLessThan(30);
      expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(addStepBox!.x);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

for (const width of [320, 375, 701, 1280]) {
  test(`inserts and deletes items at their container at ${width}px`, async ({ page }) => {
    let posted: { steps: { items: { kind: string; position: number; text: string }[] }[] } | undefined;
    await page.route('**/api/recipes', async (route) => {
      posted = route.request().postDataJSON();
      await route.fulfill({ status: 400, json: { title: 'Test validation error' } });
    });
    await page.setViewportSize({ width, height: 900 });
    await setupEditor(page);
    await page.getByLabel('Recipe name').fill('Soup');
    const step = page.locator('.recipe-authoring-step').first();
    const items = step.locator('.recipe-authoring-item');
    await expect(step.getByRole('button', { name: 'Add note' })).toHaveCount(0);
    await expect(items.first().getByRole('button', { name: 'Delete item' })).toBeDisabled();
    const assertActionsOnOneRow = async (itemIndex: number) => {
      const item = items.nth(itemIndex);
      const boxes = await Promise.all(['Add ingredient', 'Add heading', 'Delete item'].map(
        (name) => item.getByRole('button', { name }).boundingBox(),
      ));
      expect(boxes.every(Boolean)).toBe(true);
      expect(boxes[0]!.y).toBeCloseTo(boxes[1]!.y, 1);
      expect(boxes[1]!.y).toBeCloseTo(boxes[2]!.y, 1);
      expect(boxes[0]!.x + boxes[0]!.width).toBeLessThanOrEqual(boxes[1]!.x);
      expect(boxes[1]!.x + boxes[1]!.width).toBeLessThanOrEqual(boxes[2]!.x);
      const field = itemIndex === 0 ? item.getByLabel('Notes') : item.getByLabel('Heading text');
      const fieldBox = await field.boundingBox();
      expect(fieldBox).not.toBeNull();
      if (width > 700 && itemIndex === 0) {
        expect(boxes[0]!.y + boxes[0]!.height).toBeCloseTo(fieldBox!.y + fieldBox!.height, 1);
      } else {
        expect(boxes[0]!.y).toBeGreaterThanOrEqual(fieldBox!.y + fieldBox!.height);
      }
      for (const [index, name] of ['Add ingredient', 'Add heading', 'Delete item'].entries()) {
        expect(boxes[index]!.height).toBeGreaterThanOrEqual(44);
        expect(await item.getByRole('button', { name }).evaluate(
          (button) => button.scrollWidth <= button.clientWidth,
        )).toBe(true);
      }
    };
    await assertActionsOnOneRow(0);
    await items.first().getByRole('button', { name: 'Add heading' }).click();
    await expect(items.nth(1).getByText('Heading text', { exact: true })).toHaveCount(0);
    await items.nth(1).getByLabel('Heading text').fill('First');
    await assertActionsOnOneRow(1);
    await items.nth(1).getByRole('button', { name: 'Add heading' }).click();
    await items.nth(2).getByLabel('Heading text').fill('Second');
    await items.first().getByRole('button', { name: 'Add heading' }).click();
    await items.nth(1).getByLabel('Heading text').fill('Inserted');
    await expect(items.nth(2).getByLabel('Heading text')).toHaveValue('First');
    await expect(items.nth(3).getByLabel('Heading text')).toHaveValue('Second');
    await items.nth(2).getByRole('button', { name: 'Add ingredient' }).click();
    await expect(items.nth(3).getByRole('combobox', { name: 'Ingredient for item 4 in step 1' })).toBeVisible();
    await items.nth(3).getByRole('button', { name: 'Add heading' }).click();
    await items.nth(4).getByLabel('Heading text').fill('After ingredient');
    await expect(items.nth(5).getByLabel('Heading text')).toHaveValue('Second');
    await expect(page.getByRole('button', { name: /Move (up|down)/i })).toHaveCount(0);
    await items.nth(3).getByRole('button', { name: 'Delete item' }).click();
    await items.first().getByRole('button', { name: 'Delete item' }).click();
    await page.getByRole('button', { name: 'Save and continue editing' }).click();
    await expect.poll(() => posted).toBeDefined();
    expect(posted?.steps[0].items).toMatchObject([
      { kind: 'heading', position: 0, text: 'Inserted' },
      { kind: 'heading', position: 1, text: 'First' },
      { kind: 'heading', position: 2, text: 'After ingredient' },
      { kind: 'heading', position: 3, text: 'Second' },
    ]);
    while (await items.count() > 1) {
      await items.last().getByRole('button', { name: 'Delete item' }).click();
    }
    await expect(items.first().getByRole('button', { name: 'Delete item' })).toBeDisabled();
    await items.first().getByRole('button', { name: 'Add ingredient' }).click();
    await expect(items).toHaveCount(2);
    await expect(items.first().getByRole('button', { name: 'Delete item' })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  });
}

test('preserves existing note items when editing a recipe', async ({ page }) => {
  const recipeId = '019a0000-0000-7000-8000-000000000001';
  const noteId = '019a0000-0000-7000-8000-000000000003';
  let saved: { steps: { items: { id: string; kind: string; text: string }[] }[] } | undefined;
  await page.route(`**/api/recipes/${recipeId}/edit`, (route) => route.fulfill({ json: {
    id: recipeId, name: 'Soup', sourceText: null, sourceUrl: null,
    servingsText: null, prepTimeText: null, cookTimeText: null,
    dateAddedAtUtc: '2026-10-25T00:00:00Z', version: 1, tags: [], steps: [{
      id: '019a0000-0000-7000-8000-000000000002', position: 0, instructions: '', items: [{
        id: noteId, position: 0, kind: 'note', ingredientId: null, text: 'Keep chilled',
        quantityText: null, unitText: null, notesText: null,
      }],
    }],
  } }));
  await page.route(`**/api/recipes/${recipeId}`, async (route) => {
    saved = route.request().postDataJSON();
    await route.fulfill({ status: 400, json: { title: 'Test validation error' } });
  });
  await setupEditor(page);
  await page.goto(`/recipes/${recipeId}/edit`);
  await expect(page.getByLabel('Note text')).toHaveValue('Keep chilled');
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('button', { name: 'Add note' })).toHaveCount(0);
  }
  await page.getByLabel('Note text').fill('Keep refrigerated');
  await page.getByRole('button', { name: 'Save and continue editing' }).click();
  await expect.poll(() => saved).toBeDefined();
  expect(saved?.steps[0].items).toMatchObject([{ id: noteId, kind: 'note', text: 'Keep refrigerated' }]);
});

test('restoring an older draft with an empty step provides item controls', async ({ page }) => {
  await setupEditor(page);
  await page.getByLabel('Recipe name').fill('Soup');
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('recipe-authoring:new'))).not.toBeNull();
  await page.evaluate(() => {
    const stored = sessionStorage.getItem('recipe-authoring:new');
    if (!stored) throw new Error('Expected a saved draft');
    const draft = JSON.parse(stored);
    draft.form.steps[0].items = [];
    sessionStorage.setItem('recipe-authoring:new', JSON.stringify(draft));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Restore draft' }).click();
  const item = page.locator('.recipe-authoring-item');
  await expect(item).toHaveCount(1);
  await expect(item.getByRole('button', { name: 'Delete item' })).toBeDisabled();
  await item.getByRole('button', { name: 'Add heading' }).click();
  await expect(page.getByLabel('Heading text')).toBeVisible();
});

test('instructions expand in two-line increments and adapt to text and width', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await setupEditor(page);
  const instructions = page.getByLabel('Instructions').first();
  await expect(instructions).toHaveCSS('transition-duration', '0s');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(instructions).toHaveCSS('transition-duration', '0.18s');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const metrics = () => instructions.evaluate((element: HTMLTextAreaElement) => ({
    height: element.getBoundingClientRect().height,
    lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
    clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight,
  }));
  const initial = await metrics();
  await instructions.fill('One\nTwo\nThree\nFour\nFive\nSix');
  await expect.poll(async () => (await metrics()).height).toBeCloseTo(initial.height + 2 * initial.lineHeight, 0);
  const expanded = await metrics();
  expect(expanded.height - initial.height).toBeCloseTo(2 * expanded.lineHeight, 0);
  expect(expanded.scrollHeight).toBeLessThanOrEqual(expanded.clientHeight);

  await instructions.fill('A longer line of instructions that will wrap when the viewport becomes narrower. '.repeat(5));
  await expect.poll(async () => {
    const current = await metrics();
    return current.scrollHeight <= current.clientHeight;
  }).toBe(true);
  const desktop = await metrics();
  expect(desktop.scrollHeight).toBeLessThanOrEqual(desktop.clientHeight);
  await page.setViewportSize({ width: 320, height: 900 });
  await expect.poll(async () => {
    const current = await metrics();
    return current.scrollHeight - current.clientHeight;
  }).toBeLessThanOrEqual(0);
  const mobile = await metrics();
  const mobileMinimum = await instructions.evaluate((element) => Number.parseFloat(getComputedStyle(element).minHeight));
  expect(mobile.height).toBeGreaterThan(desktop.height);
  expect((mobile.height - mobileMinimum) / (2 * mobile.lineHeight)).toBeCloseTo(
    Math.round((mobile.height - mobileMinimum) / (2 * mobile.lineHeight)), 1,
  );
  await instructions.fill('');
  await expect.poll(async () => (await metrics()).height).toBe(mobileMinimum);
  await page.getByRole('button', { name: 'Add step', exact: true }).click();
  const second = page.getByLabel('Instructions').nth(1);
  await second.fill('One\nTwo\nThree\nFour\nFive\nSix');
  await expect.poll(async () => (await second.boundingBox())!.height).toBeCloseTo(
    mobileMinimum + 4 * initial.lineHeight, 0,
  );
  expect((await metrics()).height).toBe(mobileMinimum);
});

test('desktop instructions align with the first Ingredient and expand beyond Notes when needed', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setupEditor(page);
  const step = page.locator('.recipe-authoring-step').first();
  const instructions = step.getByLabel('Instructions');
  const ingredient = step.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' });
  const notes = step.getByLabel('Notes');

  await page.setViewportSize({ width: 320, height: 900 });
  await expect(instructions).toHaveCSS('min-height', '96px');

  for (const width of [701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(async () => {
      const [input, note, text] = await Promise.all([
        ingredient.boundingBox(), notes.boundingBox(), instructions.boundingBox(),
      ]);
      if (!input || !note || !text) return false;
      return Math.abs(text.y - input.y) < 1
        && Math.abs(text.y + text.height - note.y - note.height) < 1;
    }).toBe(true);

    await instructions.fill('Instruction\n'.repeat(12));
    await expect.poll(() => instructions.evaluate((element) => element.scrollHeight - element.clientHeight))
      .toBeLessThanOrEqual(0);
    const [expanded, note] = await Promise.all([instructions.boundingBox(), notes.boundingBox()]);
    expect(expanded!.y + expanded!.height).toBeGreaterThan(note!.y + note!.height);
    await instructions.fill('');
  }
});

test('instructions resize when font metrics change after rendering', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 900 });
  await setupEditor(page);
  const instructions = page.getByLabel('Instructions');
  await page.evaluate(() => document.fonts.ready);
  await instructions.fill('A long instruction that wraps across multiple lines. '.repeat(5));
  const overflow = () => instructions.evaluate((element) => element.scrollHeight - element.clientHeight);
  await expect.poll(overflow).toBeLessThanOrEqual(0);
  await instructions.evaluate((element) => { element.style.letterSpacing = '3px'; });
  expect(await overflow()).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.dispatchEvent(new Event('loadingdone')));
  await expect.poll(overflow).toBeLessThanOrEqual(0);
});

test('Recipe authoring single-line fields and dropdowns have matching heights', async ({ page }) => {
  const recipeId = '019a0000-0000-7000-8000-000000000001';
  await page.route(`**/api/recipes/${recipeId}/edit`, (route) => route.fulfill({ json: {
    id: recipeId, name: 'Soup', sourceText: null, sourceUrl: null,
    servingsText: null, prepTimeText: null, cookTimeText: null,
    dateAddedAtUtc: '2026-10-25T00:00:00Z', version: 1, tags: [], steps: [{
      id: '019a0000-0000-7000-8000-000000000002', position: 0, instructions: '', items: [],
    }],
  } }));
  await setupEditor(page);

  for (const edit of [false, true]) {
    if (edit) await page.goto(`/recipes/${recipeId}/edit`);
    const controls = [
      page.getByRole('textbox', { name: 'Recipe name' }),
      page.getByRole('textbox', { name: 'Servings' }),
      page.getByRole('combobox', { name: 'Source', exact: true }),
      page.getByRole('combobox', { name: 'Recipe tag' }),
      page.getByRole('textbox', { name: 'Source URL' }),
      page.getByRole('textbox', { name: 'Prep time' }),
      page.getByRole('textbox', { name: 'Cook time' }),
      page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' }),
      page.getByRole('textbox', { name: 'Quantity' }),
      page.getByRole('combobox', { name: 'Unit', exact: true }),
      page.getByRole('textbox', { name: 'Notes' }),
    ];
    for (const width of [320, 375, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const bounds = await Promise.all(controls.map((control) => control.boundingBox()));
      expect(bounds.every(Boolean)).toBe(true);
      const expectedHeight = bounds[2]!.height;
      for (const box of bounds) expect(box!.height).toBeCloseTo(expectedHeight, 1);
      expect((await page.getByLabel('Instructions').boundingBox())!.height).toBeGreaterThan(expectedHeight);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

test('uses the shared gradient badge for editable recipe tags', async ({ page }) => {
  await setupEditor(page);
  const tagInput = page.getByRole('combobox', { name: 'Recipe tag' });
  await tagInput.fill('qui');
  await page.getByRole('option', { name: 'quick' }).click();
  const remove = page.getByRole('button', { name: 'Remove tag quick' });
  const badge = remove.locator('..');
  await expect(badge).toHaveCSS('border-top-width', '0px');
  await expect(badge).toHaveCSS('color', 'rgb(49, 91, 70)');
  await expect(badge).toHaveCSS('background-image', 'linear-gradient(135deg, rgb(238, 241, 237), rgb(255, 255, 255))');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await expect(badge).toHaveCSS('color', 'rgb(180, 225, 193)');
  await expect(remove).toHaveCSS('color', 'rgb(180, 225, 193)');
  await remove.click();
  await expect(remove).toHaveCount(0);
});

for (const width of [375, 1280]) {
  test(`step accordion headers use primary button colours at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupEditor(page);
    await page.getByRole('button', { name: 'Add step', exact: true }).click();
    await page.mouse.move(0, 0);

    const primary = page.getByRole('button', { name: 'Save', exact: true });
    const colours = await primary.evaluate((element) => {
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, text: style.color };
    });
    const headers = page.locator('.recipe-authoring-step > summary');
    await expect(headers).toHaveCount(2);
    for (const header of await headers.all()) {
      await expect(header).toHaveCSS('background-color', colours.background);
      await expect(header).toHaveCSS('color', colours.text);
    }

    const second = headers.nth(1);
    await second.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.recipe-authoring-step').nth(1)).not.toHaveAttribute('open');
    await expect(second).toHaveCSS('background-color', colours.background);
    await expect(second).toHaveCSS('color', colours.text);
    await page.keyboard.press('Enter');
    await expect(page.locator('.recipe-authoring-step').nth(1)).toHaveAttribute('open', '');
  });
}

for (const width of [375, 1280]) {
  test(`source suggestions and empty steps work at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupEditor(page);

    const source = page.getByRole('combobox', { name: 'Source', exact: true });
    await source.fill('family');
    await page.getByRole('option', { name: 'Family Cookbook' }).click();
    await expect(source).toHaveValue('Family Cookbook');
    await source.fill('My new source');
    await source.blur();
    await expect(source).toHaveValue('My new source');

    const first = page.locator('.recipe-authoring-step').first();
    await expect(first.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' })).toBeVisible();
    await first.locator('..').getByRole('button', { name: 'Add step', exact: true }).click();
    const second = page.locator('.recipe-authoring-step').nth(1);
    await expect(second.getByRole('combobox', { name: 'Ingredient for item 1 in step 2' })).toBeVisible();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Empty steps found')).toBeVisible();
  });
}

test('arranges desktop and mobile controls on the requested rows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setupEditor(page);
  const box = async (label: string) => {
    const bounds = await page.getByLabel(label, { exact: true }).boundingBox();
    expect(bounds).not.toBeNull();
    return bounds!;
  };
  const checkTabOrder = async (labels: string[]) => {
    await page.getByLabel(labels[0], { exact: true }).focus();
    for (const label of labels.slice(1)) {
      await page.keyboard.press('Tab');
      await expect(page.getByLabel(label, { exact: true })).toBeFocused();
    }
  };
  const wideDesktopRows = [
    ['Recipe name', 'Servings', 'Prep time', 'Cook time'],
    ['Recipe tag', 'Source', 'Source URL'],
  ];
  for (const width of [701, 900, 1100, 1101, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const desktopRows = width <= 1100
      ? [['Recipe name'], ['Servings', 'Prep time', 'Cook time'], ['Recipe tag', 'Source', 'Source URL']]
      : wideDesktopRows;
    for (const row of desktopRows) {
      const bounds = await Promise.all(row.map(box));
      for (let index = 1; index < bounds.length; index++) {
        expect(bounds[index].y).toBeCloseTo(bounds[0].y, 1);
        expect(bounds[index].x).toBeGreaterThan(bounds[index - 1].x);
      }
    }
    expect((await box('Recipe tag')).y).toBeGreaterThan((await box('Recipe name')).y);
    await checkTabOrder(desktopRows.flat());
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  for (const width of [320, 375, 700]) {
    await page.setViewportSize({ width, height: 900 });
    await expectMobileMetadataRows(page);
    await checkTabOrder(['Recipe name', 'Servings', 'Recipe tag', 'Prep time', 'Cook time', 'Source', 'Source URL']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 900 });
  const tag = page.getByRole('combobox', { name: 'Recipe tag' });
  await tag.fill('qui');
  await page.getByRole('option', { name: 'quick' }).click();
  const selectedTag = await page.getByRole('button', { name: 'Remove tag quick' }).boundingBox();
  expect(selectedTag).not.toBeNull();
  expect((await box('Prep time')).y).toBeGreaterThan(selectedTag!.y + selectedTag!.height);
  await expectMobileMetadataRows(page);
  await expect(page.getByRole('button', { name: 'Add tag', exact: true })).toHaveCount(0);
  const buttons = await Promise.all(['Save', 'Save and continue editing', 'Cancel'].map(async (name) =>
    page.getByRole('button', { name, exact: true }).boundingBox()));
  expect(buttons.every(Boolean)).toBe(true);
  expect(buttons[0]!.y).toBeLessThan(buttons[1]!.y);
  expect(buttons[1]!.y).toBeLessThan(buttons[2]!.y);
  expect(buttons[0]!.width).toBeCloseTo(buttons[1]!.width);
  expect(buttons[1]!.width).toBeCloseTo(buttons[2]!.width);
});

test('selected tags use the full row and wrap on mobile and desktop', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await setupEditor(page);
  const tagInput = page.getByRole('combobox', { name: 'Recipe tag' });
  await tagInput.fill('first');
  await tagInput.press('Enter');
  await page.getByRole('button', { name: 'Remove tag first' }).click();
  await expect(page.getByRole('button', { name: 'Remove tag first' })).toHaveCount(0);
  await expectMobileMetadataRows(page);

  for (let index = 0; index < 36; index++) {
    await tagInput.fill(`tag${String(index).padStart(2, '0')}`);
    await tagInput.press('Enter');
  }
  await expect(tagInput).toBeFocused();
  const list = page.locator('.recipe-authoring-tag-list');
  const tags = list.locator('.recipe-authoring-tag');
  await expect(tags).toHaveCount(36);

  for (const width of [320, 375, 700, 701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const grid = await page.locator('.recipe-authoring-grid').boundingBox();
    const listBox = await list.boundingBox();
    const inputBox = await tagInput.boundingBox();
    const nameBox = await page.getByLabel('Recipe name', { exact: true }).boundingBox();
    const sourceUrlBox = await page.getByLabel('Source URL').boundingBox();
    const servingsBox = await page.getByLabel('Servings').boundingBox();
    expect(grid && listBox && inputBox && nameBox && sourceUrlBox && servingsBox).toBeTruthy();
    expect(listBox!.x).toBeCloseTo(grid!.x, 1);
    expect(listBox!.width).toBeCloseTo(grid!.width, 1);
    if (width <= 700) {
      expect(listBox!.y).toBeGreaterThan(nameBox!.y + nameBox!.height);
      expect(servingsBox!.y).toBeGreaterThan(listBox!.y + listBox!.height);
    } else {
      expect(listBox!.y).toBeGreaterThan(sourceUrlBox!.y + sourceUrlBox!.height);
    }

    const boxes = await Promise.all((await tags.all()).map((tag) => tag.boundingBox()));
    expect(boxes.every(Boolean)).toBe(true);
    const firstRow = boxes.filter((box) => box!.y === boxes[0]!.y);
    expect(firstRow.at(-1)!.x + firstRow.at(-1)!.width - firstRow[0]!.x).toBeGreaterThan(inputBox!.width);
    expect(boxes.at(-1)!.y).toBeGreaterThan(boxes[0]!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (width === 320 || width === 1280) {
      await page.getByLabel(width === 320 ? 'Recipe name' : 'Source URL', { exact: true }).focus();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: 'Remove tag tag00' })).toBeFocused();
    }
  }
  await page.setViewportSize({ width: 320, height: 900 });
  const longTag = 'longtag'.repeat(20);
  await tagInput.fill(longTag);
  await tagInput.press('Enter');
  const longTagBox = await tags.last().boundingBox();
  const listBox = await list.boundingBox();
  expect(longTagBox!.width).toBeLessThanOrEqual(listBox!.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

for (const width of [375, 1280]) {
  test(`adds suggested and free-text tags without a button at ${width}px`, async ({ page }) => {
    let posted: { tags: { position: number; text: string }[] } | undefined;
    await page.route('**/api/recipes', async (route) => {
      posted = route.request().postDataJSON();
      await route.fulfill({ status: 400, json: { title: 'Test validation error' } });
    });
    await page.setViewportSize({ width, height: 900 });
    await setupEditor(page);
    const tag = page.getByRole('combobox', { name: 'Recipe tag' });
    await tag.fill('qui');
    await page.getByRole('option', { name: 'quick' }).click();
    await expect(page.getByRole('button', { name: 'Remove tag quick' })).toBeVisible();
    await expect(tag).toHaveValue('');
    await tag.fill('new tag');
    await tag.press('Enter');
    await expect(page.getByRole('button', { name: 'Remove tag new tag' })).toBeVisible();
    await tag.fill('another tag');
    await page.getByLabel('Recipe name').fill('Soup');
    await expect(page.getByRole('button', { name: 'Remove tag another tag' })).toBeVisible();
    await page.getByRole('button', { name: 'Save and continue editing' }).click();
    await expect.poll(() => posted).toBeDefined();
    expect(posted?.tags).toEqual([
      { position: 0, text: 'quick' },
      { position: 1, text: 'new tag' },
      { position: 2, text: 'another tag' },
    ]);
  });
}

test('saves a tag typed immediately before saving and supports keyboard selection', async ({ page }) => {
  let posted: { tags: { position: number; text: string }[] } | undefined;
  await page.route('**/api/recipes', async (route) => {
    posted = route.request().postDataJSON();
    await route.fulfill({ status: 400, json: { title: 'Test validation error' } });
  });
  await setupEditor(page);
  await page.getByLabel('Recipe name').fill('Soup');
  const tag = page.getByRole('combobox', { name: 'Recipe tag' });
  await tag.fill('qui');
  await tag.press('ArrowDown');
  await tag.press('Enter');
  await expect(page.getByRole('button', { name: 'Remove tag quick' })).toBeVisible();
  await tag.fill('fresh tag');
  await page.getByRole('button', { name: 'Save and continue editing' }).click();
  await expect.poll(() => posted).toBeDefined();
  expect(posted?.tags).toEqual([
    { position: 0, text: 'quick' },
    { position: 1, text: 'fresh tag' },
  ]);
});

test('recovers a tag still being typed after refresh', async ({ page }) => {
  let posted: { tags: { position: number; text: string }[] } | undefined;
  await page.route('**/api/recipes', async (route) => {
    posted = route.request().postDataJSON();
    await route.fulfill({ status: 400, json: { title: 'Test validation error' } });
  });
  await setupEditor(page);
  const tag = page.getByRole('combobox', { name: 'Recipe tag' });
  await tag.fill('unfinished tag');
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('recipe-authoring:new')))
    .toContain('unfinished tag');
  await page.reload();
  await page.getByRole('button', { name: 'Restore draft' }).click();
  await expect(tag).toHaveValue('unfinished tag');
  await page.getByRole('button', { name: 'Save and continue editing' }).click();
  await expect.poll(() => posted).toBeDefined();
  expect(posted?.tags).toEqual([{ position: 0, text: 'unfinished tag' }]);
  await tag.focus();
  await tag.blur();
  await expect(page.getByRole('button', { name: 'Remove tag unfinished tag' })).toBeVisible();
});

test('saving a new source omits blank ingredient placeholders and keeps selected steps', async ({ page }) => {
  const recipeId = '019a0000-0000-7000-8000-000000000001';
  let posted: { sourceText: string; steps: { position: number; items: unknown[] }[] } | undefined;
  await page.route('**/api/recipes', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    posted = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: {
      id: recipeId, name: 'Soup', sourceText: 'My new source', sourceUrl: null,
      servingsText: null, prepTimeText: null, cookTimeText: null,
      dateAddedAtUtc: '2026-10-25T00:00:00Z', version: 1, tags: [], steps: [{
        id: '019a0000-0000-7000-8000-000000000002', position: 0, instructions: '', items: [],
      }],
    } });
  });
  await setupEditor(page);
  await page.getByLabel('Recipe name').fill('Soup');
  await page.getByRole('combobox', { name: 'Source', exact: true }).fill('My new source');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Save and keep empty Steps' }).click();
  await expect.poll(() => posted).toBeDefined();
  expect(posted?.sourceText).toBe('My new source');
  expect(posted?.steps).toEqual([{ id: null, position: 0, instructions: '', items: [] }]);
  await expect(page).toHaveURL(`/recipes/${recipeId}`);
});

test('removing an empty default step renumbers the remaining step', async ({ page }) => {
  let posted: { steps: { position: number; items: unknown[] }[] } | undefined;
  await page.route('**/api/recipes', async (route) => {
    posted = route.request().postDataJSON();
    await route.fulfill({ status: 400, json: { title: 'Test validation error' } });
  });
  await setupEditor(page);
  await page.getByLabel('Recipe name').fill('Soup');
  await page.getByRole('button', { name: 'Add step', exact: true }).click();
  await page.locator('.recipe-authoring-step').nth(1).getByLabel('Instructions').fill('Cook.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Save and remove empty Steps' }).click();
  await expect.poll(() => posted).toBeDefined();
  expect(posted?.steps).toEqual([{ id: null, position: 0, instructions: 'Cook.', items: [] }]);
});

test('highlights item insertion and confirms a mouse drop', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await setupEditor(page);
  await page.evaluate(() => {
    const original = DataTransfer.prototype.setDragImage;
    DataTransfer.prototype.setDragImage = function (element, x, y) {
      document.documentElement.dataset.testDragImage = element.className;
      original.call(this, element, x, y);
    };
  });
  const items = page.locator('.recipe-authoring-item');
  await items.first().getByRole('combobox', { name: /Ingredient for item/ }).fill('Apple');
  await items.first().getByRole('button', { name: 'Add ingredient' }).click();
  await items.nth(1).getByRole('combobox', { name: /Ingredient for item/ }).fill('Banana');
  const handle = items.first().getByRole('button', { name: /Drag item/ });
  const source = await handle.boundingBox();
  const destination = await items.nth(1).boundingBox();
  expect(source).not.toBeNull();
  expect(destination).not.toBeNull();

  await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
  await page.mouse.down();
  await page.mouse.move(destination!.x + destination!.width - 4, destination!.y + destination!.height - 5, { steps: 10 });
  await page.mouse.move(destination!.x + destination!.width - 4, destination!.y + destination!.height - 5);
  await expect(page.locator('html')).toHaveAttribute('data-test-drag-image', /recipe-authoring-item/);
  await expect(items.nth(1)).toHaveAttribute('data-drop-indicator', 'after');
  await expect(items.nth(1)).not.toHaveCSS('box-shadow', 'none');
  await expect(items.nth(1)).toHaveCSS('border-radius', '6px');
  await expect(items.nth(1)).toHaveCSS('box-shadow', /0px 0px 0px 2px.*inset/);
  expect(await items.nth(1).evaluate((element) => getComputedStyle(element, '::after').content)).toBe('none');
  await page.mouse.up();

  await expect(items.first().getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Banana');
  await expect(items.nth(1).getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Apple');
  await expect(items.nth(1)).toHaveAttribute('data-drop-complete', 'true');
  await expect(items.nth(1)).toHaveCSS('animation-name', 'recipe-drop-confirm');
  await expect(page.locator('[data-drop-indicator]')).toHaveCount(0);
  await expect(items.nth(1)).not.toHaveAttribute('data-drop-complete', 'true');
});

test('does not drop an Ingredient into the gap between Items', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1500 });
  await setupEditor(page);
  const items = page.locator('.recipe-authoring-item');
  for (const [index, name] of ['Apple', 'Banana', 'Carrot'].entries()) {
    if (index > 0) await items.nth(index - 1).getByRole('button', { name: 'Add ingredient' }).click();
    await items.nth(index).getByRole('combobox', { name: /Ingredient for item/ }).fill(name);
  }
  const handle = await items.first().getByRole('button', { name: /Drag item/ }).boundingBox();
  const middle = await items.nth(1).boundingBox();
  const last = await items.nth(2).boundingBox();
  expect(handle).not.toBeNull();
  expect(middle).not.toBeNull();
  expect(last).not.toBeNull();
  const gap = { x: middle!.x + middle!.width / 2, y: (middle!.y + middle!.height + last!.y) / 2 };

  await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height / 2);
  await page.mouse.down();
  await page.mouse.move(gap.x, gap.y, { steps: 10 });
  await page.mouse.move(gap.x, gap.y);
  await expect(page.locator('[data-drop-indicator]')).toHaveCount(0);
  await page.mouse.up();
  await expect(items.nth(0).getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Apple');
  await expect(items.nth(1).getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Banana');
  await expect(items.nth(2).getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Carrot');
  await expect(page.locator('[data-drop-complete]')).toHaveCount(0);
});

test('moves an item before another and into an empty Step only through its Item drop area', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1600 });
  await setupEditor(page);
  const steps = page.locator('.recipe-authoring-step-container');
  await steps.first().getByRole('combobox', { name: /Ingredient for item/ }).fill('Apple');
  await steps.first().getByRole('button', { name: 'Add step', exact: true }).click();
  await steps.nth(1).getByRole('combobox', { name: /Ingredient for item/ }).fill('Banana');
  const handle = await steps.first().getByRole('button', { name: /Drag item/ }).boundingBox();
  const destination = await steps.nth(1).locator('.recipe-authoring-item').boundingBox();
  expect(handle).not.toBeNull();
  expect(destination).not.toBeNull();

  await page.mouse.move(handle!.x + handle!.width / 2, handle!.y + handle!.height / 2);
  await page.mouse.down();
  await page.mouse.move(destination!.x + destination!.width / 2, destination!.y + 5, { steps: 10 });
  await page.mouse.move(destination!.x + destination!.width / 2, destination!.y + 5);
  await expect(steps.nth(1).locator('.recipe-authoring-item')).toHaveAttribute('data-drop-indicator', 'before');
  await expect(steps.nth(1).locator('.recipe-authoring-item')).toHaveCSS('box-shadow', /0px 0px 0px 2px.*inset/);
  await page.mouse.up();
  const items = steps.nth(1).locator('.recipe-authoring-item');
  await expect(items.nth(0).getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Apple');
  await expect(items.nth(1).getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Banana');
  await expect(items.nth(0)).toHaveAttribute('data-drop-complete', 'true');

  const movedHandle = await items.first().getByRole('button', { name: /Drag item/ }).boundingBox();
  const nextItem = await items.nth(1).boundingBox();
  expect(movedHandle).not.toBeNull();
  expect(nextItem).not.toBeNull();
  await page.mouse.move(movedHandle!.x + movedHandle!.width / 2, movedHandle!.y + movedHandle!.height / 2);
  await page.mouse.down();
  await page.mouse.move(nextItem!.x + nextItem!.width / 2, nextItem!.y + 5, { steps: 10 });
  await page.mouse.move(nextItem!.x + nextItem!.width / 2, nextItem!.y + 5);
  await expect(page.locator('[data-drop-indicator]')).toHaveCount(0);
  await page.mouse.up();
  await expect(items.nth(0).getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Apple');
  await expect(page.locator('[data-drop-complete]')).toHaveCount(0);

  const appendHandle = await items.first().getByRole('button', { name: /Drag item/ }).boundingBox();
  const emptyStep = await steps.first().locator('summary').boundingBox();
  expect(appendHandle).not.toBeNull();
  expect(emptyStep).not.toBeNull();
  await page.mouse.move(appendHandle!.x + appendHandle!.width / 2, appendHandle!.y + appendHandle!.height / 2);
  await page.mouse.down();
  await page.mouse.move(emptyStep!.x + emptyStep!.width / 2, emptyStep!.y + emptyStep!.height / 2, { steps: 10 });
  await page.mouse.move(emptyStep!.x + emptyStep!.width / 2, emptyStep!.y + emptyStep!.height / 2);
  await expect(page.locator('[data-drop-indicator]')).toHaveCount(0);
  const emptyDropArea = steps.first().getByText('Drop an Item here', { exact: true });
  await expect(emptyDropArea).toBeVisible();
  const dropArea = await emptyDropArea.boundingBox();
  expect(dropArea).not.toBeNull();
  await page.mouse.move(dropArea!.x + dropArea!.width / 2, dropArea!.y + dropArea!.height / 2, { steps: 10 });
  await page.mouse.move(dropArea!.x + dropArea!.width / 2, dropArea!.y + dropArea!.height / 2);
  await expect(emptyDropArea).toHaveAttribute('data-drop-indicator', 'empty');
  await expect(emptyDropArea).toHaveCSS('box-shadow', /0px 0px 0px 2px.*inset/);
  await page.mouse.up();
  await expect(steps.first().getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Apple');
  await expect(steps.first().locator('.recipe-authoring-item')).toHaveAttribute('data-drop-complete', 'true');
});

test('highlights step targets and clears the highlight when dragging away', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await setupEditor(page);
  await page.evaluate(() => {
    const original = DataTransfer.prototype.setDragImage;
    DataTransfer.prototype.setDragImage = function (element, x, y) {
      document.documentElement.dataset.testDragImage = element.className;
      original.call(this, element, x, y);
    };
  });
  const steps = page.locator('.recipe-authoring-step-container');
  await steps.first().getByLabel('Instructions').fill('First');
  await steps.first().getByRole('button', { name: 'Add step', exact: true }).click();
  await steps.nth(1).getByLabel('Instructions').fill('Second');
  const source = await steps.first().getByRole('button', { name: 'Drag Step 1' }).boundingBox();
  const target = await steps.nth(1).locator('.recipe-authoring-item').boundingBox();
  expect(source).not.toBeNull();
  expect(target).not.toBeNull();

  await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
  await page.mouse.down();
  await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2, { steps: 10 });
  await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2);
  await expect(page.locator('html')).toHaveAttribute('data-test-drag-image', /recipe-authoring-step-container/);
  await expect(steps.nth(1)).toHaveAttribute('data-drop-indicator', 'step');
  await expect(steps.nth(1).locator('.recipe-authoring-step')).toHaveCSS(
    'box-shadow', /0px 0px 0px 2px.*inset/,
  );
  const stepBox = (await steps.nth(1).locator('.recipe-authoring-step').boundingBox())!;
  const headingBox = (await steps.nth(1).locator('.recipe-authoring-step-ingredients > strong').boundingBox())!;
  const instructionsBox = (await steps.nth(1).getByLabel('Instructions').boundingBox())!;
  expect(headingBox.x - stepBox.x).toBeGreaterThanOrEqual(12);
  expect(stepBox.x + stepBox.width - instructionsBox.x - instructionsBox.width).toBeGreaterThanOrEqual(12);
  await page.mouse.move(5, 5);
  await expect(page.locator('[data-drop-indicator]')).toHaveCount(0);
  await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2, { steps: 10 });
  await page.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2);
  await expect(steps.nth(1)).toHaveAttribute('data-drop-indicator', 'step');
  await page.mouse.up();
  await expect(steps.first().getByLabel('Instructions')).toHaveValue('Second');
  await expect(steps.nth(1).getByLabel('Instructions')).toHaveValue('First');
  await expect(steps.nth(1)).toHaveAttribute('data-drop-complete', 'true');
});

test('shows touch drop feedback and clears it when the gesture is cancelled', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 1000 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setupEditor(page);
  await page.evaluate(() => document.fonts.ready);
  const items = page.locator('.recipe-authoring-steps .recipe-authoring-item');
  await items.first().getByRole('combobox', { name: /Ingredient for item/ }).fill('Apple');
  await items.first().getByLabel('Quantity').fill('2');
  await items.first().getByLabel('Unit').selectOption('g');
  await items.first().getByRole('button', { name: 'Add ingredient' }).click();
  await items.nth(1).getByRole('combobox', { name: /Ingredient for item/ }).fill('Banana');
  await items.nth(1).scrollIntoViewIfNeeded();
  const handle = await items.first().getByRole('button', { name: /Drag item/ }).boundingBox();
  const target = await items.nth(1).boundingBox();
  const firstItem = await items.first().boundingBox();
  expect(handle).not.toBeNull();
  expect(target).not.toBeNull();
  expect(firstItem).not.toBeNull();
  const client = await page.context().newCDPSession(page);
  const start = { x: handle!.x + handle!.width / 2, y: handle!.y + handle!.height / 2 };
  const end = { x: target!.x + target!.width / 2, y: target!.y + target!.height - 5 };
  const gap = { x: target!.x + target!.width / 2, y: (firstItem!.y + firstItem!.height + target!.y) / 2 };
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [gap] });
  const preview = page.getByTestId('drag-container-preview');
  await expect(preview.locator('.recipe-authoring-item input').first()).toHaveValue('Apple');
  await expect(preview.locator('.recipe-authoring-item-quantity input')).toHaveValue('2');
  await expect(preview.locator('select')).toHaveValue('g');
  await expect(preview).toHaveAttribute('aria-hidden', 'true');
  await expect(preview).toHaveCSS('opacity', '0.65');
  await expect(preview).toHaveCSS('pointer-events', 'none');
  await expect(preview.locator('[id]')).toHaveCount(0);
  const before = await preview.boundingBox();
  expect(before!.width).toBeCloseTo(firstItem!.width, 0);
  expect((await preview.locator('.recipe-authoring-item').boundingBox())!.height)
    .toBeCloseTo(firstItem!.height, 0);
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove', touchPoints: [{ x: gap.x + 10, y: gap.y }],
  });
  await expect.poll(async () => (await preview.boundingBox())!.x - before!.x).toBeCloseTo(10, 0);
  await expect(page.locator('[data-drop-indicator]')).toHaveCount(0);
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(items.first().getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Apple');

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] });
  await expect(items.nth(1)).toHaveAttribute('data-drop-indicator', 'after');
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect(preview).toHaveCount(0);
  await expect(page.locator('[data-drop-indicator]')).toHaveCount(0);
  await expect(items.first().getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Apple');

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] });
  await expect(items.nth(1)).toHaveAttribute('data-drop-indicator', 'after');
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(items.nth(1).getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Apple');
  await expect(items.nth(1)).toHaveAttribute('data-drop-complete', 'true');
  await expect(items.nth(1)).toHaveCSS('animation-name', 'none');
  await expect(preview).toHaveCount(0);
});

test('mobile Step dragging follows the pointer and releases cleanly', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 1000 });
  await setupEditor(page);
  const steps = page.locator('.recipe-authoring-step-container');
  await steps.first().getByLabel('Instructions').fill('First');
  await steps.first().getByRole('button', { name: 'Add step', exact: true }).click();
  await steps.nth(1).getByLabel('Instructions').fill('Second');
  await steps.first().locator('summary').click();
  await steps.nth(1).scrollIntoViewIfNeeded();
  const source = await steps.first().getByRole('button', { name: 'Drag Step 1' }).boundingBox();
  const destination = await steps.nth(1).locator('summary').boundingBox();
  expect(source).not.toBeNull();
  expect(destination).not.toBeNull();
  await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
  await page.mouse.down();
  await expect(page.getByTestId('drag-container-preview').locator('.recipe-authoring-step-container'))
    .toContainText('Step 1');
  await expect(page.getByTestId('drag-container-preview').locator('textarea')).toHaveValue('First');
  await expect(steps.first()).toHaveAttribute('data-dragging', 'true');
  await page.mouse.move(destination!.x + destination!.width / 2, destination!.y + destination!.height / 2, { steps: 10 });
  await expect(steps.nth(1)).toHaveAttribute('data-drop-indicator', 'step');
  const stepBox = (await steps.nth(1).locator('.recipe-authoring-step').boundingBox())!;
  const headingBox = (await steps.nth(1).locator('.recipe-authoring-step-ingredients > strong').boundingBox())!;
  const instructionsBox = (await steps.nth(1).getByLabel('Instructions').boundingBox())!;
  expect(headingBox.x - stepBox.x).toBeGreaterThanOrEqual(12);
  expect(stepBox.x + stepBox.width - instructionsBox.x - instructionsBox.width).toBeGreaterThanOrEqual(12);
  await page.mouse.up();
  await expect(steps.first().getByLabel('Instructions')).toHaveValue('Second');
  await expect(steps.nth(1).getByLabel('Instructions')).toHaveValue('First');
  await expect(page.getByTestId('drag-container-preview')).toHaveCount(0);
  await expect(page.locator('[data-dragging]')).toHaveCount(0);
});

test('mobile mouse dragging shows a preview and scrolls to off-screen Items', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 850 });
  await setupEditor(page);
  const items = page.locator('.recipe-authoring-steps .recipe-authoring-item');
  for (const [index, name] of ['Apple', 'Banana', 'Carrot'].entries()) {
    if (index > 0) await items.nth(index - 1).getByRole('button', { name: 'Add ingredient' }).click();
    await items.nth(index).getByRole('combobox', { name: /Ingredient for item/ }).fill(name);
  }
  const handle = items.first().getByRole('button', { name: /Drag item/ });
  await handle.scrollIntoViewIfNeeded();
  const source = await handle.boundingBox();
  expect(source).not.toBeNull();
  await page.mouse.move(source!.x + source!.width / 2, source!.y + source!.height / 2);
  await page.mouse.down();
  await page.mouse.move(180, 810, { steps: 10 });
  await expect(page.getByTestId('drag-container-preview').locator('.recipe-authoring-item input').first())
    .toHaveValue('Apple');
  await expect.poll(async () => {
    const box = await items.last().boundingBox();
    return box !== null && box.y + box.height < 800;
  }).toBe(true);
  const destination = await items.last().boundingBox();
  expect(destination).not.toBeNull();
  await page.mouse.move(destination!.x + destination!.width / 2, destination!.y + destination!.height - 5);
  await expect(items.last()).toHaveAttribute('data-drop-indicator', 'after');
  await page.mouse.up();
  await expect(items.last().getByRole('combobox', { name: /Ingredient for item/ })).toHaveValue('Apple');
  await expect(page.getByTestId('drag-container-preview')).toHaveCount(0);
});

test('reorders steps and moves items with accessible controls', async ({ page }) => {
  await setupEditor(page);
  const containers = page.locator('.recipe-authoring-step-container');

  await containers.first().getByRole('button', { name: 'Add heading' }).click();
  await containers.first().getByLabel('Heading text').fill('First item');
  await containers.first().getByRole('button', { name: 'Add step', exact: true }).click();
  await expect(containers).toHaveCount(2);

  const headingItem = containers.first().locator('.recipe-authoring-item').nth(1);
  await headingItem.getByRole('button', { name: 'Drag item 2 in Step 1' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(containers.first().getByLabel('Heading text')).toHaveCount(0);
  await expect(containers.nth(1).getByLabel('Heading text')).toHaveValue('First item');

  const movedHeadingItem = containers.nth(1).locator('.recipe-authoring-item').nth(1);
  await movedHeadingItem.getByRole('button', { name: 'Drag item 2 in Step 2' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(containers.first().getByLabel('Heading text')).toHaveValue('First item');
  const restoredHeadingItem = containers.first().locator('.recipe-authoring-item').nth(1);
  await restoredHeadingItem.getByRole('button', { name: 'Drag item 2 in Step 1' }).focus();
  await page.keyboard.press('ArrowDown');
  await containers.first().getByRole('button', { name: 'Drag Step 1' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(containers.first().getByLabel('Heading text')).toHaveCount(0);
  await expect(containers.nth(1).getByLabel('Heading text')).toHaveValue('First item');
});

test('editing an existing item-free step shows an empty ingredient without altering its source', async ({ page }) => {
  const recipeId = '019a0000-0000-7000-8000-000000000001';
  const savedInstructions = 'A saved instruction that wraps and needs room. '.repeat(20);
  await page.route(`**/api/recipes/${recipeId}/edit`, (route) => route.fulfill({ json: {
    id: recipeId, name: 'Soup', sourceText: 'My new source', sourceUrl: null,
    servingsText: null, prepTimeText: null, cookTimeText: null,
    dateAddedAtUtc: '2026-10-25T00:00:00Z', version: 1, tags: [{ position: 0, text: 'quick' }], steps: [{
      id: '019a0000-0000-7000-8000-000000000002', position: 0, instructions: savedInstructions, items: [],
    }],
  } }));
  await setupEditor(page);
  await page.goto(`/recipes/${recipeId}/edit`);
  await expect(page.getByRole('combobox', { name: 'Source', exact: true })).toHaveValue('My new source');
  await expect(page.getByRole('button', { name: 'Remove tag quick' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' })).toBeVisible();
  await expect.poll(() => page.getByLabel('Instructions').evaluate((element: HTMLTextAreaElement) =>
    element.scrollHeight <= element.clientHeight)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 900 });
  const firstRow = await Promise.all(['Recipe name', 'Servings', 'Prep time', 'Cook time'].map(
    (label) => page.getByLabel(label, { exact: true }).boundingBox(),
  ));
  const secondRow = await Promise.all(['Recipe tag', 'Source', 'Source URL'].map(
    (label) => page.getByLabel(label, { exact: true }).boundingBox(),
  ));
  expect(firstRow.every((bounds) => bounds?.y === firstRow[0]?.y)).toBe(true);
  expect(secondRow.every((bounds) => bounds?.y === secondRow[0]?.y)).toBe(true);
  const tagsOnDesktop = await page.locator('.recipe-authoring-tag-list').boundingBox();
  expect(tagsOnDesktop!.y).toBeGreaterThan(secondRow[0]!.y);
  await expect(page.getByLabel('Date added')).toHaveCount(0);
  await page.getByLabel('Recipe name').fill('Edited soup');
  await page.setViewportSize({ width: 375, height: 900 });
  await expect(page.getByLabel('Date added')).toHaveCount(0);
  await expectMobileMetadataRows(page);
  const tagsOnMobile = await page.locator('.recipe-authoring-tag-list').boundingBox();
  expect(tagsOnMobile!.y).toBeGreaterThan((await page.getByLabel('Recipe name').boundingBox())!.y);
  expect(tagsOnMobile!.y).toBeLessThan((await page.getByLabel('Servings').boundingBox())!.y);
  await expect(page.getByLabel('Recipe name')).toHaveValue('Edited soup');
  await expect(page.getByRole('combobox', { name: 'Source', exact: true })).toHaveValue('My new source');
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByLabel('Recipe name')).toHaveValue('Edited soup');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Save changes before leaving?' })).toBeVisible();
});
