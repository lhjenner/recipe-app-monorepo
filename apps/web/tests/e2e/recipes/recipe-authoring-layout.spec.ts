import { expect, test, type Page } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

async function setupEditor(page: Page) {
  await mockAuthApi(page, { hasSession: true });
  await page.route('**/api/ingredients?**', (route) => route.fulfill({
    json: { items: [], totalCount: 0, page: 1, pageSize: 100 },
  }));
  await page.route('**/api/recipes/authoring-options', (route) => route.fulfill({
    json: { tags: ['quick'], units: ['g'], sources: ['Family Cookbook', 'Online recipes'] },
  }));
  await page.goto('/recipes/new');
  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
}

test('Steps container fills the form width on desktop and mobile', async ({ page }) => {
  await setupEditor(page);
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const form = await page.locator('.recipe-authoring form').boundingBox();
    const steps = await page.getByRole('group', { name: 'Steps', exact: true }).boundingBox();
    const step = await page.locator('.recipe-authoring-step').first().boundingBox();
    const fields = await page.locator('.recipe-authoring-grid').boundingBox();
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
      ...(edit ? [page.getByRole('textbox', { name: 'Date added' })] : []),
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

for (const width of [375, 1280]) {
  test(`step accordion headers use primary button colours at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await setupEditor(page);
    await page.getByRole('button', { name: 'Add step below' }).click();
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
    await first.getByRole('button', { name: 'Add step below' }).click();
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
  const desktopRows = [
    ['Recipe name', 'Servings', 'Prep time', 'Cook time'],
    ['Recipe tag', 'Source', 'Source URL'],
  ];
  for (const width of [701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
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
    expect((await box('Prep time')).y).toBe((await box('Cook time')).y);
    expect((await box('Source')).y).toBe((await box('Recipe tag')).y);
    expect((await box('Source')).x).toBeLessThan((await box('Recipe tag')).x);
    expect((await box('Source URL')).y).toBeGreaterThan((await box('Source')).y);
    expect((await box('Prep time')).y).toBeGreaterThan((await box('Source URL')).y);
    await checkTabOrder(['Recipe name', 'Servings', 'Source', 'Recipe tag', 'Source URL', 'Prep time', 'Cook time']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await expect(page.getByRole('button', { name: 'Add tag', exact: true })).toHaveCount(0);
  const buttons = await Promise.all(['Save', 'Save and continue editing', 'Cancel'].map(async (name) =>
    page.getByRole('button', { name, exact: true }).boundingBox()));
  expect(buttons.every(Boolean)).toBe(true);
  expect(buttons[0]!.y).toBeLessThan(buttons[1]!.y);
  expect(buttons[1]!.y).toBeLessThan(buttons[2]!.y);
  expect(buttons[0]!.width).toBeCloseTo(buttons[1]!.width);
  expect(buttons[1]!.width).toBeCloseTo(buttons[2]!.width);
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
  await page.getByRole('button', { name: 'Add step below' }).click();
  await page.locator('.recipe-authoring-step').nth(1).getByLabel('Instructions').fill('Cook.');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Save and remove empty Steps' }).click();
  await expect.poll(() => posted).toBeDefined();
  expect(posted?.steps).toEqual([{ id: null, position: 0, instructions: 'Cook.', items: [] }]);
});

test('editing an existing item-free step shows an empty ingredient without altering its source', async ({ page }) => {
  const recipeId = '019a0000-0000-7000-8000-000000000001';
  await page.route(`**/api/recipes/${recipeId}/edit`, (route) => route.fulfill({ json: {
    id: recipeId, name: 'Soup', sourceText: 'My new source', sourceUrl: null,
    servingsText: null, prepTimeText: null, cookTimeText: null,
    dateAddedAtUtc: '2026-10-25T00:00:00Z', version: 1, tags: [], steps: [{
      id: '019a0000-0000-7000-8000-000000000002', position: 0, instructions: 'Cook.', items: [],
    }],
  } }));
  await setupEditor(page);
  await page.goto(`/recipes/${recipeId}/edit`);
  await expect(page.getByRole('combobox', { name: 'Source', exact: true })).toHaveValue('My new source');
  await expect(page.getByRole('combobox', { name: 'Ingredient for item 1 in step 1' })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });
  const firstRow = await Promise.all(['Recipe name', 'Servings', 'Prep time', 'Cook time'].map(
    (label) => page.getByLabel(label, { exact: true }).boundingBox(),
  ));
  const secondRow = await Promise.all(['Recipe tag', 'Source', 'Source URL'].map(
    (label) => page.getByLabel(label, { exact: true }).boundingBox(),
  ));
  expect(firstRow.every((bounds) => bounds?.y === firstRow[0]?.y)).toBe(true);
  expect(secondRow.every((bounds) => bounds?.y === secondRow[0]?.y)).toBe(true);
  expect((await page.getByLabel('Date added').boundingBox())!.y).toBeGreaterThan(secondRow[0]!.y);
  await page.getByLabel('Recipe name').fill('Edited soup');
  await page.setViewportSize({ width: 375, height: 900 });
  await expect(page.getByLabel('Recipe name')).toHaveValue('Edited soup');
  await expect(page.getByRole('combobox', { name: 'Source', exact: true })).toHaveValue('My new source');
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByLabel('Recipe name')).toHaveValue('Edited soup');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
});
