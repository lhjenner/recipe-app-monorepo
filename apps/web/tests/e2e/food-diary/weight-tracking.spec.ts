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
          previousWeightAverage: { averageKg: 79.05, availableDays: 3, estimatedDays: 1 },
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
  const currentAverage = page.getByRole('group', { name: '7-day average', exact: true });
  const previousAverage = page.getByRole('group', { name: 'Previous average', exact: true });
  await expect(currentAverage.getByText('78.7 kg', { exact: true })).toBeVisible();
  await expect(page.getByText(/\d+ of 7 days/)).toHaveCount(0);
  await expect(currentAverage.getByText('2 estimated')).toBeVisible();
  await expect(previousAverage.getByText('79.1 kg', { exact: true })).toBeVisible();
  await expect(previousAverage.getByText('1 estimated')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.evaluate(() => document.fonts.ready);
  const desktopTypography = await page.getByRole('heading', { name: 'Weight (kg)', exact: true })
    .evaluate((element) => {
      const style = getComputedStyle(element);
      return { size: style.fontSize, weight: style.fontWeight, family: style.fontFamily };
    });

  for (const width of [1280, 1627, 768, 320, 390]) {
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
    const averageBounds = await page.getByRole('group', { name: 'Weight averages', exact: true }).boundingBox();
    const inputBounds = await page.getByRole('spinbutton', { name: 'Weight (kg)' }).boundingBox();
    const currentBounds = await currentAverage.boundingBox();
    const previousBounds = await previousAverage.boundingBox();
    const headingBounds = await weightSection.getByRole('heading').boundingBox();
    expect(Math.abs(averageBounds!.x - (width <= 700 ? headingBounds!.x : inputBounds!.x)))
      .toBeLessThanOrEqual(1);
    expect(Math.abs((averageBounds!.x + averageBounds!.width) - (remove!.x + remove!.width)))
      .toBeLessThanOrEqual(1);
    expect(Math.abs(currentBounds!.y - previousBounds!.y)).toBeLessThanOrEqual(1);
    expect(previousBounds!.x).toBeGreaterThanOrEqual(currentBounds!.x + currentBounds!.width);
    if (width <= 700) {
      const date = await page.getByRole('group', { name: 'Date navigation', exact: true }).boundingBox();
      const heading = weightSection.getByRole('heading');
      expect(headingBounds!.y).toBeGreaterThan(date!.y + date!.height);
      const headingTypography = await heading.evaluate((element) => {
        const style = getComputedStyle(element);
        return { size: style.fontSize, weight: style.fontWeight, family: style.fontFamily };
      });
      expect(headingTypography).toEqual(desktopTypography);
      expect(Math.abs(save!.y - remove!.y)).toBeLessThanOrEqual(1);
      const input = await page.getByRole('spinbutton', { name: 'Weight (kg)' }).boundingBox();
      expect(input).not.toBeNull();
      expect(headingBounds!.x + headingBounds!.width).toBeLessThanOrEqual(input!.x);
      expect(input!.x + input!.width).toBeLessThanOrEqual(save!.x);
      const [previousDay, dateInput] = await Promise.all([
        page.getByRole('button', { name: 'Previous day', exact: true }), page.getByLabel('Date', { exact: true }),
      ].map((locator) => locator.boundingBox()));
      const dateGap = dateInput!.x - previousDay!.x - previousDay!.width;
      for (const gap of [
        input!.x - headingBounds!.x - headingBounds!.width,
        save!.x - input!.x - input!.width,
        remove!.x - save!.x - save!.width,
      ]) {
        expect(Math.abs(gap - dateGap)).toBeLessThanOrEqual(1);
      }
      for (const bounds of [input!, save!, remove!]) {
        expect(Math.abs(bounds.y + bounds.height / 2 - headingBounds!.y - headingBounds!.height / 2))
          .toBeLessThanOrEqual(1);
      }
      for (const control of [
        page.locator('.food-diary-profile-input-row'),
        page.getByRole('group', { name: 'Date navigation', exact: true }),
        page.getByRole('group', { name: 'Meal actions', exact: true }),
      ]) {
        const bounds = await control.boundingBox();
        expect(bounds).not.toBeNull();
        expect(Math.abs(headingBounds!.x - bounds!.x)).toBeLessThanOrEqual(1);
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
      const profile = await page.getByRole('combobox', { name: 'Profile', exact: true }).boundingBox();
      const date = await page.getByLabel('Date', { exact: true }).boundingBox();
      if (width >= 1000) {
        expect(Math.abs(profile!.y - inputBounds!.y)).toBeLessThanOrEqual(1);
        expect(Math.abs(date!.y - inputBounds!.y)).toBeLessThanOrEqual(1);
        expect(inputBounds!.x).toBeGreaterThanOrEqual(date!.x + date!.width);
      }
      expect(Math.abs(save!.y - inputBounds!.y)).toBeLessThanOrEqual(1);
      const labelTypography = await page.locator('label[for="diary-profile"]').evaluate((label) => {
        const style = getComputedStyle(label);
        return { size: style.fontSize, weight: style.fontWeight, family: style.fontFamily };
      });
      const headingTypography = await weightSection.getByRole('heading').evaluate((heading) => {
        const style = getComputedStyle(heading);
        return { size: style.fontSize, weight: style.fontWeight, family: style.fontFamily };
      });
      expect(headingTypography).toEqual(labelTypography);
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
  await expect(currentAverage.getByText('Unavailable', { exact: true })).toBeVisible();
  await expect(page.getByText(/\d+ of 7 days/)).toHaveCount(0);
  await expect(previousAverage.getByText('79.1 kg', { exact: true })).toBeVisible();
  expect(deleteRequests).toBe(1);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByRole('group', {
      name: width <= 700 ? 'Meal actions' : 'Diary actions',
    })).toBeVisible();
    const averages = await page.getByRole('group', { name: 'Weight averages', exact: true }).boundingBox();
    const input = await page.getByRole('spinbutton', { name: 'Weight (kg)' }).boundingBox();
    const save = await page.getByRole('button', { name: 'Save weight' }).boundingBox();
    const heading = await page.getByRole('heading', { name: 'Weight (kg)', exact: true }).boundingBox();
    expect(Math.abs(averages!.x - (width <= 700 ? heading!.x : input!.x))).toBeLessThanOrEqual(1);
    expect(Math.abs((averages!.x + averages!.width) - (save!.x + save!.width)))
      .toBeLessThanOrEqual(1);
    if (width <= 700) {
      expect(heading!.x + heading!.width).toBeLessThanOrEqual(input!.x);
      expect(Math.abs(save!.y + save!.height / 2 - heading!.y - heading!.height / 2))
        .toBeLessThanOrEqual(1);
    }
  }
});
