import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { mockRecipeApi, recipeDetail, recipeId } from '../support/mockRecipeApi.ts';

interface NutritionLine {
  recipeStepItemId: string;
  ingredientId: string;
  ingredientName: string;
  sourceQuantityText: string | null;
  sourceUnitText: string | null;
  resolutionQuantityText: string | null;
  resolutionUnitText: string | null;
  resolutionGrams: number | null;
  isIncluded: boolean | null;
  reason: string | null;
  sourceFingerprint: string;
  hasStaleResolution: boolean;
  grams: number | null;
  energyKcal: number | null;
  energyKj: number | null;
  unresolvedReason: string | null;
}

interface NutritionSettings {
  recipeId: string;
  sourceFingerprint: string;
  recipeVersion: number;
  settingsVersion: number;
  servingsText: string | null;
  yieldServings: number | null;
  hasStaleYield: boolean;
  totalEnergyKcal: number | null;
  totalEnergyKj: number | null;
  energyPerServingKcal: number | null;
  energyPerServingKj: number | null;
  completeness: 'complete' | 'partial' | 'unknown';
  lineCompleteness: 'complete' | 'partial' | 'unknown';
  lines: NutritionLine[];
}

interface NutritionUpdate {
  recipeVersion: number;
  sourceFingerprint: string;
  settingsVersion: number;
  yieldServings: number | null;
  lines: Array<{
    recipeStepItemId: string;
    quantityText: string | null;
    unitText: string | null;
    grams: number | null;
    isIncluded: boolean | null;
    reason: string | null;
  }>;
}

test.beforeEach(async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
});

function completeSettings(
  yieldServings: number | null,
  settingsVersion: number,
): NutritionSettings {
  return {
    recipeId,
    sourceFingerprint: 'a'.repeat(64),
    recipeVersion: 7,
    settingsVersion,
    servingsText: '4-6',
    yieldServings,
    hasStaleYield: false,
    totalEnergyKcal: 1200,
    totalEnergyKj: 5020.8,
    energyPerServingKcal: yieldServings === null ? null : 300,
    energyPerServingKj: yieldServings === null ? null : 1255.2,
    completeness: yieldServings === null ? 'unknown' : 'complete',
    lineCompleteness: 'complete',
    lines: [{
      recipeStepItemId: '019a0000-0000-7000-8000-000000000011',
      ingredientId: '019a0000-0000-7000-8000-000000000013',
      ingredientName: 'brown rice',
      sourceQuantityText: '100',
      sourceUnitText: 'g',
      resolutionQuantityText: null,
      resolutionUnitText: null,
      resolutionGrams: null,
      isIncluded: null,
      reason: null,
      sourceFingerprint: 'b'.repeat(64),
      hasStaleResolution: false,
      grams: 100,
      energyKcal: 1200,
      energyKj: 5020.8,
      unresolvedReason: null,
    }],
  };
}

test('confirms a numeric yield and previews fractional servings without rewriting source text', async ({ page }) => {
  await mockRecipeApi(page, { details: { [recipeId]: recipeDetail } });
  let settings = completeSettings(null, 0);
  const updates: NutritionUpdate[] = [];
  await page.route('**/nutrition-settings', async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({ status: 200, json: settings });
      return;
    }

    const request = route.request().postDataJSON() as NutritionUpdate;
    updates.push(request);
    settings = completeSettings(request.yieldServings, settings.settingsVersion + 1);
    await route.fulfill({ status: 200, json: settings });
  });
  await page.goto(`/recipes/${recipeId}`);

  await expect(page.getByRole('heading', { name: 'Recipe nutrition settings' })).toBeVisible();
  await expect(page.getByText('Imported serving text (unchanged): 4-6')).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Yield in servings' }).fill('4');
  await page.getByRole('button', { name: 'Save nutrition settings' }).click();
  await expect(page.getByText(/Per serving: 300 kcal/)).toBeVisible();

  await page.getByRole('spinbutton', { name: 'Preview consumed servings' }).fill('1.5');
  await expect(page.getByText(/Preview energy: 450 kcal · 1,?882\.8 kJ/)).toBeVisible();
  expect(updates).toHaveLength(1);
  expect(updates[0]).toMatchObject({
    yieldServings: 4,
    recipeVersion: 7,
    settingsVersion: 0,
    sourceFingerprint: 'a'.repeat(64),
  });
  await expect(page.getByText('Imported serving text (unchanged): 4-6')).toBeVisible();
});

test('keeps explicit line input and displays field errors until the resolution reason is supplied', async ({ page }) => {
  const optionalLineId = '019a0000-0000-7000-8000-000000000021';
  const optionalSettings = completeSettings(null, 0);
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
  await expect(page.getByText(/Recipe energy/)).toBeVisible();
});
