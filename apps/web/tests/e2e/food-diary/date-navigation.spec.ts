import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

test('shows day arrows only on mobile and navigates calendar days without passing today', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-06T00:00:00Z'));
  await mockAuthApi(page, { hasSession: true });
  const profileId = '019a0000-0000-7000-8000-000000000001';
  const requestedDates: string[] = [];
  await page.route('**/api/diary-profiles**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/diary-profiles') {
      await route.fulfill({ json: { profiles: [{
        id: profileId, displayName: 'Sample Person', archivedAtUtc: null, version: 1,
      }] } });
    } else if (url.pathname.includes('/days/')) {
      const date = url.pathname.split('/').at(-1)!;
      requestedDates.push(date);
      await route.fulfill({ json: {
        profileId, date, weightKg: null, weightVersion: null,
        weightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
        previousWeightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 }, meals: [],
      } });
    } else {
      await route.abort();
    }
  });
  await page.goto('/food-diary');
  const date = page.getByLabel('Date', { exact: true });
  await expect(date).toHaveValue('2026-12-06');
  const previous = page.getByRole('button', { name: 'Previous day', exact: true });
  const next = page.getByRole('button', { name: 'Next day', exact: true });

  for (const width of [1280, 320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    if (width > 700) {
      await expect(previous).toBeHidden();
      await expect(next).toBeHidden();
    } else {
      await expect(previous).toBeVisible();
      await expect(next).toBeVisible();
      await expect(next).toBeDisabled();
      const left = await previous.boundingBox();
      const input = await date.boundingBox();
      const right = await next.boundingBox();
      const profile = await page.getByRole('combobox', { name: 'Profile', exact: true }).boundingBox();
      expect(left!.x + left!.width).toBeLessThanOrEqual(input!.x);
      expect(input!.x + input!.width).toBeLessThanOrEqual(right!.x);
      expect(Math.abs(left!.y - right!.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(left!.x - profile!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs((right!.x + right!.width) - (profile!.x + profile!.width)))
        .toBeLessThanOrEqual(1);
    }
  }

  await previous.click();
  await expect(date).toHaveValue('2026-12-05');
  await expect.poll(() => requestedDates.at(-1)).toBe('2026-12-05');
  await expect(next).toBeEnabled();
  await next.click();
  await expect(date).toHaveValue('2026-12-06');
  await expect(next).toBeDisabled();
  await expect.poll(() => requestedDates.at(-1)).toBe('2026-12-06');

  await date.fill('2024-03-01');
  await previous.click();
  await expect(date).toHaveValue('2024-02-29');
  await next.click();
  await expect(date).toHaveValue('2024-03-01');
  await date.fill('2026-01-01');
  await previous.click();
  await expect(date).toHaveValue('2025-12-31');
  await next.click();
  await expect(date).toHaveValue('2026-01-01');
  await date.fill('2026-09-27');
  await next.click();
  await expect(date).toHaveValue('2026-09-28');
  await previous.click();
  await expect(date).toHaveValue('2026-09-27');
  await date.fill('');
  await expect(previous).toBeDisabled();
  await expect(next).toBeDisabled();
});
