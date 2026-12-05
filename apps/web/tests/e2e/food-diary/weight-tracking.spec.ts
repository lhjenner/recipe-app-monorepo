import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

const profileId = '019a0000-0000-7000-8000-000000000001';

test('edits and confirms deletion of a weight while showing average metadata', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });

  let weightKg: number | null = 80.1;
  let weightVersion: number | null = 3;
  let deleteRequests = 0;
  await page.route('**/api/diary-profiles**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/diary-profiles') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        json: {
          profiles: [{
            id: profileId,
            displayName: 'Sample Person',
            archivedAtUtc: null,
            version: 1,
          }],
        },
      });
      return;
    }

    if (url.pathname.includes('/days/')) {
      const date = url.pathname.split('/').at(-1)!;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        json: {
          profileId,
          date,
          weightKg,
          weightVersion,
          weightAverage: weightKg === null
            ? { averageKg: null, availableDays: 0, estimatedDays: 0 }
            : { averageKg: 78.65, availableDays: 4, estimatedDays: 2 },
          meals: [],
        },
      });
      return;
    }

    if (url.pathname.includes('/weights/')) {
      if (route.request().method() === 'PUT') {
        const requestBody = route.request().postDataJSON() as { weightKg: number };
        if (requestBody.weightKg === 80.12) {
          await route.fulfill({
            status: 400,
            contentType: 'application/problem+json',
            json: {
              title: 'One or more validation errors occurred.',
              errors: { weightKg: ['Weight may use at most one decimal place.'] },
            },
          });
          return;
        }
        weightKg = requestBody.weightKg;
        weightVersion = (weightVersion ?? 0) + 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          json: { id: '019a0000-0000-7000-8000-000000000002', date: url.pathname.split('/').at(-1), weightKg, version: weightVersion },
        });
        return;
      }

      if (route.request().method() === 'DELETE') {
        deleteRequests += 1;
        weightKg = null;
        weightVersion = null;
        await route.fulfill({ status: 204 });
        return;
      }
    }

    await route.continue();
  });

  await page.goto('/food-diary');
  await expect(page.getByRole('heading', { name: 'Food Diary' })).toBeVisible();
  await expect(page.getByRole('spinbutton', { name: 'Weight (kg)' })).toHaveValue('80.1');
  await expect(page.getByText(/^Actual measurement:/)).toHaveCount(0);
  await expect(page.getByText('Seven-day average: 78.7 kg (4 of 7 days, 2 estimated).')).toBeVisible();

  for (const width of [1280, 320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const weightSection = page.getByRole('region', { name: 'Actual weight' });
    await expect(weightSection.getByRole('heading', { name: 'Weight (kg)', exact: true }))
      .toBeVisible();
    await expect(weightSection.locator('label')).toHaveCount(0);
    const save = await page.getByRole('button', { name: 'Save weight' }).boundingBox();
    const remove = await page.getByRole('button', { name: 'Delete weight' }).boundingBox();
    expect(save).not.toBeNull();
    expect(remove).not.toBeNull();
    expect(Math.abs((save!.y + save!.height) - (remove!.y + remove!.height)))
      .toBeLessThanOrEqual(1);
    expect(remove!.x).toBeGreaterThanOrEqual(save!.x + save!.width);
    expect(remove!.x + remove!.width).toBeLessThanOrEqual(width);
    if (width <= 700) {
      expect(Math.abs(save!.y - remove!.y)).toBeLessThanOrEqual(1);
      const input = await page.getByRole('spinbutton', { name: 'Weight (kg)' }).boundingBox();
      expect(input).not.toBeNull();
      expect(input!.x + input!.width).toBeLessThanOrEqual(save!.x);
      expect(Math.abs((input!.y + input!.height) - (save!.y + save!.height)))
        .toBeLessThanOrEqual(1);
      for (const control of [
        page.getByRole('combobox', { name: 'Profile', exact: true }),
        page.getByRole('group', { name: 'Date navigation', exact: true }),
        page.getByRole('button', { name: 'Add Meal', exact: true }),
      ]) {
        const bounds = await control.boundingBox();
        expect(bounds).not.toBeNull();
        expect(Math.abs(input!.x - bounds!.x)).toBeLessThanOrEqual(1);
        expect(Math.abs((remove!.x + remove!.width) - (bounds!.x + bounds!.width)))
          .toBeLessThanOrEqual(1);
      }
      for (const name of ['Save weight', 'Delete weight']) {
        const button = page.getByRole('button', { name });
        await expect(button.locator('svg')).toBeVisible();
        await expect(button.getByText(name, { exact: true })).toBeHidden();
        const bounds = await button.boundingBox();
        expect(bounds!.width).toBeGreaterThanOrEqual(44);
        expect(bounds!.height).toBeGreaterThanOrEqual(44);
      }
    } else {
      for (const name of ['Save weight', 'Delete weight']) {
        const button = page.getByRole('button', { name });
        await expect(button.getByText(name, { exact: true })).toBeVisible();
        await expect(button.locator('svg')).toBeHidden();
      }
    }
  }

  await page.getByRole('spinbutton', { name: 'Weight (kg)' }).fill('80.12');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect(page.getByRole('alert')).toHaveText('Weight may use at most one decimal place.');
  await expect(page.getByRole('spinbutton', { name: 'Weight (kg)' })).toHaveValue('80.12');

  await page.getByRole('spinbutton', { name: 'Weight (kg)' }).fill('80.2');
  await page.getByRole('button', { name: 'Save weight' }).click();
  await expect.poll(() => weightKg).toBe(80.2);
  await expect(page.getByRole('spinbutton', { name: 'Weight (kg)' })).toHaveValue('80.2');
  await expect(page.getByText(/^Actual measurement:/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Delete weight' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete this weight record?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Delete weight' }).click();
  await expect(page.getByText('Seven-day average: unavailable (0 of 7 days).')).toBeVisible();
  expect(deleteRequests).toBe(1);
});
