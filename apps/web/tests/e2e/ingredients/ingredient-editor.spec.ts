import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

const newWorldStoreId = '67af7315-c4e5-4f9e-89b3-7c3a71ba11da';
const pakNSaveStoreId = 'b4df52fd-667a-41d8-9a9b-9d6e3bc8c87c';
const woolworthsStoreId = '3e50666e-4aac-458f-9ae8-2eacba31ec6b';
const newWorldChainId = '19f8486e-7b2c-4e10-949f-ecf0d2039b36';

const supermarkets = [{
  id: newWorldChainId,
  code: 'new-world',
  name: 'New World',
  stores: [{
    id: newWorldStoreId,
    code: 'new-world-greenmeadows',
    name: 'New World Greenmeadows',
    displayOrder: 1,
  }],
}, {
  id: 'a2d39069-a4d6-4837-8b0b-7f0a858d552a',
  code: 'pak-n-save',
  name: "Pak'n Save",
  stores: [{
    id: pakNSaveStoreId,
    code: 'pak-n-save-tamatea',
    name: "Pak'n Save Tamatea",
    displayOrder: 2,
  }],
}, {
  id: '360fab45-a7c0-4be5-88d8-bb5a272fc2d6',
  code: 'woolworths',
  name: 'Woolworths',
  stores: [{
    id: woolworthsStoreId,
    code: 'woolworths-carlyle',
    name: 'Woolworths Carlyle',
    displayOrder: 3,
  }],
}];

function detail(name: string) {
  return {
    id: '00000000-0000-7000-8000-000000000001',
    name,
    categoryId: null,
    categoryName: null,
    excludeFromGroceryList: false,
    nutrition: null,
    nutritionSource: null,
    nutritionUpdatedAtUtc: null,
    createdAtUtc: '2026-10-22T00:00:00Z',
    updatedAtUtc: '2026-10-22T00:00:00Z',
    archivedAtUtc: null,
    version: 8,
    storeMappings: [
      { storeId: newWorldStoreId, storeCode: 'new-world-greenmeadows', storeName: 'New World Greenmeadows', state: 'unmapped', departmentId: null, departmentName: null },
      { storeId: pakNSaveStoreId, storeCode: 'pak-n-save-tamatea', storeName: "Pak'n Save Tamatea", state: 'unmapped', departmentId: null, departmentName: null },
      { storeId: woolworthsStoreId, storeCode: 'woolworths-carlyle', storeName: 'Woolworths Carlyle', state: 'unmapped', departmentId: null, departmentName: null },
    ],
    productLinks: [],
  };
}

async function mockEditorLookups(page: Parameters<typeof mockAuthApi>[0]) {
  await page.route('**/api/supermarkets', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', json: supermarkets }));
  await page.route('**/api/categories', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    json: route.request().method() === 'POST'
      ? { id: '00000000-0000-7000-8000-000000000010', name: route.request().postDataJSON().name }
      : [],
  }));
  await page.route('**/api/departments', (route) => route.fulfill({
    status: 200,
    contentType: 'application/json',
    json: route.request().method() === 'POST'
      ? { id: '00000000-0000-7000-8000-000000000011', name: route.request().postDataJSON().name }
      : [],
  }));
}

test.describe('Ingredient create and edit', () => {
  test('lookup actions use the shared button border without changing field borders', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.goto('/ingredient-maintenance/new');
    const category = page.getByRole('combobox', { name: 'Category', exact: true });
    await category.fill('Produce');
    const create = page.getByRole('button', { name: "Create 'Produce'" });
    await expect(create).toHaveCSS('border-top-width', '1px');
    await page.evaluate(() => document.documentElement.style.setProperty('--button-border-width', '2px'));
    await expect(create).toHaveCSS('border-top-width', '2px');
    await expect(category).toHaveCSS('border-top-width', '1px');
  });

  for (const width of [1280, 320]) {
    test(`retains separate serving units and warns before saving without density at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await mockAuthApi(page, { hasSession: true });
      await mockEditorLookups(page);
      let submitted: Record<string, unknown> | null = null;
      await page.route('**/api/ingredients', (route) => {
        submitted = route.request().postDataJSON() as Record<string, unknown>;
        return route.fulfill({ json: detail('Milk') });
      });
      await page.route('**/api/ingredients?**', (route) => route.fulfill({
        json: { items: [], totalCount: 0, page: 1, pageSize: 25 },
      }));
      await page.goto('/ingredient-maintenance/new');
      await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Milk');
      await page.getByText(width === 1280 ? 'Nutrition' : 'Serving and conversion metadata', { exact: true }).click();
      const grams = page.getByRole('spinbutton', { name: 'Recommended serving weight (g)' });
      const radio = page.getByRole('radio', { name: 'ml', exact: true });
      const amountBounds = (await grams.boundingBox())!;
      const unitBounds = (await radio.boundingBox())!;
      expect(unitBounds.x).toBeGreaterThan(amountBounds.x + amountBounds.width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await grams.fill('88');
      await expect(page.getByRole('spinbutton', { name: 'Grams per millilitre' })).toBeHidden();
      await radio.check();
      const millilitres = page.getByRole('spinbutton', { name: 'Recommended serving volume (ml)' });
      await expect(millilitres).toHaveValue('');
      await millilitres.fill('100');
      await expect(page.getByRole('spinbutton', { name: 'Grams per millilitre' })).toBeVisible();
      await page.getByRole('radio', { name: 'g', exact: true }).check();
      await expect(grams).toHaveValue('88');
      await page.getByRole('radio', { name: 'ml', exact: true }).check();
      await expect(millilitres).toHaveValue('100');
      await page.getByRole('button', { name: 'Save ingredient' }).click();
      const dialog = page.getByRole('dialog', { name: 'Grams per millilitre missing' });
      await expect(dialog).toBeVisible();
      expect(submitted).toBeNull();
      await dialog.getByRole('button', { name: 'Return to editing' }).click();
      await expect(millilitres).toHaveValue('100');
      await page.getByRole('button', { name: 'Save ingredient' }).click();
      await dialog.getByRole('button', { name: 'Save anyway' }).click();
      await expect(page.getByRole('heading', { name: 'Ingredient Maintenance' })).toBeVisible();
      expect(submitted).toMatchObject({
        serving: { recommendedServingGrams: null, recommendedServingMl: 100, gramsPerMl: null },
      });
    });
  }

  for (const width of [1280, 320]) {
    test(`animates density immediately below the serving amount at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await mockAuthApi(page, { hasSession: true });
      await mockEditorLookups(page);
      await page.goto('/ingredient-maintenance/new');
      await page.getByText(width === 1280 ? 'Nutrition' : 'Serving and conversion metadata', { exact: true }).click();
      const panel = page.getByTestId('serving-density-panel');
      const ml = page.getByRole('radio', { name: 'ml', exact: true });
      const g = page.getByRole('radio', { name: 'g', exact: true });
      await expect(panel).toHaveAttribute('inert', '');
      await ml.check();
      await expect(panel).not.toHaveAttribute('inert', '');
      const expansion = await panel.evaluate((element) => {
        const animation = element.getAnimations().find((item) =>
          item instanceof CSSTransition && item.transitionProperty === 'grid-template-rows');
        if (!animation?.effect) throw new Error('Expected an expansion transition');
        const duration = animation.effect.getComputedTiming().duration;
        if (typeof duration !== 'number' || duration <= 0) throw new Error('Expected timed expansion');
        animation.pause();
        animation.currentTime = 0;
        const initial = element.getBoundingClientRect().height;
        animation.currentTime = duration / 2;
        const halfway = element.getBoundingClientRect().height;
        animation.play();
        return { initial, halfway };
      });
      expect(expansion.halfway).toBeGreaterThan(expansion.initial);
      const volume = page.getByRole('spinbutton', { name: 'Recommended serving volume (ml)' });
      const density = page.getByRole('spinbutton', { name: 'Grams per millilitre' });
      await expect(density).toBeVisible();
      await expect.poll(() => panel.evaluate((element) => element.getAnimations().length)).toBe(0);
      const pieces = page.getByRole('spinbutton', { name: 'Pieces per serve' });
      const volumeBounds = (await volume.boundingBox())!;
      const densityBounds = (await density.boundingBox())!;
      const piecesBounds = (await pieces.boundingBox())!;
      expect(densityBounds.y).toBeGreaterThan(volumeBounds.y + volumeBounds.height);
      expect(piecesBounds.y).toBeGreaterThan(densityBounds.y + densityBounds.height);
      if (width === 320) {
        for (const mobileWidth of [320, 360, 361, 375, 390, 400, 401, 700]) {
          await page.setViewportSize({ width: mobileWidth, height: 844 });
          const label = page.getByText('Recommended serving volume (ml)', { exact: true });
          const lineCount = await label.evaluate((element) => {
            const range = document.createRange();
            range.selectNodeContents(element);
            return range.getClientRects().length;
          });
          expect(lineCount, `label wraps at ${mobileWidth}px`).toBe(1);
          expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(mobileWidth);
        }
        await page.setViewportSize({ width, height: 844 });
      }
      await density.fill('1.03');
      await g.check();
      await expect(panel).toHaveAttribute('inert', '');
      const collapse = await panel.evaluate((element) => {
        const animation = element.getAnimations().find((item) =>
          item instanceof CSSTransition && item.transitionProperty === 'grid-template-rows');
        if (!animation?.effect) throw new Error('Expected a collapse transition');
        const duration = animation.effect.getComputedTiming().duration;
        if (typeof duration !== 'number' || duration <= 0) throw new Error('Expected timed collapse');
        animation.pause();
        animation.currentTime = 0;
        const initial = element.getBoundingClientRect().height;
        animation.currentTime = duration / 2;
        const halfway = element.getBoundingClientRect().height;
        animation.play();
        return { initial, halfway };
      });
      expect(collapse.halfway).toBeLessThan(collapse.initial);
      expect(collapse.halfway).toBeGreaterThan(0);
      await expect(density).toBeHidden();
      await ml.check();
      await expect(density).toHaveValue('1.03');
    });
  }

  test('reveals and hides density without animation for reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.goto('/ingredient-maintenance/new');
    await page.getByText('Nutrition', { exact: true }).click();
    const panel = page.getByTestId('serving-density-panel');
    await page.getByRole('radio', { name: 'ml', exact: true }).check();
    await expect(page.getByRole('spinbutton', { name: 'Grams per millilitre' })).toBeVisible();
    expect(await panel.evaluate((element) => element.getAnimations().length)).toBe(0);
    await page.getByRole('radio', { name: 'g', exact: true }).check();
    await expect(page.getByRole('spinbutton', { name: 'Grams per millilitre', includeHidden: true })).toBeHidden();
  });

  test('loads and saves a volume serving with density without a warning', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    let submitted: Record<string, unknown> | null = null;
    await page.route('**/api/ingredients/*', (route) => {
      if (route.request().method() === 'PUT') {
        submitted = route.request().postDataJSON() as Record<string, unknown>;
      }
      return route.fulfill({ json: {
        ...detail('Milk'),
        serving: { recommendedServingMl: 200, recommendedServingGrams: null, gramsPerMl: null },
      } });
    });
    await page.route('**/api/ingredients?**', (route) => route.fulfill({
      json: { items: [], totalCount: 0, page: 1, pageSize: 25 },
    }));
    await page.goto('/ingredient-maintenance/00000000-0000-7000-8000-000000000001');
    await page.getByText('Nutrition', { exact: true }).click();
    await expect(page.getByRole('radio', { name: 'ml', exact: true })).toBeChecked();
    await expect(page.getByRole('spinbutton', { name: 'Recommended serving volume (ml)' })).toHaveValue('200');
    await page.getByRole('spinbutton', { name: 'Grams per millilitre' }).fill('1.03');
    await page.getByRole('button', { name: 'Save ingredient' }).click();
    await expect(page.getByRole('heading', { name: 'Ingredient Maintenance' })).toBeVisible();
    expect(submitted).toMatchObject({
      serving: { recommendedServingGrams: null, recommendedServingMl: 200, gramsPerMl: 1.03 },
    });
  });

  test('shares toggle styling outside the ingredient editor', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.goto('/ingredient-maintenance/new');
    await page.evaluate(() => {
      const label = document.createElement('label');
      label.className = 'toggle';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      label.append(checkbox, 'Shared toggle');
      document.body.append(label);
    });

    const toggle = page.getByRole('checkbox', { name: 'Shared toggle' });
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(toggle).toHaveCSS('appearance', 'none');
      await expect(toggle).toHaveCSS('width', '40px');
      await expect(toggle.locator('..')).toHaveCSS('min-height', width === 320 ? '44px' : '32px');
      await toggle.check();
      await expect(toggle).toBeChecked();
      await expect(toggle).toHaveCSS('background-color', 'rgb(74, 124, 89)');
      await toggle.uncheck();
    }
  });

  test('expands sections independently and preserves their values', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.goto('/ingredient-maintenance/new');

    const stores = page.getByText('Store departments', { exact: true });
    const products = page.getByText('Product links', { exact: true });
    const nutrition = page.getByText('Nutrition', { exact: true });
    const department = page.getByRole('combobox', { name: 'New World Greenmeadows department' });
    const addLink = page.getByRole('button', { name: 'Add product link' });
    const energy = page.getByRole('spinbutton', { name: 'Energy (kcal)' });
    const weight = page.getByRole('spinbutton', { name: 'Recommended serving weight (g)' });

    await expect(department).toBeVisible();
    await expect(addLink).toBeVisible();
    await expect(energy).toBeHidden();
    await expect(weight).toBeHidden();
    await stores.click();
    await expect(department).toBeHidden();
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Basil');
    await expect(department).toBeHidden();
    await expect(addLink).toBeVisible();
    await stores.focus();
    await page.keyboard.press('Enter');
    await expect(department).toBeVisible();
    await products.click();
    await expect(addLink).toBeHidden();
    await products.click();
    await expect(addLink).toBeVisible();

    await nutrition.click();
    await energy.fill('52');
    await weight.fill('88');
    await nutrition.click();
    await expect(energy).toBeHidden();
    await expect(weight).toBeHidden();
    await nutrition.click();
    await expect(energy).toHaveValue('52');
    await expect(weight).toHaveValue('88');
  });

  for (const width of [1280, 390]) {
    test(`restores accordion states only across refreshes at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await mockAuthApi(page, { hasSession: true });
      await mockEditorLookups(page);
      await page.route('**/api/ingredients/*', (route) => route.fulfill({ json: detail('Basil') }));
      await page.route('**/api/ingredients?**', (route) => route.fulfill({
        json: { items: [], totalCount: 0, page: 1, pageSize: 25 },
      }));
      await page.goto('/ingredient-maintenance/00000000-0000-7000-8000-000000000001');
      const nutrition = page.getByText(width === 1280 ? 'Nutrition' : 'Nutrition per 100 g', { exact: true });
      const serving = page.getByText('Serving and conversion metadata', { exact: true });
      const energy = page.getByRole('spinbutton', { name: 'Energy (kcal)' });
      const weight = page.getByRole('spinbutton', { name: 'Recommended serving weight (g)' });
      await expect(nutrition).toBeVisible();
      await expect(energy).toBeHidden();
      await expect(weight).toBeHidden();
      await nutrition.focus();
      await page.keyboard.press('Enter');
      await page.reload();
      await expect(energy).toBeVisible();
      if (width === 390) {
        await expect(weight).toBeHidden();
        await serving.click();
        await page.reload();
        await expect(energy).toBeVisible();
        await expect(weight).toBeVisible();
        await nutrition.click();
        await page.reload();
        await expect(nutrition).toBeVisible();
        await expect(energy).toBeHidden();
        await expect(weight).toBeVisible();
      } else {
        await expect(weight).toBeVisible();
        await nutrition.click();
        await page.reload();
        await expect(energy).toBeHidden();
        await nutrition.click();
      }
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(page.getByRole('heading', { name: 'Ingredient Maintenance' })).toBeVisible();
      await page.goBack();
      await expect(nutrition).toBeVisible();
      await expect(energy).toBeHidden();
      await expect(weight).toBeHidden();
      await page.reload();
      await expect(nutrition).toBeVisible();
      await expect(energy).toBeHidden();
      await expect(weight).toBeHidden();
      await nutrition.click();
      await page.goto('about:blank');
      await page.goBack();
      await expect(nutrition).toBeVisible();
      await expect(energy).toBeHidden();
      await expect(weight).toBeHidden();
      await page.reload();
      await expect(nutrition).toBeVisible();
      await expect(energy).toBeHidden();
      await expect(weight).toBeHidden();
      await nutrition.click();
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      await expect(energy).toBeHidden();
      await page.reload();
      await expect(nutrition).toBeVisible();
      await expect(energy).toBeHidden();
    });
  }

  test('combines nutrition and serving fields on desktop without changing mobile', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.goto('/ingredient-maintenance/new');

    const energy = page.getByRole('spinbutton', { name: 'Energy (kcal)' });
    const weight = page.getByRole('spinbutton', { name: 'Recommended serving weight (g)' });
    await expect(energy).toBeHidden();
    await expect(weight).toBeHidden();
    await page.getByText('Nutrition', { exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Per 100 g' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Serving and conversion' })).toBeVisible();
    const energyBox = await energy.boundingBox();
    const weightBox = await weight.boundingBox();
    let previous = energyBox!;
    for (const name of [
      'Protein (g)', 'Carbohydrate (g)', 'Sugar (g)', 'Fat (g)',
      'Saturated fat (g)', 'Fibre (g)', 'Sodium (mg)',
    ]) {
      const current = (await page.getByRole('spinbutton', { name, exact: true }).boundingBox())!;
      expect(current.x).toBeCloseTo(energyBox!.x, 1);
      expect(current.y).toBeGreaterThan(previous.y + previous.height);
      previous = current;
    }
    expect(weightBox!.x).toBeGreaterThan(energyBox!.x + energyBox!.width);
    await energy.fill('52');
    await weight.fill('88');

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByText('Nutrition per 100 g', { exact: true })).toBeVisible();
    await expect(page.getByText('Serving and conversion metadata', { exact: true })).toBeVisible();
    await page.getByText('Nutrition per 100 g', { exact: true }).click();
    await expect(energy).toHaveValue('52');
    await expect(weight).toBeHidden();
    await page.getByText('Serving and conversion metadata', { exact: true }).click();
    await expect(weight).toHaveValue('88');
    const protein = await page.getByRole('spinbutton', { name: 'Protein (g)' }).boundingBox();
    const mobileEnergy = await energy.boundingBox();
    expect(protein!.y).toBe(mobileEnergy!.y);
    expect(protein!.x).toBeGreaterThan(mobileEnergy!.x);
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.getByText('Nutrition', { exact: true }).click();
    await expect(energy).toHaveValue('52');
    await expect(weight).toHaveValue('88');
  });

  test('shows validation errors for collapsed sections', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.route('**/api/ingredients', (route) => route.fulfill({
      status: 400,
      json: {
        title: 'Validation failed',
        errors: { 'Serving.RecommendedServingGrams': ['Serving weight must be positive.'] },
      },
    }));
    await page.goto('/ingredient-maintenance/new');
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Basil');
    await page.getByRole('button', { name: 'Save ingredient' }).click();
    await expect(page.getByText('Serving weight must be positive.').first()).toBeVisible();
  });

  for (const [foodUnit, label] of [['egg', 'Egg'], ['onion', 'Onion'], ['banana', 'Banana'], ['avocado', 'Avocado']]) {
    test(`preserves existing serving labels and ${foodUnit} units when editing`, async ({ page }) => {
      await mockAuthApi(page, { hasSession: true });
      await mockEditorLookups(page);
      let submitted: Record<string, unknown> | null = null;
      await page.route('**/api/ingredients/*', (route) => {
        if (route.request().method() === 'PUT') {
          submitted = route.request().postDataJSON() as Record<string, unknown>;
        }
        return route.fulfill({ json: {
          ...detail('Banana'),
          serving: {
            recommendedServingGrams: 100,
            recommendedServingLabel: 'One banana',
            countPerServing: 1,
            countUnit: foodUnit,
          },
        } });
      });
      await page.route('**/api/ingredients?**', (route) => route.fulfill({
        json: { items: [], totalCount: 0, page: 1, pageSize: 25 },
      }));

      await page.goto('/ingredient-maintenance/00000000-0000-7000-8000-000000000001');
      await page.getByText('Nutrition', { exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'Recommended serving label' })).toHaveCount(0);
      await expect(page.getByRole('spinbutton', { name: 'Pieces per serve' })).toHaveValue('1');
      const unit = page.getByRole('combobox', { name: 'Count unit' });
      await expect(unit).toHaveValue(foodUnit);
      await expect(unit.locator('option:checked')).toHaveText(`${label} (existing)`);
      await page.getByRole('button', { name: 'Save ingredient' }).click();
      await expect(page.getByRole('heading', { name: 'Ingredient Maintenance' })).toBeVisible();
      expect(submitted).toMatchObject({
        serving: { recommendedServingLabel: 'One banana', countPerServing: 1, countUnit: foodUnit },
      });
    });
  }

  test('uses primary container borders without changing input borders', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.route('**/api/ingredients/*', (route) => route.fulfill({ json: detail('Basil') }));
    await page.goto('/ingredient-maintenance/00000000-0000-7000-8000-000000000001');
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Basil');
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => document.documentElement.dataset.theme = value, theme);
      for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(page.locator('.ingredient-editor fieldset')).toHaveCount(width <= 700 ? 5 : 4);
        for (const section of await page.locator('.ingredient-editor fieldset').all()) {
          await expect(section).toHaveCSS('border-color', theme === 'light'
            ? 'rgb(74, 124, 89)' : 'rgb(167, 214, 179)');
        }
        await expect(page.getByRole('textbox', { name: 'Name', exact: true }))
          .toHaveCSS('border-color', theme === 'light' ? 'rgb(169, 181, 170)' : 'rgb(100, 117, 104)');
      }
    }
  });

  test('aligns ingredient toggles to the right of their fields', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.goto('/ingredient-maintenance/new');
    await page.getByRole('button', { name: 'Add product link' }).click();
    await page.getByText('Nutrition', { exact: true }).click();
    const averagePortion = page.getByRole('checkbox', { name: 'Average portion estimate' });
    await expect(averagePortion).toHaveCSS('appearance', 'none');
    await averagePortion.focus();
    await page.keyboard.press('Space');
    await expect(averagePortion).toBeChecked();

    for (const width of [320, 390, 700, 701, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const sectionName = width <= 700 ? 'Serving and conversion metadata' : 'Nutrition';
      const section = page.getByRole('group', { name: sectionName, exact: true });
      await expect(section).toBeVisible();
      const details = section.locator('details');
      if (await details.getAttribute('open') === null) {
        await details.locator('summary').click();
      }
      for (const name of [
        'Exclude from grocery list', 'Not stocked', 'Preferred',
        'Purchase by Weight or Quantity', 'Average portion estimate',
      ]) {
        const toggle = page.getByRole('checkbox', { name, exact: true }).first();
        const label = toggle.locator('..');
        const box = await toggle.boundingBox();
        const labelBox = await label.boundingBox();
        const textBox = await label.locator('span').boundingBox();
        expect(box!.x + box!.width).toBeCloseTo(labelBox!.x + labelBox!.width, 1);
        expect(textBox!.x + textBox!.width).toBeLessThanOrEqual(box!.x);
        if (width <= 700 || name !== 'Purchase by Weight or Quantity') {
          const containerBox = await label.locator('..').boundingBox();
          const rightInset = await label.locator('..').evaluate((element) => {
            const style = getComputedStyle(element);
            return parseFloat(style.paddingRight) + parseFloat(style.borderRightWidth);
          });
          expect(box!.x + box!.width).toBeCloseTo(containerBox!.x + containerBox!.width - rightInset, 1);
        }
      }
      if (width > 700) {
        for (const [toggleName, fieldName] of [
          ['Purchase by Weight or Quantity', 'Variant label (optional)'],
          ['Preferred', 'Note (optional)'],
        ]) {
          const toggle = await page.getByRole('checkbox', { name: toggleName }).boundingBox();
          const field = await page.getByRole('textbox', { name: fieldName }).boundingBox();
          expect(toggle!.x + toggle!.width).toBeCloseTo(field!.x + field!.width, 1);
        }
      }
    }
  });

  test('gives the product URL its own full-width row', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.goto('/ingredient-maintenance/new');
    await page.getByRole('button', { name: 'Add product link' }).click();
    const link = page.locator('.ingredient-product-link');

    for (const width of [320, 390, 700, 701, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const container = await link.boundingBox();
      const chain = await link.getByRole('combobox', { name: 'Product link 1 chain' }).boundingBox();
      const url = await link.getByRole('textbox', { name: 'Product link 1 URL' }).boundingBox();
      const variant = await link.getByRole('textbox', { name: 'Variant label (optional)' }).boundingBox();
      const note = await link.getByRole('textbox', { name: 'Note (optional)' }).boundingBox();
      expect(url!.x).toBeCloseTo(container!.x, 1);
      expect(url!.y).toBeGreaterThan(chain!.y + chain!.height);
      expect(variant!.y).toBeGreaterThan(url!.y + url!.height);
      if (width > 700) {
        const open = await link.getByRole('button', { name: 'Open product link 1 in new tab' }).boundingBox();
        expect(open!.x).toBeGreaterThanOrEqual(url!.x + url!.width);
        expect(open!.x + open!.width).toBeCloseTo(container!.x + container!.width, 1);
        expect(open!.y + open!.height / 2).toBeCloseTo(url!.y + url!.height / 2, 1);
        expect(note!.y).toBe(variant!.y);
      } else {
        expect(url!.x + url!.width).toBeCloseTo(container!.x + container!.width, 1);
        await expect(link.getByRole('button', { name: 'Open product link 1 in new tab' })).toBeHidden();
        expect(note!.y).toBeGreaterThan(variant!.y + variant!.height);
      }
    }
  });

  test('opens a valid product URL in a desktop tab and hides the action on mobile', async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await context.route('https://example.com/**', (route) => route.fulfill({ body: 'Product fixture' }));
    await page.goto('/ingredient-maintenance/new');
    await page.getByRole('button', { name: 'Add product link' }).click();
    const url = page.getByRole('textbox', { name: 'Product link 1 URL' });
    const unavailable = page.getByRole('button', { name: 'Open product link 1 in new tab' });
    await expect(unavailable).toBeDisabled();
    for (const invalid of ['not a URL', 'javascript:alert(1)', 'http://example.com/product']) {
      await url.fill(invalid);
      await expect(unavailable).toBeDisabled();
      await expect(page.getByRole('link', { name: 'Open product link 1 in new tab' })).toHaveCount(0);
    }

    await url.fill('https://example.com/product-123');
    const open = page.getByRole('link', { name: 'Open product link 1 in new tab' });
    await expect(open).toHaveAttribute('target', '_blank');
    await expect(open).toHaveAttribute('rel', 'noopener noreferrer');
    const [tab] = await Promise.all([page.waitForEvent('popup'), open.click()]);
    await expect(tab).toHaveURL('https://example.com/product-123');
    await tab.close();

    await page.setViewportSize({ width: 700, height: 844 });
    await expect(open).toBeHidden();
    await page.setViewportSize({ width: 701, height: 844 });
    await expect(open).toBeVisible();
  });

  test('lays out desktop fields and inserts product links after the selected link', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 844 });
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.route('**/api/ingredients/*', (route) => route.fulfill({ json: detail('Basil') }));
    await page.goto('/ingredient-maintenance/00000000-0000-7000-8000-000000000001');

    const name = page.getByRole('textbox', { name: 'Name', exact: true });
    const category = page.getByRole('combobox', { name: 'Category', exact: true });
    await expect(name).toHaveValue('Basil');
    expect((await name.boundingBox())!.y).toBe((await category.boundingBox())!.y);

    const notStocked = page.getByRole('checkbox', { name: 'Not stocked' }).first();
    const exclude = page.getByRole('checkbox', { name: 'Exclude from grocery list' });
    const department = page.getByRole('combobox', { name: 'New World Greenmeadows department' });
    await expect(notStocked).toHaveCSS('appearance', 'none');
    await expect(exclude).toHaveCSS('appearance', 'none');
    await notStocked.check();
    await expect(department).toBeDisabled();
    await notStocked.uncheck();
    await expect(department).toBeEnabled();

    const productLinks = page.getByRole('group', { name: 'Product links' });
    await productLinks.getByRole('button', { name: 'Add product link' }).click();
    await expect(productLinks.getByRole('checkbox', { name: 'Purchase by Weight or Quantity' }))
      .toHaveCSS('appearance', 'none');
    await expect(productLinks.getByRole('checkbox', { name: 'Preferred' })).toHaveCSS('appearance', 'none');
    await productLinks.getByRole('textbox', { name: 'Product link 1 URL' }).fill('https://example.com/first');
    await productLinks.getByRole('button', { name: 'Add product link' }).click();
    await productLinks.getByRole('textbox', { name: 'Product link 2 URL' }).fill('https://example.com/second');
    await productLinks.getByRole('button', { name: 'Add product link' }).first().click();
    await expect(productLinks.getByRole('textbox', { name: 'Product link 1 URL' })).toHaveValue('https://example.com/first');
    await expect(productLinks.getByRole('textbox', { name: 'Product link 2 URL' })).toHaveValue('');
    await expect(productLinks.getByRole('textbox', { name: 'Product link 3 URL' })).toHaveValue('https://example.com/second');
    await expect(productLinks.getByRole('checkbox', { name: 'Purchase by Weight or Quantity' })).toHaveCount(3);

    const firstLink = productLinks.locator('.ingredient-product-link').first();
    const addBox = await firstLink.getByRole('button', { name: 'Add product link' }).boundingBox();
    const removeBox = await firstLink.getByRole('button', { name: 'Remove link' }).boundingBox();
    expect(addBox!.y).toBe(removeBox!.y);
    expect(addBox!.x).toBeLessThan(removeBox!.x);
    await firstLink.getByRole('button', { name: 'Remove link' }).click();
    await expect(productLinks.getByRole('textbox', { name: 'Product link 2 URL' })).toHaveValue('https://example.com/second');

    await page.setViewportSize({ width: 390, height: 844 });
    expect((await name.boundingBox())!.y).toBeLessThan((await category.boundingBox())!.y);
    await expect(notStocked).toHaveCSS('appearance', 'none');
    await expect(exclude).toHaveCSS('appearance', 'none');
  });

  test('uses mobile toggles and per-link actions without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.goto('/ingredient-maintenance/new');

    const exclude = page.getByRole('checkbox', { name: 'Exclude from grocery list' });
    const notStocked = page.getByRole('checkbox', { name: 'Not stocked' }).first();
    const department = page.getByRole('combobox', { name: 'New World Greenmeadows department' });
    await expect(exclude).toHaveCSS('appearance', 'none');
    await expect(notStocked).toHaveCSS('appearance', 'none');
    await exclude.focus();
    await page.keyboard.press('Space');
    await expect(exclude).toBeChecked();
    await notStocked.check();
    await expect(department).toBeDisabled();
    await notStocked.uncheck();
    await expect(department).toBeEnabled();

    const productLinks = page.getByRole('group', { name: 'Product links' });
    await productLinks.getByRole('button', { name: 'Add product link' }).click();
    const supportsBoth = productLinks.getByRole('checkbox', { name: 'Purchase by Weight or Quantity' }).first();
    const preferred = productLinks.getByRole('checkbox', { name: 'Preferred' }).first();
    await expect(supportsBoth).toHaveCSS('appearance', 'none');
    await expect(preferred).toHaveCSS('appearance', 'none');
    await expect(supportsBoth).toHaveCSS('width', '40px');
    await supportsBoth.focus();
    await page.keyboard.press('Space');
    await preferred.check();
    await expect(supportsBoth).toBeChecked();
    await expect(preferred).toBeChecked();
    await productLinks.getByRole('textbox', { name: 'Product link 1 URL' }).fill('https://example.com/first');
    await productLinks.getByRole('button', { name: 'Add product link' }).click();
    await productLinks.getByRole('textbox', { name: 'Product link 2 URL' }).fill('https://example.com/second');

    for (const width of [320, 390, 700]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(productLinks.getByRole('button', { name: 'Add product link' })).toHaveCount(2);
      for (const link of await productLinks.locator('.ingredient-product-link').all()) {
        const container = await link.boundingBox();
        const add = await link.getByRole('button', { name: 'Add product link' }).boundingBox();
        const remove = await link.getByRole('button', { name: 'Remove link' }).boundingBox();
        expect(add!.y).toBe(remove!.y);
        expect(add!.x).toBeLessThan(remove!.x);
        expect(add!.x).toBeGreaterThanOrEqual(container!.x);
        expect(add!.x + add!.width).toBeLessThanOrEqual(remove!.x);
        expect(remove!.x + remove!.width).toBeLessThanOrEqual(container!.x + container!.width);
      }
      await productLinks.getByRole('button', { name: 'Add product link' }).first().click();
      await expect(productLinks.getByRole('textbox', { name: 'Product link 2 URL' })).toHaveValue('');
      await expect(productLinks.getByRole('textbox', { name: 'Product link 3 URL' }))
        .toHaveValue('https://example.com/second');
      await productLinks.getByRole('button', { name: 'Remove link' }).nth(1).click();
    }

    await productLinks.getByRole('button', { name: 'Remove link' }).first().click();
    await productLinks.getByRole('button', { name: 'Remove link' }).click();
    await expect(productLinks.getByRole('button', { name: 'Add product link' })).toHaveCount(1);
    await productLinks.getByRole('button', { name: 'Add product link' }).click();
    await expect(productLinks.getByRole('textbox', { name: 'Product link 1 URL' })).toBeVisible();
  });

  for (const saveNotStocked of [false, true]) {
    test(`restores departments before saving with not stocked ${saveNotStocked ? 'on' : 'off'}`, async ({ page }) => {
      await mockAuthApi(page, { hasSession: true });
      await mockEditorLookups(page);
      const fruitId = '00000000-0000-7000-8000-000000000041';
      const bakingId = '00000000-0000-7000-8000-000000000042';
      await page.route('**/api/departments', (route) => route.fulfill({
        json: [{ id: fruitId, name: 'Fruit' }, { id: bakingId, name: 'Baking' }],
      }));
      let submitted: Record<string, unknown> | null = null;
      const base = detail('Basil');
      const ingredient = {
        ...base,
        storeMappings: base.storeMappings.map((mapping, index) => index === 0
          ? { ...mapping, state: 'mapped', departmentId: fruitId, departmentName: 'Fruit' }
          : mapping),
      };
      await page.route('**/api/ingredients/*', (route) => {
        if (route.request().method() === 'PUT') {
          submitted = route.request().postDataJSON() as Record<string, unknown>;
        }
        return route.fulfill({ json: ingredient });
      });
      await page.route('**/api/ingredients?**', (route) => route.fulfill({
        json: { items: [], totalCount: 0, page: 1, pageSize: 25 },
      }));

      await page.goto('/ingredient-maintenance/00000000-0000-7000-8000-000000000001');
      const firstDepartment = page.getByRole('combobox', { name: 'New World Greenmeadows department' });
      const secondDepartment = page.getByRole('combobox', { name: "Pak'n Save Tamatea department" });
      const toggles = page.getByRole('checkbox', { name: 'Not stocked' });
      await expect(firstDepartment).toHaveValue('Fruit');
      await secondDepartment.click();
      await page.getByRole('listbox', { name: "Pak'n Save Tamatea department" })
        .getByRole('option', { name: 'Baking' }).click();

      await toggles.nth(0).check();
      await toggles.nth(1).check();
      await expect(firstDepartment).toHaveValue('');
      await expect(secondDepartment).toHaveValue('');
      await expect(firstDepartment).toBeDisabled();
      await toggles.nth(0).uncheck();
      await toggles.nth(1).uncheck();
      await expect(firstDepartment).toHaveValue('Fruit');
      await expect(secondDepartment).toHaveValue('Baking');
      if (saveNotStocked) {
        await toggles.nth(0).check();
      }

      await page.getByRole('button', { name: 'Save ingredient' }).click();
      await expect(page.getByRole('heading', { name: 'Ingredient Maintenance' })).toBeVisible();
      expect(submitted).toMatchObject({
        storeMappings: [
          { storeId: newWorldStoreId, departmentId: saveNotStocked ? null : fruitId, isNotStocked: saveNotStocked },
          { storeId: pakNSaveStoreId, departmentId: bakingId, isNotStocked: false },
          { storeId: woolworthsStoreId, departmentId: null, isNotStocked: false },
        ],
      });
    });
  }

  test('preserves newer edits when lookup creation finishes', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    let releaseCategory: () => void = () => {
      throw new Error('Category creation has not started.');
    };
    const categoryResponse = new Promise<void>((resolve) => {
      releaseCategory = resolve;
    });
    await page.route('**/api/categories', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.fulfill({ json: [] });
        return;
      }
      await categoryResponse;
      await route.fulfill({
        json: { id: '00000000-0000-7000-8000-000000000010', name: 'Produce' },
      });
    });

    await page.goto('/ingredient-maintenance/new');
    await page.getByRole('combobox', { name: 'Category', exact: true }).fill('Produce');
    await page.getByRole('button', { name: "Create 'Produce'" }).click();
    await expect(page.getByRole('button', { name: 'Creating…' })).toBeVisible();
    const department = page.getByRole('combobox', { name: 'New World Greenmeadows department', exact: true });
    await department.fill('Fruit');
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Apple');
    releaseCategory();

    await expect(page.getByRole('button', { name: 'Creating…' })).toHaveCount(0);
    await expect(department).toHaveValue('Fruit');
    await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Apple');
    await expect(page.getByRole('button', { name: "Create 'Fruit'" })).toBeVisible();
  });

  test('creates a validated ingredient with lookup, store, product, and nutrition details', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    let submitted: Record<string, unknown> | null = null;
    let created = false;
    await page.route('**/api/ingredients**', async (route) => {
      if (route.request().method() === 'POST') {
        submitted = route.request().postDataJSON() as Record<string, unknown>;
        created = true;
        await route.fulfill({ status: 201, contentType: 'application/json', json: detail('Green Apple') });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        json: {
          items: created ? [{
            id: '00000000-0000-7000-8000-000000000001',
            name: 'Green Apple',
            categoryName: 'Produce',
            excludeFromGroceryList: true,
            archived: false,
            stores: [{
              storeCode: 'new-world-greenmeadows',
              state: 'mapped',
              departmentName: 'Fruit',
            }],
          }] : [],
          totalCount: created ? 1 : 0,
          page: 1,
          pageSize: 25,
        },
      });
    });

    await page.goto('/ingredient-maintenance/new');
    await page.getByRole('textbox', { name: 'Name' }).fill('  Green   Apple ');
    await page.getByRole('combobox', { name: 'Category' }).fill('Produce');
    await page.getByRole('button', { name: "Create 'Produce'" }).click();
    await page.getByRole('combobox', { name: 'New World Greenmeadows department' }).fill('Fruit');
    await page.getByRole('button', { name: "Create 'Fruit'" }).click();
    await page.getByRole('checkbox', { name: 'Not stocked' }).nth(1).check();
    const addProductLink = page.getByRole('button', { name: 'Add product link' });
    await expect(addProductLink).toHaveClass(/btn-primary/);
    await addProductLink.click();
    const removeLink = page.getByRole('button', { name: 'Remove link' });
    await expect(removeLink).toHaveClass(/btn-danger-secondary/);
    await removeLink.click();
    await expect(page.getByRole('textbox', { name: 'Product link 1 URL' })).toHaveCount(0);
    await addProductLink.click();
    await page.getByRole('textbox', { name: 'Product link 1 URL' }).fill('https://example.com/green-apples');
    await page.getByRole('textbox', { name: 'Variant label (optional)' }).fill('Granny Smith');
    await page.getByRole('checkbox', { name: 'Purchase by Weight or Quantity' }).check();
    await page.getByRole('checkbox', { name: 'Preferred' }).check();
    await page.getByText('Nutrition', { exact: true }).click();
    await page.getByRole('spinbutton', { name: 'Energy (kcal)' }).fill('52');
    await page.getByRole('spinbutton', { name: 'Recommended serving weight (g)' }).fill('88');
    await expect(page.getByRole('textbox', { name: 'Recommended serving label' })).toHaveCount(0);
    await page.getByRole('spinbutton', { name: 'Pieces per serve' }).fill('2');
    const countUnit = page.getByRole('combobox', { name: 'Count unit' });
    await expect(countUnit.locator('option')).toHaveText([
      'Not set', 'Piece', 'Item', 'Whole', 'Slice', 'Bar', 'Tin', 'Can', 'Bunch', 'Clove',
    ]);
    await countUnit.selectOption('slice');
    await page.getByRole('radio', { name: 'ml', exact: true }).check();
    await page.getByRole('spinbutton', { name: 'Grams per millilitre' }).fill('1');
    await page.getByRole('radio', { name: 'g', exact: true }).check();
    await page.getByRole('textbox', { name: 'Serving or conversion source' }).fill('Synthetic fixture');
    await page.getByRole('checkbox', { name: 'Average portion estimate' }).check();
    await page.getByRole('checkbox', { name: 'Exclude from grocery list' }).check();
    await page.getByRole('button', { name: 'Save ingredient' }).click();

    await expect(page.getByRole('heading', { name: 'Ingredient Maintenance' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Ingredients' }).getByText('Green Apple')).toBeVisible();
    expect(submitted).toMatchObject({
      name: '  Green   Apple ',
      excludeFromGroceryList: true,
      nutrition: { energyKcal: 52 },
      serving: {
        recommendedServingGrams: 88,
        recommendedServingLabel: null,
        countPerServing: 2,
        countUnit: 'slice',
        gramsPerMl: 1,
        servingSource: 'Synthetic fixture',
        isAveragePortion: true,
      },
      storeMappings: [
        { storeId: newWorldStoreId, departmentId: '00000000-0000-7000-8000-000000000011' },
        { storeId: pakNSaveStoreId, departmentId: null, isNotStocked: true },
        { storeId: woolworthsStoreId, departmentId: null, isNotStocked: false },
      ],
      productLinks: [{
        chainId: newWorldChainId,
        url: 'https://example.com/green-apples',
        variantLabel: 'Granny Smith',
        supportsBothPricingMethods: true,
        isPreferred: true,
      }],
    });
  });

  test('preserves edited values and offers reload after a version conflict', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.route('**/api/ingredients/00000000-0000-7000-8000-000000000001', async (route) => {
      if (route.request().method() === 'PUT') {
        await route.fulfill({
          status: 409,
          contentType: 'application/problem+json',
          json: { status: 409, title: 'Conflict', detail: 'This ingredient was changed elsewhere.' },
        });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', json: detail('Green Apple') });
    });

    await page.goto('/ingredient-maintenance/00000000-0000-7000-8000-000000000001');
    const name = page.getByRole('textbox', { name: 'Name' });
    await expect(name).toHaveValue('Green Apple');
    await name.fill('Edited Green Apple');
    await page.getByRole('button', { name: 'Save ingredient' }).click();

    await expect(page.getByRole('alert')).toContainText('This ingredient was changed elsewhere');
    await expect(name).toHaveValue('Edited Green Apple');
    await expect(page.getByRole('button', { name: 'Reload latest' })).toBeVisible();
  });

  test('offers to restore the archived ingredient when its name is already in use', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    const archivedId = '00000000-0000-7000-8000-000000000099';
    const archivedIngredient = {
      id: archivedId,
      name: 'Archived Ingredient',
      categoryName: null,
      excludeFromGroceryList: false,
      archived: true,
      stores: [],
    };
    await page.route('**/api/ingredients**', async (route) => {
      const url = new URL(route.request().url());
      if (route.request().method() === 'POST' && url.pathname === '/api/ingredients') {
        await route.fulfill({
          status: 409,
          contentType: 'application/problem+json',
          json: {
            status: 409,
            title: 'An archived ingredient with this name exists',
            detail: 'Restore the archived ingredient before using this name.',
            archivedIngredientId: archivedId,
          },
        });
        return;
      }
      if (route.request().method() === 'POST' && url.pathname.endsWith('/restore')) {
        archivedIngredient.archived = false;
        await route.fulfill({ status: 204 });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        json: {
          items: archivedIngredient.archived ? [] : [archivedIngredient],
          totalCount: archivedIngredient.archived ? 0 : 1,
          page: 1,
          pageSize: 25,
        },
      });
    });

    await page.goto('/ingredient-maintenance/new');
    await page.getByRole('textbox', { name: 'Name' }).fill('Archived Ingredient');
    await page.getByRole('button', { name: 'Save ingredient' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'An archived ingredient with this name exists',
    );
    await page.getByRole('button', { name: 'Restore' }).click();
    const restoreDialog = page.getByRole('dialog', { name: 'Restore archived ingredient?' });
    await expect(restoreDialog.getByRole('button')).toHaveText(['Restore', 'Cancel']);
    await expect(restoreDialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await restoreDialog.getByRole('button', { name: 'Restore', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Ingredient Maintenance' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Ingredients' }).getByText('Archived Ingredient')).toBeVisible();
  });

  test('loads stored names in title case and title-cases typed values on leaving a field', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.route('**/api/ingredients/00000000-0000-7000-8000-000000000001', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: {
        ...detail('agar agar'),
        categoryId: '00000000-0000-7000-8000-000000000020',
        categoryName: 'baking aisle',
      },
    }));
    await page.route('**/api/ingredients?**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: { items: [], totalCount: 0, page: 1, pageSize: 25 },
    }));

    await page.goto('/ingredient-maintenance/00000000-0000-7000-8000-000000000001');
    const name = page.getByRole('textbox', { name: 'Name' });
    await expect(name).toHaveValue('Agar Agar');
    await expect(page.getByRole('combobox', { name: 'Category' })).toHaveValue('Baking Aisle');

    await name.focus();
    await name.blur();
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

    await page.goto('/ingredient-maintenance/new');
    const department = page.getByRole('combobox', { name: 'New World Greenmeadows department' });
    await page.getByRole('textbox', { name: 'Name' }).fill('salt and pepper');
    await department.fill('fruit & veg');
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Salt and Pepper');
    await page.getByRole('textbox', { name: 'Name' }).focus();
    await expect(department).toHaveValue('Fruit & Veg');
  });

  test('picks categories and departments from a styled list by mouse and keyboard', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await page.route('**/api/supermarkets', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', json: supermarkets }));
    await page.route('**/api/categories', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: [
        { id: '00000000-0000-7000-8000-000000000030', name: 'baking aisle' },
        { id: '00000000-0000-7000-8000-000000000031', name: 'produce' },
      ],
    }));
    await page.route('**/api/departments', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: [
        { id: '00000000-0000-7000-8000-000000000040', name: 'aisle 7' },
        { id: '00000000-0000-7000-8000-000000000041', name: 'fruit & veg' },
      ],
    }));

    await page.goto('/ingredient-maintenance/new');
    await expect(page.locator('datalist')).toHaveCount(0);

    const category = page.getByRole('combobox', { name: 'Category' });
    await category.click();
    const categoryList = page.getByRole('listbox', { name: 'Category' });
    await expect(categoryList.getByRole('option')).toHaveText(['Baking Aisle', 'Produce']);
    await categoryList.getByRole('option', { name: 'Produce' }).click();
    await expect(category).toHaveValue('Produce');
    await expect(categoryList).toBeHidden();
    await expect(page.getByRole('button', { name: "Create 'Produce'" })).toHaveCount(0);

    const department = page.getByRole('combobox', { name: 'New World Greenmeadows department' });
    await department.fill('veg');
    const departmentList = page.getByRole('listbox', { name: 'New World Greenmeadows department' });
    await expect(departmentList.getByRole('option')).toHaveText(['Fruit & Veg']);
    await department.press('ArrowDown');
    await department.press('Enter');
    await expect(department).toHaveValue('Fruit & Veg');
    await expect(departmentList).toBeHidden();

    await department.press('ArrowDown');
    await expect(departmentList.getByRole('option')).toHaveCount(2);
    await department.press('Escape');
    await expect(departmentList).toBeHidden();
  });

  test('confirms when leaving with unsaved values', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockEditorLookups(page);
    await page.route('**/api/ingredients**', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: { items: [], totalCount: 0, page: 1, pageSize: 25 },
    }));
    await page.goto('/ingredient-maintenance');
    await page.getByRole('link', { name: 'Add ingredient' }).click();
    const name = page.getByRole('textbox', { name: 'Name' });
    await name.fill('Unsaved Ingredient');

    const discardPrompt = page.getByRole('dialog', { name: 'Discard unsaved changes?' });
    const backNavigation = page.goBack().catch(() => null);
    await expect(discardPrompt.getByRole('button')).toHaveText(['Discard changes', 'Keep editing']);
    await expect(discardPrompt.getByRole('button', { name: 'Keep editing' })).toBeFocused();
    await discardPrompt.getByRole('button', { name: 'Keep editing' }).click();
    await backNavigation;
    await expect(discardPrompt).toBeHidden();
    await expect(name).toHaveValue('Unsaved Ingredient');

    await page.getByRole('link', { name: 'Home', exact: true }).click();
    await discardPrompt.getByRole('button', { name: 'Discard changes' }).click();
    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  });
});
