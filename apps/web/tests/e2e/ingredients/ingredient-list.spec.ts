import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import {
  ingredient,
  mockIngredientApi,
  storeDefinitions,
} from '../support/mockIngredientListApi.ts';

test.describe('Ingredient Maintenance list', () => {
  for (const width of [390, 1280]) {
    test(`floating Add ingredient follows the original and preserves the list at ${width}px`, async ({ page }) => {
      await mockAuthApi(page, { hasSession: true });
      await mockIngredientApi(page, Array.from({ length: 20 }, (_, index) =>
        ingredient(`Ingredient ${String(index + 1).padStart(2, '0')}`)));
      for (const lookup of ['categories', 'departments']) {
        await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
      }
      await page.setViewportSize({ width, height: 700 });
      await page.goto('/ingredient-maintenance?search=Ingredient');
      const original = page.getByRole('link', { name: 'Add ingredient', exact: true });
      const floating = page.getByRole('link', { name: 'Quick add ingredient' });
      await expect(original).toBeVisible();
      await expect(floating).toHaveCount(0);
      const firstIngredient = width <= 700
        ? page.getByRole('article', { name: 'Ingredient 01' })
        : page.getByRole('row', { name: /Ingredient 01/ });
      await expect(firstIngredient).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect(floating).toBeVisible();
      await expect(floating).toHaveAttribute('href', '/ingredient-maintenance/new');
      const [floatingBox, lastActionBox] = await Promise.all([
        floating.boundingBox(), page.getByRole('button', { name: 'Archive Ingredient 20' }).boundingBox(),
      ]);
      if (!floatingBox || !lastActionBox) throw new Error('Ingredient actions must be visible');
      expect(lastActionBox.y + lastActionBox.height).toBeLessThanOrEqual(floatingBox.y);
      await floating.focus();
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(floating).toHaveCount(0);
      await expect(original).toBeFocused();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await floating.click();
      await expect(page).toHaveURL('/ingredient-maintenance/new');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(page).toHaveURL('/ingredient-maintenance?search=Ingredient');
    });
  }

  for (const width of [320, 390]) {
    test(`keeps mobile card actions at the top right while ingredient names wrap at ${width}px`, async ({ page }) => {
      const names = [
        'Basil',
        'Extra Long Ingredient Name Spanning Several Lines',
        'Extraordinarilylongunbrokeningredientnameforlayouttesting',
      ];
      await mockAuthApi(page, { hasSession: true });
      await mockIngredientApi(page, names.map((name) => ingredient(name)));
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/ingredient-maintenance');
      for (const name of names) {
        const card = page.getByRole('article', { name, exact: true });
        const heading = card.getByRole('heading', { name, exact: true });
        const edit = card.getByRole('link', { name: `Edit ${name}`, exact: true });
        const archive = card.getByRole('button', { name: `Archive ${name}`, exact: true });
        await expect(card).toBeVisible();
        const [cardBox, headingBox, editBox, archiveBox] = await Promise.all([
          card.boundingBox(), heading.boundingBox(), edit.boundingBox(), archive.boundingBox(),
        ]);
        if (!cardBox || !headingBox || !editBox || !archiveBox) throw new Error('Missing ingredient card bounds.');
        expect(Math.abs(headingBox.y - editBox.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(editBox.y - archiveBox.y)).toBeLessThanOrEqual(1);
        expect(headingBox.x + headingBox.width).toBeLessThanOrEqual(editBox.x);
        expect(editBox.x + editBox.width).toBeLessThanOrEqual(archiveBox.x);
        expect(Math.abs(cardBox.x + cardBox.width - 17 - archiveBox.x - archiveBox.width)).toBeLessThanOrEqual(1);
        expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(width);
        if (name !== 'Basil') {
          const lineHeight = await heading.evaluate((element) => Number.parseFloat(getComputedStyle(element).lineHeight));
          expect(headingBox.height).toBeGreaterThan(lineHeight);
        }
      }
    });
  }

  for (const width of [320, 390, 1280]) {
    test(`shows accessible edit and archive icons at ${width}px`, async ({ page }) => {
      await mockAuthApi(page, { hasSession: true });
      await mockIngredientApi(page, [ingredient('Basil')]);
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/ingredient-maintenance');

      const container = width > 700
        ? page.getByRole('row', { name: /Basil/ })
        : page.getByRole('article', { name: 'Basil' });
      if (width <= 700) {
        await expect(container).toHaveCSS('border-color', 'rgb(74, 124, 89)');
      }
      const edit = container.getByRole('link', { name: 'Edit Basil' });
      const archive = container.getByRole('button', { name: 'Archive Basil' });
      await expect(edit).toHaveAttribute('href', /\/ingredient-maintenance\/[^/]+$/);
      for (const [action, label] of [[edit, 'Edit'], [archive, 'Archive']] as const) {
        await expect(action.locator('svg')).toHaveCount(1);
        const bounds = await action.boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds!.width).toBeGreaterThanOrEqual(40);
        expect(bounds!.height).toBeGreaterThanOrEqual(40);
        const tooltip = action.getByText(label, { exact: true });
        await expect(tooltip).toBeHidden();
        await action.hover();
        if (width > 700) {
          await expect(tooltip).toBeVisible();
          await page.mouse.move(0, 0);
          await action.focus();
          await expect(tooltip).toBeVisible();
        } else {
          await expect(tooltip).toBeHidden();
        }
        await action.blur();
      }
    });
  }

  test('AC-05, AC-08, AC-09, and AC-10 show the desktop table and mapping states', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockIngredientApi(page, [
      ingredient('Basil', {
        categoryName: null,
        stores: [
          { storeCode: storeDefinitions[0].code, state: 'mapped', departmentName: 'Produce' },
          { storeCode: storeDefinitions[1].code, state: 'notStocked', departmentName: null },
          { storeCode: storeDefinitions[2].code, state: 'unmapped', departmentName: null },
        ],
      }),
      ingredient('Water', {
        categoryName: null,
        excludeFromGroceryList: true,
        stores: [
          { storeCode: storeDefinitions[0].code, state: 'mapped', departmentName: 'Drinks' },
          { storeCode: storeDefinitions[1].code, state: 'notStocked', departmentName: null },
          { storeCode: storeDefinitions[2].code, state: 'unmapped', departmentName: null },
        ],
      }),
    ]);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/ingredient-maintenance');

    await expect(page.getByRole('heading', { name: 'Ingredient Maintenance' })).toBeVisible();
    await expect(page).toHaveTitle('Ingredient Maintenance – Recipe App');
    const table = page.getByRole('table', { name: 'Ingredients' });
    await expect(table).toBeVisible();
    const basilRow = table.getByRole('row', { name: /Basil/ });
    await expect(table.getByRole('columnheader')).toHaveText([
      'Ingredient',
      'Category',
      'New World Greenmeadows',
      "Pak'n Save Tamatea",
      'Woolworths Carlyle',
      'Actions',
    ]);
    await expect(basilRow.getByRole('cell').nth(0)).toHaveText('Missing');
    await expect(basilRow.getByRole('cell').nth(1)).toHaveText('Produce');
    await expect(basilRow.getByText('Not stocked')).toBeVisible();
    await expect(basilRow.getByText('Missing')).toHaveCount(2);
    const waterRow = table.getByRole('row', { name: /Water/ });
    await expect(waterRow.getByRole('rowheader')).toHaveText('Water');
    for (const cell of [0, 1, 2, 3]) {
      await expect(waterRow.getByRole('cell').nth(cell)).toHaveText('Excluded');
    }
    await expect(waterRow.getByText(/Missing|Not stocked|Drinks/)).toHaveCount(0);
    await expect(table.getByText('Excluded from grocery list')).toHaveCount(0);
    await expect(table.getByRole('link', { name: 'Edit Basil' })).toBeVisible();
    await expect(table.getByRole('button', { name: 'Archive Basil' })).toBeVisible();
  });

  test('shows lowercase stored names, categories, and departments in title case', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockIngredientApi(page, [
      ingredient('salt and pepper', {
        categoryName: 'baking aisle',
        stores: [
          { storeCode: storeDefinitions[0].code, state: 'mapped', departmentName: 'fruit & veg' },
          { storeCode: storeDefinitions[1].code, state: 'unmapped', departmentName: null },
          { storeCode: storeDefinitions[2].code, state: 'unmapped', departmentName: null },
        ],
      }),
    ]);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/ingredient-maintenance');

    const row = page.getByRole('table', { name: 'Ingredients' }).getByRole('row', { name: /Salt and Pepper/ });
    await expect(row.getByRole('rowheader')).toHaveText('Salt and Pepper');
    await expect(row.getByRole('cell').nth(0)).toHaveText('Baking Aisle');
    await expect(row.getByRole('cell').nth(1)).toHaveText('Fruit & Veg');
    await expect(row.getByRole('link', { name: 'Edit Salt and Pepper' })).toBeVisible();
  });

  test('AC-06 and AC-07 debounce search and show the no-match message', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    const requests = await mockIngredientApi(page, [
      ingredient('Green Apple'),
      ingredient('Banana'),
    ]);
    await page.goto('/ingredient-maintenance');

    const search = page.getByRole('searchbox', { name: 'Search ingredients' });
    await search.fill('missing');
    await expect(page.getByText("No ingredients match 'missing'")).toBeVisible();
    expect(requests.some((query) => query.includes('search=missing'))).toBe(true);
  });

  test('AC-05 resets paging after a search and provides pagination controls', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    const ingredients = Array.from({ length: 30 }, (_, index) =>
      ingredient(`Ingredient ${String(index + 1).padStart(2, '0')}`));
    const requests = await mockIngredientApi(page, ingredients);
    await page.goto('/ingredient-maintenance');

    const pagination = page.getByRole('navigation', { name: 'Ingredient pages' });
    await expect(pagination.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('Showing 1–25 of 30')).toBeVisible();
    await pagination.getByRole('button', { name: 'Next page' }).click();
    await expect(pagination.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveURL(/\?page=2$/);
    await page.getByRole('searchbox', { name: 'Search ingredients' }).fill('ingredient 01');
    await expect(page.getByText('Showing 1–1 of 1')).toBeVisible();
    await expect(pagination).toBeHidden();
    await expect(page).toHaveURL(/\?search=ingredient\+01$/);
    expect(requests.some((query) => query.includes('page=1') && query.includes('search=ingredient'))).toBe(true);
  });

  test('AC-11 renders cards rather than the table at the mobile breakpoint', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    const requests = await mockIngredientApi(page, Array.from({ length: 30 }, (_, index) =>
      ingredient(
        `Ingredient ${String(index + 1).padStart(2, '0')}`,
        {
          excludeFromGroceryList: index < 2,
          categoryName: index === 0 ? null : 'Produce',
        },
      )));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ingredient-maintenance');

    await expect(page.getByRole('table', { name: 'Ingredients' })).toBeHidden();
    const card = page.getByRole('article', { name: 'Ingredient 01' });
    await expect(card).toBeVisible();
    const heading = card.getByRole('heading', { name: 'Ingredient 01', exact: true });
    await expect(heading).toBeVisible();
    await expect(heading.getByRole('link')).toHaveCount(0);
    await expect(card.getByRole('link', { name: 'Edit Ingredient 01', exact: true }))
      .toHaveAttribute('href', /\/ingredient-maintenance\/[^/]+$/);
    await expect(card.getByText('New World Greenmeadows')).toBeVisible();
    await expect(card.getByText('Excluded', { exact: true })).toHaveCount(4);
    await expect(card.getByText('Missing')).toHaveCount(0);
    await expect(card.getByText('Excluded from grocery list')).toHaveCount(0);
    const categorisedExcludedCard = page.getByRole('article', { name: 'Ingredient 02' });
    await expect(categorisedExcludedCard.getByText('Produce')).toBeVisible();
    await expect(categorisedExcludedCard.getByText('Excluded', { exact: true })).toHaveCount(3);
    await expect(page.getByRole('article', { name: 'Ingredient 03' }).getByText('Missing')).toHaveCount(3);
    const pagination = page.getByRole('navigation', { name: 'Ingredient pages' });
    await expect(pagination.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    await pagination.getByRole('button', { name: 'Next page' }).click();
    await expect(pagination.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
    await page.getByRole('searchbox', { name: 'Search ingredients' }).fill('ingredient 01');
    await expect(page.getByRole('article', { name: 'Ingredient 01' })).toBeVisible();
    await expect(pagination).toBeHidden();
    expect(requests.some((query) => query.includes('search=ingredient'))).toBe(true);
  });

  test('AC-12 loads only archived ingredients and renders a restore action', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    const requests = await mockIngredientApi(page, [
      ingredient('Active Ingredient'),
      ingredient('Archived Ingredient', { archived: true }),
    ]);
    await page.goto('/ingredient-maintenance');
    await page.getByRole('checkbox', { name: 'Show archived' }).check();

    const table = page.getByRole('table', { name: 'Ingredients' });
    await expect(table.getByText('Archived Ingredient')).toBeVisible();
    await expect(table.getByText('Active Ingredient')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Restore Archived Ingredient' })).toBeVisible();
    expect(requests.some((query) => query.includes('archived=true'))).toBe(true);
    await page.getByRole('button', { name: 'Restore Archived Ingredient' }).click();
    const restoreDialog = page.getByRole('dialog', { name: 'Restore ingredient?' });
    await expect(restoreDialog.getByRole('button')).toHaveText(['Restore', 'Cancel']);
    await expect(restoreDialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await restoreDialog.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(page.getByText('No archived ingredients.')).toBeVisible();
    await page.getByRole('checkbox', { name: 'Show archived' }).uncheck();
    await expect(page.getByRole('table', { name: 'Ingredients' }).getByText('Archived Ingredient')).toBeVisible();
    expect(requests.some((request) => request.endsWith('/restore'))).toBe(true);
  });

  test('confirms archive in an app modal before removing the ingredient from the active list', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    const requests = await mockIngredientApi(page, [ingredient('Archive Me')]);
    let nativePromptShown = false;
    page.on('dialog', async (dialog) => {
      nativePromptShown = true;
      await dialog.dismiss();
    });
    await page.goto('/ingredient-maintenance');

    const archiveButton = page.getByRole('button', { name: 'Archive Archive Me' });
    const confirmation = page.getByRole('dialog', { name: 'Archive ingredient?' });
    await archiveButton.click();
    await expect(confirmation).toContainText('Archive Me');
    await expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(confirmation).toBeHidden();
    expect(requests.some((request) => request.endsWith('/archive'))).toBe(false);

    await archiveButton.click();
    await page.keyboard.press('Escape');
    await expect(confirmation).toBeHidden();
    expect(requests.some((request) => request.endsWith('/archive'))).toBe(false);

    await archiveButton.click();
    await confirmation.getByRole('button', { name: 'Archive', exact: true }).click();
    await expect(page.getByText('No ingredients yet.')).toBeVisible();
    expect(requests.some((request) => request.endsWith('/archive'))).toBe(true);
    expect(nativePromptShown).toBe(false);
  });

  for (const width of [320, 375, 1280]) {
    test(`positions archive confirmation actions together at ${width}px`, async ({ page }) => {
      await mockAuthApi(page, { hasSession: true });
      await mockIngredientApi(page, [ingredient('Archive Me')]);
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/ingredient-maintenance');
      await page.getByRole('button', { name: 'Archive Archive Me' }).click();
      const dialog = page.getByRole('dialog', { name: 'Archive ingredient?' });
      const confirm = dialog.getByRole('button', { name: 'Archive', exact: true });
      const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
      await expect(cancel).toBeFocused();
      await expect(cancel).toHaveClass(/btn-danger-secondary/);
      await dialog.evaluate(async (element) => {
        await Promise.all(element.getAnimations().map((animation) => animation.finished));
      });
      const confirmBounds = await confirm.boundingBox();
      const cancelBounds = await cancel.boundingBox();
      expect(cancelBounds!.x - (confirmBounds!.x + confirmBounds!.width)).toBeGreaterThanOrEqual(8);
      expect(Math.abs(cancelBounds!.y - confirmBounds!.y)).toBeLessThan(2);
      await cancel.click();
      await expect(dialog).toBeHidden();
    });
  }
});
