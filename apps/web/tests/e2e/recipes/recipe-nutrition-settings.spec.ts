import { expect, test } from '@playwright/test';
import { expectAccordionChevron } from '../support/accordionAssertions.ts';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { mockRecipeApi, recipeDetail, recipeId } from '../support/mockRecipeApi.ts';
import { completeSettings, type NutritionUpdate } from '../support/mockRecipeNutritionApi.ts';

test.beforeEach(async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
});

test('confirms a numeric yield without showing a consumed-servings preview', async ({ page }) => {
  await mockRecipeApi(page, { details: { [recipeId]: recipeDetail } });
  let settings = completeSettings(null, 0, recipeId);
  const updates: NutritionUpdate[] = [];
  await page.route('**/nutrition-settings', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, json: settings });
      return;
    }

    const request = route.request().postDataJSON() as NutritionUpdate;
    updates.push(request);
    settings = completeSettings(request.yieldServings, settings.settingsVersion + 1, recipeId);
    await route.fulfill({ status: 200, json: settings });
  });
  await page.goto(`/recipes/${recipeId}`);

  await expect(page.getByRole('heading', { name: 'Nutrition per serving' })).toBeVisible();
  await page.getByRole('region', { name: 'Nutrition per serving' }).locator('summary').click();
  await expect(page.getByRole('spinbutton', { name: 'Yield in servings' })).toHaveCount(0);
  await page.getByRole('button', { name: 'View missing information', exact: true }).click();
  await page.getByText('Edit nutrition settings', { exact: true }).click();
  await expect(page.getByText('Imported serving text (unchanged): 4-6')).toBeVisible();
  await expect(page.getByRole('spinbutton', { name: 'Preview consumed servings' })).toHaveCount(0);
  await expect(page.getByText(/Preview energy:/)).toHaveCount(0);
  await page.getByRole('spinbutton', { name: 'Yield in servings' }).fill('4');
  await page.getByRole('button', { name: 'Save nutrition settings' }).click();
  await expect(page.getByText(/Calories per serve: 300 kcal/)).toBeVisible();

  await expect(page.getByRole('spinbutton', { name: 'Preview consumed servings' })).toHaveCount(0);
  await expect(page.getByText(/Preview energy:/)).toHaveCount(0);
  expect(updates).toHaveLength(1);
  expect(updates[0]).toMatchObject({
    yieldServings: 4,
    recipeVersion: 7,
    settingsVersion: 0,
    sourceFingerprint: 'a'.repeat(64),
  });
  await expect(page.getByText('Imported serving text (unchanged): 4-6')).toBeVisible();
  const closeButton = page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true });
  await expect(closeButton).toHaveClass(/\bbtn-secondary\b/);
  await closeButton.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/Calories per serve: 300 kcal/)).toBeVisible();
  await expect(page.getByText('Nutrition information is incomplete.', { exact: true })).toHaveCount(0);
  const nutritionPanel = page.getByRole('region', { name: 'Nutrition per serving' });
  await expect(nutritionPanel.locator('summary').getByRole('img')).toHaveCount(0);
  await nutritionPanel.locator('summary').click();
  await expect(nutritionPanel.locator('details')).not.toHaveAttribute('open');
  await expect(nutritionPanel).not.toHaveClass(/is-incomplete/);
});

test('keeps explicit line input and displays field errors until the resolution reason is supplied', async ({ page }) => {
  const optionalLineId = '019a0000-0000-7000-8000-000000000021';
  const optionalSettings = completeSettings(null, 0, recipeId);
  optionalSettings.lineCompleteness = 'partial';
  optionalSettings.completeness = 'unknown';
  optionalSettings.energyPerServingKcal = null;
  optionalSettings.energyPerServingKj = null;
  optionalSettings.lines = [{
    ...optionalSettings.lines[0]!,
    recipeStepItemId: optionalLineId,
    ingredientName: 'fresh basil',
    sourceQuantityText: 'to taste',
    sourceUnitText: null,
    grams: null,
    energyKcal: null,
    energyKj: null,
    unresolvedReason: 'This optional or alternative Ingredient needs an explicit inclusion decision.',
  }];
  let settings = optionalSettings;
  let rejectedFirstSave = false;

  await mockRecipeApi(page);
  await page.route('**/nutrition-settings', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, json: settings });
      return;
    }

    const request = route.request().postDataJSON() as NutritionUpdate;
    if (!request.lines[0]?.reason) {
      rejectedFirstSave = true;
      await route.fulfill({
        status: 400,
        contentType: 'application/problem+json',
        json: {
          status: 400,
          title: 'One or more validation errors occurred.',
          errors: { 'Lines[0].Reason': ['Explain the explicit inclusion or exclusion.'] },
        },
      });
      return;
    }

    settings = {
      ...settings,
      settingsVersion: 1,
      yieldServings: request.yieldServings,
      totalEnergyKcal: 0,
      totalEnergyKj: 0,
      energyPerServingKcal: 0,
      energyPerServingKj: 0,
      completeness: 'complete',
      lineCompleteness: 'complete',
      lines: [{
        ...settings.lines[0]!,
        isIncluded: false,
        reason: request.lines[0].reason,
        unresolvedReason: null,
      }],
    };
    await route.fulfill({ status: 200, json: settings });
  });
  await page.goto(`/recipes/${recipeId}`);

  await page.getByRole('region', { name: 'Nutrition per serving' }).locator('summary').click();
  await page.getByRole('button', { name: 'View missing information', exact: true }).click();
  await page.getByText('Edit nutrition settings', { exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Yield in servings' }).fill('1');
  await page.getByRole('combobox', { name: 'Nutrition treatment for fresh basil' })
    .selectOption('exclude');
  await page.getByRole('button', { name: 'Save nutrition settings' }).click();
  await expect(page.getByRole('list', { name: 'Nutrition settings validation errors' }))
    .toContainText('Explain the explicit inclusion or exclusion.');
  await expect(page.getByRole('combobox', { name: 'Nutrition treatment for fresh basil' }))
    .toHaveValue('exclude');
  expect(rejectedFirstSave).toBe(true);

  await page.getByRole('textbox', { name: 'Resolution reason for fresh basil' })
    .fill('Fresh basil is not used in this version.');
  await page.getByRole('button', { name: 'Save nutrition settings' }).click();
  await expect(page.getByText(/Explicitly excluded/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByText('Calories per serve: 0 kcal · 0 kJ', { exact: true })).toBeVisible();
});

test('shows only per-serving energy until the complete recipe settings are requested', async ({ page }) => {
  await mockRecipeApi(page);
  const settings = { ...completeSettings(4, 1, recipeId), servingsText: '4', usesRecipeServings: true };
  const updates: NutritionUpdate[] = [];
  await page.route('**/nutrition-settings', async (route) => {
    if (route.request().method() === 'PUT') {
      updates.push(route.request().postDataJSON() as NutritionUpdate);
    }
    await route.fulfill({ json: settings });
  });
  await page.goto(`/recipes/${recipeId}`);

  await page.getByRole('region', { name: 'Nutrition per serving' }).locator('summary').click();
  await expect(page.getByText(/Calories per serve: 300 kcal/)).toBeVisible();
  await expect(page.getByText('Nutrition information is incomplete.', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/1,?200 kcal/)).toHaveCount(0);
  await expect(page.getByRole('spinbutton')).toHaveCount(0);
  await page.getByRole('button', { name: 'Nutrition settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Recipe nutrition details' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('No missing Ingredient information.')).toBeVisible();
  await expect(dialog.getByRole('spinbutton')).not.toBeVisible();
  await dialog.getByText('Edit nutrition settings', { exact: true }).click();
  await expect(dialog.getByText(/Using the recipe's existing serving count automatically: 4/)).toBeVisible();
  await expect(dialog.getByRole('spinbutton', { name: 'Yield in servings' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Save nutrition settings' }).click();
  await expect.poll(() => updates).toHaveLength(1);
  expect(updates[0]?.yieldServings).toBeNull();
  await expect(dialog.getByRole('button', { name: 'Save nutrition settings' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Nutrition settings' })).toBeFocused();
});

test('opens a missing-information list without showing resolved ingredients or editors', async ({ page }) => {
  const settings = completeSettings(4, 1, recipeId);
  settings.completeness = 'partial';
  settings.lineCompleteness = 'partial';
  settings.lines.push({
    ...settings.lines[0]!,
    recipeStepItemId: '019a0000-0000-7000-8000-000000000021',
    ingredientName: 'fresh basil',
    grams: null,
    energyKcal: null,
    energyKj: null,
    unresolvedReason: 'The Ingredient density is missing.',
  });
  await mockRecipeApi(page);
  await page.route('**/nutrition-settings', (route) => route.fulfill({ json: settings }));

  for (const width of [320, 375, 700, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/recipes/${recipeId}`);
    await page.getByRole('region', { name: 'Nutrition per serving' }).locator('summary').click();
    await expect(page.getByText(/Calories per serve: 300 kcal/)).toBeVisible();
    const panel = page.getByRole('region', { name: 'Nutrition per serving' });
    expect((await panel.boundingBox())!.height).toBeLessThan(320);
    await expect(panel.getByRole('status')).toContainText('Nutrition information is incomplete.');
    const warning = page.getByRole('button', { name: 'View missing information', exact: true });
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await warning.click();
    const dialog = page.getByRole('dialog', { name: 'Recipe nutrition details' });
    const missingHeading = dialog.getByText('Missing Ingredient information', { exact: true });
    const editorHeading = dialog.getByText('Edit nutrition settings', { exact: true });
    await expectAccordionChevron(missingHeading, true);
    await expectAccordionChevron(editorHeading, false);
    const missing = dialog.getByRole('list', { name: 'Ingredients needing nutrition information' });
    await expect(missing).toContainText('Fresh Basil');
    await expect(missing).toContainText('The Ingredient density is missing.');
    await expect(missing).not.toContainText('Brown Rice');
    await expect(dialog.getByRole('textbox')).not.toBeVisible();
    await missingHeading.focus();
    await missingHeading.press('Enter');
    await expectAccordionChevron(missingHeading, false);
    await expect(missing).not.toBeVisible();
    await editorHeading.click();
    await expectAccordionChevron(editorHeading, true);
    await expect(dialog.getByRole('spinbutton', { name: 'Yield in servings' })).toBeVisible();
    await missingHeading.click();
    await expect(missing).toBeVisible();
    await expect(dialog.getByRole('spinbutton', { name: 'Yield in servings' })).toBeVisible();
    const headingStyles = await Promise.all(
      [missingHeading, editorHeading].map((heading) => heading.evaluate((element) => {
        const style = getComputedStyle(element);
        return [style.fontFamily, style.fontSize, style.fontWeight, style.color];
      })),
    );
    expect(headingStyles[0]).toEqual(headingStyles[1]);
    const titleSize = await dialog.getByRole('heading', { name: 'Recipe nutrition details' })
      .evaluate((element) => getComputedStyle(element).fontSize);
    expect(titleSize).toBe(headingStyles[0]?.[1]);
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await dialog.getByRole('spinbutton', { name: 'Yield in servings' }).fill('5');
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(warning).toBeFocused();
    await warning.click();
    await page.getByText('Edit nutrition settings', { exact: true }).click();
    await expect(page.getByRole('spinbutton', { name: 'Yield in servings' })).toHaveValue('5');
    await page.keyboard.press('Escape');
  }
});

test('keeps wholly unknown nutrition unknown and reports stale yield and resolutions', async ({ page }) => {
  const settings = completeSettings(4, 1, recipeId);
  settings.hasStaleYield = true;
  settings.completeness = 'unknown';
  settings.lineCompleteness = 'unknown';
  settings.energyPerServingKcal = null;
  settings.energyPerServingKj = null;
  settings.totalEnergyKcal = 0;
  settings.totalEnergyKj = 0;
  settings.lines[0] = {
    ...settings.lines[0]!,
    hasStaleResolution: true,
    grams: null,
    energyKcal: null,
    energyKj: null,
    unresolvedReason: 'The unit is not supported.',
  };
  await mockRecipeApi(page);
  await page.route('**/nutrition-settings', (route) => route.fulfill({ json: settings }));
  await page.goto(`/recipes/${recipeId}`);
  await page.getByRole('region', { name: 'Nutrition per serving' }).locator('summary').click();
  await expect(page.getByText('Calories per serve: Unavailable')).toBeVisible();
  await expect(page.getByText(/0 kcal/)).toHaveCount(0);
  await page.getByRole('button', { name: 'View missing information', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/confirmed yield is stale/)).toBeVisible();
  await expect(dialog.getByRole('list')).toContainText('Brown Rice');
  await expect(dialog.getByRole('list')).toContainText('saved resolution is stale');
});
