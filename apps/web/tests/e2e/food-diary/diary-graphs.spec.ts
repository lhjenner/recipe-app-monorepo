import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

const alexId = '019a0000-0000-7000-8000-000000000101';
const samId = '019a0000-0000-7000-8000-000000000102';

function dateOffset(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

test('opens profile-bound graphs on demand with separate modes, ranges, and accessible tables', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });

  const graphRequests: URL[] = [];
  let delayNextAlexGraph = false;
  let releaseAlexGraph = () => {};
  let markAlexGraphStarted = () => {};
  let markAlexGraphFinished = () => {};
  const heldAlexGraph = new Promise<void>((resolve) => { releaseAlexGraph = resolve; });
  const alexGraphStarted = new Promise<void>((resolve) => { markAlexGraphStarted = resolve; });
  const alexGraphFinished = new Promise<void>((resolve) => { markAlexGraphFinished = resolve; });
  await page.route('**/api/diary-profiles**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/diary-profiles') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        json: {
          profiles: [
            { id: alexId, displayName: 'Alex', archivedAtUtc: null, version: 1 },
            { id: samId, displayName: 'Sam', archivedAtUtc: null, version: 1 },
          ],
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
          profileId: alexId,
          date,
          weightKg: null,
          weightVersion: null,
          weightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
          previousWeightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
          meals: [],
        },
      });
      return;
    }

    if (url.pathname.endsWith('/graphs')) {
      graphRequests.push(url);
      const profileId = url.pathname.split('/')[3];
      const mode = url.searchParams.get('mode');
      const from = url.searchParams.get('from')!;
      const to = url.searchParams.get('to')!;
      const points = mode === 'weight'
        ? Array.from({ length: 7 }, (_, index) => ({
          date: dateOffset(to, index - 6),
          weightKg: [80, 79.5, 79.5, 79, 78, 77.5, 77][index],
          isEstimated: [false, true, true, false, false, true, false][index],
          averageKg: index === 6 ? 78.64285714285714 : null,
          averageDays: index + 1,
          estimatedDays: index === 6 ? 3 : 0,
          energyKcal: null,
          energyKj: null,
          completeness: null,
          hasEntries: false,
        }))
        : [
          {
            date: dateOffset(to, -3), weightKg: null, isEstimated: false, averageKg: null,
            averageDays: 0, estimatedDays: 0, energyKcal: 0, energyKj: 0,
            completeness: 'Complete', hasEntries: true,
          },
          {
            date: dateOffset(to, -1), weightKg: null, isEstimated: false, averageKg: null,
            averageDays: 0, estimatedDays: 0, energyKcal: 100, energyKj: 418.4,
            completeness: 'Partial', hasEntries: true,
          },
          {
            date: to, weightKg: null, isEstimated: false, averageKg: null,
            averageDays: 0, estimatedDays: 0, energyKcal: null, energyKj: null,
            completeness: 'Unknown', hasEntries: true,
          },
        ];
      const delay = profileId === alexId && delayNextAlexGraph;
      if (delay) {
        delayNextAlexGraph = false;
        markAlexGraphStarted();
        await heldAlexGraph;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        json: { profileId, mode, from, to, points },
      });
      if (delay) markAlexGraphFinished();
      return;
    }

    await route.continue();
  });

  await page.goto('/food-diary');
  await expect(page.getByRole('heading', { name: 'Food Diary' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const openButton = page.getByRole('button', { name: 'View Graph' });
  await openButton.click();
  const dialog = page.getByRole('dialog', { name: 'Alex graph' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Weight' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBeTruthy();
  await page.keyboard.press('Tab');
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBeTruthy();
  expect(graphRequests[0]?.searchParams.get('from'))
    .toBe(dateOffset(graphRequests[0]!.searchParams.get('to')!, -29));
  const weightTable = dialog.getByRole('table', { name: 'Weight graph data' });
  await expect(weightTable.locator('tbody tr')).toHaveCount(7);
  const finalWeight = weightTable.locator('tbody tr').last();
  await expect(finalWeight.locator('td').nth(2)).toHaveText('78.6 kg');
  await expect(finalWeight.locator('td').nth(3)).toHaveText('7 of 7 days; 3 estimated');

  await dialog.getByRole('button', { name: 'Energy' }).click();
  const energyTable = dialog.getByRole('table', { name: 'Energy graph data' });
  await expect(energyTable.locator('tbody tr')).toHaveCount(3);
  await expect(energyTable.getByText('0.0 kcal', { exact: true })).toBeVisible();
  await expect(energyTable.getByText('Partial', { exact: true })).toBeVisible();
  await expect(energyTable.getByText('Unknown', { exact: true })).toBeVisible();
  await expect(energyTable.getByText(dateOffset(graphRequests.at(-1)!.searchParams.get('to')!, -2)))
    .toHaveCount(0);
  await expect(dialog.getByText('7-day average')).toHaveCount(0);

  await dialog.getByLabel('Energy units').selectOption('kj');
  await expect(energyTable.getByText('418.4 kJ', { exact: true })).toBeVisible();
  await dialog.getByLabel('Energy units').selectOption('both');
  await expect(energyTable.getByText('100.0 kcal (418.4 kJ)', { exact: true })).toBeVisible();
  await expect(dialog.locator('.diary-graph-energy-line')).toHaveCount(2);
  await expect(dialog.locator('.diary-graph-energy-marker, .diary-graph-partial-marker'))
    .toHaveCount(2);
  await dialog.getByRole('button', { name: 'Last 7 days' }).click();
  await expect.poll(() => graphRequests.at(-1)?.searchParams.get('from'))
    .toBe(dateOffset(graphRequests.at(-1)!.searchParams.get('to')!, -6));

  await dialog.getByRole('button', { name: 'Custom range' }).click();
  const startDate = dialog.getByLabel('Start date');
  const endDate = dialog.getByLabel('End date');
  const endValue = await endDate.inputValue();
  await startDate.fill(dateOffset(endValue, 1));
  await dialog.getByRole('button', { name: 'Apply range' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Start date must be on or before end date.');
  await startDate.fill(dateOffset(endValue, -10));
  await dialog.getByRole('button', { name: 'Apply range' }).click();
  await expect.poll(() => graphRequests.at(-1)?.searchParams.get('from'))
    .toBe(dateOffset(endValue, -10));
  expect(graphRequests.at(-1)?.searchParams.get('to')).toBe(endValue);

  delayNextAlexGraph = true;
  await dialog.getByRole('button', { name: 'Last 90 days' }).click();
  await alexGraphStarted;
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(openButton).toBeFocused();
  await page.getByRole('combobox', { name: 'Profile' }).selectOption(samId);
  await page.getByRole('button', { name: 'View Graph' }).click();
  const samDialog = page.getByRole('dialog', { name: 'Sam graph' });
  await expect(samDialog).toBeVisible();
  expect(graphRequests.at(-1)?.pathname.split('/')[3]).toBe(samId);
  await expect(samDialog.getByRole('table', { name: 'Weight graph data' }).locator('tbody tr'))
    .toHaveCount(7);
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  releaseAlexGraph();
  await alexGraphFinished;
  await expect(samDialog).toBeVisible();
  expect(graphRequests.at(-1)?.pathname.split('/')[3]).toBe(samId);
});
