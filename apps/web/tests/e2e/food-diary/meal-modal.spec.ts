import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { expectAccordionChevron } from '../support/accordionAssertions.ts';
import { recipeSummary } from '../support/mockRecipeApi.ts';

const profileId = '019a0000-0000-7000-8000-000000000001';

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`adds meals through a dismissible modal at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.clock.setFixedTime(new Date('2026-12-06T00:37:00Z'));
    await mockAuthApi(page, { hasSession: true });
    const meals: { localTime: string }[] = [];
    const lookupRequests: { kind: string; page: number; pageSize: number }[] = [];
    let saveRequests = 0;
    await page.route('**/api/diary-profiles**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/diary-profiles') {
        await route.fulfill({ json: { profiles: [{
          id: profileId, displayName: 'Sample Person', archivedAtUtc: null, version: 1,
        }] } });
      } else if (url.pathname.includes('/days/')) {
        await route.fulfill({ json: {
          profileId,
          date: url.pathname.split('/').at(-1),
          weightKg: null,
          weightVersion: null,
          weightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
          previousWeightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
          meals,
        } });
      } else if (url.pathname.endsWith('/meals') && route.request().method() === 'POST') {
        saveRequests += 1;
        const request = route.request().postDataJSON() as {
          diaryDate: string;
          localTime: string;
          entries: Array<{
            kind: 'ingredient' | 'recipe' | 'freeText';
            ingredientId: string | null;
            recipeId: string | null;
            displayDescription: string;
            requestedAmountJson: string;
          }>;
        };
        const meal = {
          id: '019a0000-0000-7000-8000-000000000002',
          diaryDate: request.diaryDate,
          localTime: request.localTime,
          mealNumber: 1,
          version: 1,
          entries: request.entries.map((entry) => ({
            ...entry,
            id: '019a0000-0000-7000-8000-000000000003',
            energySnapshotJson: null,
            completeness: 'Unknown',
            calculationSnapshotJson: '{}',
            version: 1,
          })),
        };
        meals.push(meal);
        await route.fulfill({ status: 201, json: meal });
      } else {
        await route.abort();
      }
    });
    await page.route(/\/api\/(ingredients|recipes)\?/, async (route) => {
      const url = new URL(route.request().url());
      const pageNumber = Number(url.searchParams.get('page'));
      const pageSize = Number(url.searchParams.get('pageSize'));
      const kind = url.pathname.endsWith('/ingredients') ? 'Ingredient' : 'Recipe';
      lookupRequests.push({ kind, page: pageNumber, pageSize });
      if (pageSize < 1 || pageSize > 100) {
        await route.fulfill({ status: 400, json: {
          title: 'One or more validation errors occurred.',
          errors: { PageSize: ['Page size must be between 1 and 100.'] },
        } });
        return;
      }
      if (kind === 'Ingredient') expect(url.searchParams.get('archived')).toBe('false');
      const items = Array.from({ length: 101 }, (_, index) => {
        const item = {
          id: `019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
          name: `${kind} ${index + 1}`,
        };
        return kind === 'Ingredient' ? {
          ...item,
          categoryName: null, excludeFromGroceryList: false, archived: false, stores: [],
        } : recipeSummary(item);
      });
      await route.fulfill({ json: {
        items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
        totalCount: items.length, page: pageNumber, pageSize,
      } });
    });

    await page.goto('/food-diary');
    const trigger = page.getByRole('button', { name: 'Add Entry', exact: true });
    await expect(trigger).toBeVisible();
    const emptyMeals = page.getByRole('status')
      .filter({ hasText: 'No meals recorded for this date.' });
    await expect(emptyMeals).toBeVisible();
    await expect(emptyMeals).toHaveClass('warning-banner');
    await expect(page.getByLabel('Food type')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Add Meal', exact: true });
    await expect(dialog).toBeVisible();
    await page.evaluate(async () => { await document.fonts.ready; });
    await expect(dialog.getByRole('heading', { name: 'Add Meal', exact: true })).toBeFocused();
    await expect(dialog.getByLabel('Time', { exact: true })).not.toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByLabel('Time', { exact: true })).toBeFocused();
    await expect(dialog.getByText(/Sample Person/)).toHaveCount(0);
    await expect(dialog.getByText(/\d{4}-\d{2}-\d{2}/)).toHaveCount(0);
    await expect(dialog.getByLabel('Time', { exact: true })).toHaveValue('13:37');
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true }))
      .toHaveClass(/btn-danger-secondary/);
    await expect(dialog.getByLabel('Manual energy unit').getByRole('option', { name: 'calories', exact: true }))
      .toHaveCount(1);
    const initialSaveBounds = await dialog.getByRole('button', { name: 'Add to diary', exact: true }).boundingBox();
    const initialCancelBounds = await dialog.getByRole('button', { name: 'Cancel', exact: true }).boundingBox();
    expect(initialSaveBounds!.x + initialSaveBounds!.width).toBeLessThanOrEqual(initialCancelBounds!.x);
    const timeBounds = await dialog.getByLabel('Time', { exact: true }).boundingBox();
    expect(Math.abs(initialSaveBounds!.x - timeBounds!.x)).toBeLessThanOrEqual(1);
    await expect(dialog.getByLabel('Food type')).toBeVisible();
    await expect(dialog.getByLabel('Amount', { exact: true })).toHaveValue('');
    await expect(dialog.getByLabel('Amount', { exact: true })).toHaveAttribute('placeholder', '1');
    await expect(dialog.getByRole('combobox', { name: 'Ingredient', exact: true })).toBeVisible();
    const [foodTypeBounds, ingredientBounds, addItemBounds] = await Promise.all([
      dialog.getByLabel('Food type'), dialog.getByRole('combobox', { name: 'Ingredient', exact: true }),
      dialog.getByRole('button', { name: 'Add item', exact: true }),
    ].map((locator) => locator.boundingBox()));
    expect(Math.abs(foodTypeBounds!.x + foodTypeBounds!.width - ingredientBounds!.x - ingredientBounds!.width))
      .toBeLessThanOrEqual(1);
    expect(Math.abs(addItemBounds!.x + addItemBounds!.width - ingredientBounds!.x - ingredientBounds!.width))
      .toBeLessThanOrEqual(1);
    if (viewport.width <= 700) {
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        for (const [left, right] of [
          [dialog.getByLabel('Amount', { exact: true }), dialog.getByLabel('Amount basis')],
          [dialog.getByLabel('Manual energy (optional)'), dialog.getByLabel('Manual energy unit')],
        ]) {
          const leftBounds = await left.boundingBox();
          const rightBounds = await right.boundingBox();
          expect(Math.abs(leftBounds!.y - rightBounds!.y)).toBeLessThanOrEqual(1);
          expect(rightBounds!.x).toBeGreaterThanOrEqual(leftBounds!.x + leftBounds!.width);
          expect(rightBounds!.x + rightBounds!.width).toBeLessThanOrEqual(width);
        }
        const energy = dialog.getByRole('group', { name: 'Manual energy fields', exact: true });
        const heading = energy.locator('#manual-energy-heading');
        await expect(heading).toBeVisible();
        await expect(energy.locator('label[for="manual-unit"]')).toBeHidden();
        await expect(energy.locator('label[for="manual-energy"]')).toBeHidden();
        const headingBounds = await heading.boundingBox();
        const valueBounds = await energy.getByLabel('Manual energy (optional)').boundingBox();
        expect(Math.abs(headingBounds!.x - valueBounds!.x)).toBeLessThanOrEqual(1);
        expect(headingBounds!.y + headingBounds!.height).toBeLessThanOrEqual(valueBounds!.y);
        const addBounds = await energy.getByRole('button', { name: 'Add item' }).boundingBox();
        expect(addBounds!.y).toBeGreaterThanOrEqual(valueBounds!.y + valueBounds!.height);
        const cancelBounds = await dialog.getByRole('button', { name: 'Cancel', exact: true }).boundingBox();
        const saveBounds = await dialog.getByRole('button', { name: 'Add to diary', exact: true }).boundingBox();
        expect(Math.abs(cancelBounds!.y - saveBounds!.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(cancelBounds!.width - saveBounds!.width)).toBeLessThanOrEqual(1);
        expect(Math.abs(saveBounds!.x - addBounds!.x)).toBeLessThanOrEqual(1);
        expect(Math.abs((cancelBounds!.x + cancelBounds!.width) - (addBounds!.x + addBounds!.width)))
          .toBeLessThanOrEqual(1);
      }
      await page.setViewportSize(viewport);
    } else {
      const energy = dialog.getByRole('group', { name: 'Manual energy fields', exact: true });
      await expect(energy.locator('#manual-energy-heading')).toBeVisible();
      await expect(dialog.locator('label[for="manual-unit"], label[for="manual-energy"]')).toHaveCount(0);
      const controls = [
        dialog.getByLabel('Amount', { exact: true }),
        dialog.getByLabel('Amount basis'),
        dialog.getByLabel('Manual energy (optional)'),
        dialog.getByLabel('Manual energy unit'),
        dialog.getByRole('button', { name: 'Add item', exact: true }),
      ];
      const bounds = await Promise.all(controls.map((control) => control.boundingBox()));
      for (let index = 1; index < bounds.length; index++) {
        expect(Math.abs(bounds[index]!.y + bounds[index]!.height - bounds[0]!.y - bounds[0]!.height))
          .toBeLessThanOrEqual(1);
        expect(bounds[index]!.x).toBeGreaterThanOrEqual(bounds[index - 1]!.x + bounds[index - 1]!.width);
      }
      expect(bounds[0]!.width).toBeGreaterThanOrEqual(96);
      expect(Math.abs(bounds[2]!.width - bounds[0]!.width)).toBeLessThanOrEqual(1);
      const gap = (left: number) => bounds[left + 1]!.x - bounds[left]!.x - bounds[left]!.width;
      expect(gap(1)).toBeGreaterThanOrEqual(2 * gap(0));
      expect(gap(1)).toBeGreaterThanOrEqual(2 * gap(2));
      const contentRight = await dialog.getByLabel('Food type').boundingBox();
      expect(Math.abs(bounds[4]!.x + bounds[4]!.width - contentRight!.x - contentRight!.width))
        .toBeLessThanOrEqual(1);
      const headingTop = (await energy.locator('#manual-energy-heading').boundingBox())!.y;
      const amountLabelTop = (await dialog.locator('label[for="entry-amount"]').boundingBox())!.y;
      expect(Math.abs(headingTop - amountLabelTop)).toBeLessThanOrEqual(1);
      const fittedWidth = (select: typeof controls[number]) => select.evaluate((element) => {
        const clone = element.cloneNode(true) as HTMLSelectElement;
        clone.removeAttribute('id');
        Object.assign(clone.style, { position: 'absolute', visibility: 'hidden', width: 'max-content' });
        element.parentElement!.append(clone);
        const width = clone.getBoundingClientRect().width;
        clone.remove();
        return width;
      });
      expect(bounds[1]!.width).toBeGreaterThanOrEqual(await fittedWidth(controls[1]) - 1);
      expect(Math.abs(bounds[3]!.width - await fittedWidth(controls[3]))).toBeLessThanOrEqual(1);
    }
    await dialog.getByRole('combobox', { name: 'Ingredient', exact: true }).fill('Ingredient 101');
    await dialog.getByRole('option', { name: 'Ingredient 101', exact: true }).click();
    await dialog.getByLabel('Amount', { exact: true }).fill('2');
    await dialog.getByRole('button', { name: 'Add item', exact: true }).click();
    await expect(dialog.getByLabel('Amount', { exact: true })).toHaveValue('');
    await dialog.getByLabel('Food type').selectOption('recipe');
    await dialog.getByRole('combobox', { name: 'Recipe', exact: true }).fill('Recipe 101');
    await dialog.getByRole('option', { name: 'Recipe 101', exact: true }).click();
    await dialog.getByLabel('Recipe servings', { exact: true }).fill('3');
    await dialog.getByRole('button', { name: 'Add item', exact: true }).click();
    await expect(dialog.getByLabel('Recipe servings', { exact: true })).toHaveValue('');
    const entries = dialog.getByRole('list', { name: 'Meal entries' });
    const ingredientEntry = entries.getByRole('listitem').filter({ hasText: 'Ingredient 101' });
    const recipeEntry = entries.getByRole('listitem').filter({ hasText: 'Recipe 101' });
    if (viewport.width <= 700) {
      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        const ingredientDetails = ingredientEntry.locator('details');
        const recipeDetails = recipeEntry.locator('details');
        await expectAccordionChevron(ingredientDetails.locator('summary'), true);
        await expect(ingredientDetails).toHaveAttribute('open', '');
        await expect(recipeDetails).toHaveAttribute('open', '');
        await expect(ingredientDetails.getByText('2 g', { exact: true })).toBeVisible();
        await expect(recipeDetails.getByText('3 servings', { exact: true })).toBeVisible();
        const summaryBounds = await ingredientDetails.locator('summary').boundingBox();
        const quantityBounds = await ingredientDetails.getByText('2 g', { exact: true }).boundingBox();
        expect(quantityBounds!.y).toBeGreaterThanOrEqual(summaryBounds!.y + summaryBounds!.height);
        const remove = ingredientEntry.getByRole('button', { name: 'Remove Ingredient 101', exact: true });
        await expect(remove).toBeVisible();
        await expect(remove).toHaveClass(/btn-danger-secondary/);
        await expect(remove.locator('svg')).toBeVisible();
        const removeBounds = await remove.boundingBox();
        expect(removeBounds!.width).toBeGreaterThanOrEqual(44);
        expect(removeBounds!.height).toBeGreaterThanOrEqual(44);
        expect(removeBounds!.y).toBeGreaterThanOrEqual(summaryBounds!.y + summaryBounds!.height);
        await ingredientDetails.locator('summary').click();
        await expectAccordionChevron(ingredientDetails.locator('summary'), false);
        await expect(ingredientDetails).not.toHaveAttribute('open', '');
        await expect(ingredientDetails.getByText('2 g', { exact: true })).toBeHidden();
        await expect(remove).toBeHidden();
        await expect(ingredientDetails.locator('summary')).toBeVisible();
        await ingredientDetails.locator('summary').focus();
        await page.keyboard.press('Enter');
        await expect(ingredientDetails).toHaveAttribute('open', '');
      }
      await page.setViewportSize(viewport);
      await recipeEntry.locator('summary').click();
      await expect(recipeEntry.locator('details')).not.toHaveAttribute('open', '');
      await ingredientEntry.getByRole('button', { name: 'Remove Ingredient 101', exact: true }).click();
      await expect(recipeEntry.locator('details')).not.toHaveAttribute('open', '');
    } else {
      const remove = ingredientEntry.getByRole('button', { name: 'Remove', exact: true });
      await expect(remove).toHaveClass(/btn-danger-secondary/);
      await expect(remove).toBeVisible();
      const desktopIngredient = ingredientEntry.locator('.food-diary-entry-desktop');
      const desktopRecipe = recipeEntry.locator('.food-diary-entry-desktop');
      await expect(desktopIngredient.getByText('2 g', { exact: true })).toBeVisible();
      await expect(desktopRecipe.getByText('3 servings', { exact: true })).toBeVisible();
      const nameBounds = await desktopIngredient.getByText('Ingredient 101', { exact: true }).boundingBox();
      const quantityBounds = await desktopIngredient.getByText('2 g', { exact: true }).boundingBox();
      const removeBounds = await remove.boundingBox();
      expect(quantityBounds!.x).toBeGreaterThanOrEqual(nameBounds!.x + nameBounds!.width);
      expect(removeBounds!.x).toBeGreaterThanOrEqual(quantityBounds!.x + quantityBounds!.width);
      const rowBounds = await ingredientEntry.boundingBox();
      const nextRemoveBounds = await recipeEntry.getByRole('button', { name: 'Remove', exact: true })
        .boundingBox();
      expect(removeBounds!.y - rowBounds!.y).toBeGreaterThanOrEqual(6);
      expect((rowBounds!.y + rowBounds!.height) - (removeBounds!.y + removeBounds!.height))
        .toBeGreaterThanOrEqual(6);
      expect(nextRemoveBounds!.y - (removeBounds!.y + removeBounds!.height)).toBeGreaterThanOrEqual(12);
      await remove.click();
    }
    await expect(ingredientEntry).toHaveCount(0);
    await expect(recipeEntry).toBeVisible();
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    for (const kind of ['Ingredient', 'Recipe']) {
      const requests = lookupRequests.filter((request) => request.kind === kind);
      expect(new Set(requests.map((request) => request.page))).toEqual(new Set([1, 2]));
      for (const request of requests) {
        expect(request.pageSize).toBeGreaterThanOrEqual(1);
        expect(request.pageSize).toBeLessThanOrEqual(100);
      }
    }
    await expect(dialog.getByLabel('Manual energy (optional)')).toBeVisible();
    const bounds = await dialog.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.width).toBeLessThanOrEqual(viewport.width);
    expect(bounds!.height).toBeLessThanOrEqual(viewport.height);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.clock.setFixedTime(new Date('2026-12-06T01:42:00Z'));
    await trigger.click();
    await expect(dialog.getByLabel('Time', { exact: true })).toHaveValue('14:42');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    expect(saveRequests).toBe(0);

    await trigger.click();
    await dialog.getByLabel('Time', { exact: true }).fill('08:05');
    await dialog.getByLabel('Food type').selectOption('freeText');
    await dialog.getByLabel('Description', { exact: true }).fill('Snack');
    await dialog.getByRole('button', { name: 'Add item' }).click();
    await dialog.getByRole('button', { name: 'Add to diary' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page.getByRole('region', { name: 'Recorded meals' }).getByText('Snack')).toBeVisible();
    await expect(emptyMeals).toHaveCount(0);
    expect(meals[0].localTime).toBe('08:05');
    expect(saveRequests).toBe(1);
  });
}
