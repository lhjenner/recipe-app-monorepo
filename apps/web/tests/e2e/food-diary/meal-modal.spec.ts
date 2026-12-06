import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

const profileId = '019a0000-0000-7000-8000-000000000001';

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test(`adds meals through a dismissible modal at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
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
      const items = Array.from({ length: 101 }, (_, index) => ({
        id: `019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
        name: `${kind} ${index + 1}`,
        ...(kind === 'Ingredient' ? {
          categoryName: null, excludeFromGroceryList: false, archived: false, stores: [],
        } : {}),
      }));
      await route.fulfill({ json: {
        items: items.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
        totalCount: items.length, page: pageNumber, pageSize,
      } });
    });

    await page.goto('/food-diary');
    const trigger = page.getByRole('button', { name: 'Add Meal', exact: true });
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
    await expect(dialog.getByLabel('Time', { exact: true })).toBeFocused();
    await expect(dialog.getByText(/Sample Person/)).toBeVisible();
    await expect(dialog.getByLabel('Food type')).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Ingredient', exact: true })).toBeVisible();
    await dialog.getByRole('combobox', { name: 'Ingredient', exact: true }).fill('Ingredient 101');
    await dialog.getByRole('option', { name: 'Ingredient 101', exact: true }).click();
    await dialog.getByLabel('Food type').selectOption('recipe');
    await dialog.getByRole('combobox', { name: 'Recipe', exact: true }).fill('Recipe 101');
    await dialog.getByRole('option', { name: 'Recipe 101', exact: true }).click();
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

    await trigger.click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    expect(saveRequests).toBe(0);

    await trigger.click();
    await dialog.getByLabel('Time', { exact: true }).fill('08:05');
    await dialog.getByLabel('Food type').selectOption('freeText');
    await dialog.getByLabel('Description', { exact: true }).fill('Snack');
    await dialog.getByRole('button', { name: 'Add item' }).click();
    await dialog.getByRole('button', { name: 'Save meal' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(page.getByRole('region', { name: 'Recorded meals' }).getByText('Snack')).toBeVisible();
    await expect(emptyMeals).toHaveCount(0);
    expect(meals[0].localTime).toBe('08:05');
    expect(saveRequests).toBe(1);
  });
}
