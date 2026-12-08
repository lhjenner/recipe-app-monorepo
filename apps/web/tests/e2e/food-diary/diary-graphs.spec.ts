import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

const alexId = '019a0000-0000-7000-8000-000000000101';
const samId = '019a0000-0000-7000-8000-000000000102';

function dateOffset(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

test('opens profile-bound graphs with responsive controls, a legend and accessible values', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });

  const graphRequests: URL[] = [];
  let holdNextGraph = false;
  let failNextGraph = false;
  let releaseGraph = () => {};
  let markGraphStarted = () => {};
  const heldGraph = new Promise<void>((resolve) => { releaseGraph = resolve; });
  const graphStarted = new Promise<void>((resolve) => { markGraphStarted = resolve; });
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
      if (failNextGraph) {
        failNextGraph = false;
        await route.fulfill({ status: 503, json: { detail: 'Graph temporarily unavailable.' } });
        return;
      }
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
      if (holdNextGraph) {
        holdNextGraph = false;
        markGraphStarted();
        await heldGraph;
      }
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
  for (const width of [320, 390, 701, 768, 1280, 1627]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator('.food-diary-profile-input-row')
      .getByRole('button', { name: 'View Graph' })).toHaveCount(width <= 700 ? 1 : 0);
    if (width <= 700) {
      await expect(openButton.locator('svg')).toBeVisible();
      await expect(openButton.getByText('View Graph')).toBeHidden();
    } else {
      await expect(openButton.getByText('View Graph')).toBeVisible();
    }
    const profileBounds = await page.getByRole('combobox', { name: 'Profile' }).boundingBox();
    const buttonBounds = await openButton.boundingBox();
    expect(profileBounds).not.toBeNull();
    expect(buttonBounds).not.toBeNull();
    if (width <= 700) {
      expect(buttonBounds!.width).toBeGreaterThanOrEqual(44);
      expect(buttonBounds!.height).toBeGreaterThanOrEqual(44);
      expect(buttonBounds!.x).toBeGreaterThanOrEqual(profileBounds!.x + profileBounds!.width);
      expect(Math.abs(buttonBounds!.y - profileBounds!.y)).toBeLessThanOrEqual(1);
    } else {
      const [create, edit, date] = await Promise.all([
        page.getByRole('button', { name: 'Create Meal' }),
        page.getByRole('button', { name: 'Edit Meals' }),
        page.getByLabel('Date', { exact: true }),
      ].map((locator) => locator.boundingBox()));
      expect(Math.abs(create!.y - edit!.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(create!.y - buttonBounds!.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(create!.width - edit!.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(create!.width - buttonBounds!.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(create!.x - profileBounds!.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(buttonBounds!.x + buttonBounds!.width - date!.x - date!.width))
        .toBeLessThanOrEqual(1);
      expect(create!.x + create!.width).toBeLessThanOrEqual(edit!.x);
      expect(edit!.x + edit!.width).toBeLessThanOrEqual(buttonBounds!.x);
    }
  }
  await openButton.click();
  const dialog = page.getByRole('dialog', { name: 'Alex graph' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Weight' })).toBeFocused();
  const close = dialog.getByRole('button', { name: 'Close' });
  await expect(close).toHaveClass(/btn-danger-secondary/);
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const headingBounds = await dialog.getByRole('heading', { name: 'Alex graph' }).boundingBox();
    const closeBounds = await close.boundingBox();
    expect(closeBounds!.x).toBeGreaterThanOrEqual(headingBounds!.x + headingBounds!.width);
    expect(Math.abs(closeBounds!.y + closeBounds!.height / 2
      - headingBounds!.y - headingBounds!.height / 2)).toBeLessThanOrEqual(1);
    if (width <= 700) {
      const modeBounds = await dialog.getByRole('button', { name: 'Weight' }).boundingBox();
      const rangeBounds = await dialog.getByRole('button', { name: 'Last 7 days' }).boundingBox();
      expect(Math.abs(modeBounds!.width - rangeBounds!.width)).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({ width: 1280, height: 844 });
  await expect(dialog.getByRole('button', { name: 'Weight' })).toHaveClass(/btn-primary/);
  await expect(dialog.getByRole('button', { name: 'Last 30 days' })).toHaveClass(/btn-primary/);
  expect(graphRequests[0]?.searchParams.get('from'))
    .toBe(dateOffset(graphRequests[0]!.searchParams.get('to')!, -29));
  await expect(dialog.getByRole('table', { name: 'Weight graph data' })).toHaveCount(0);
  const legend = dialog.getByRole('list', { name: 'Weight graph legend' });
  await expect(legend.getByText('Actual reading')).toBeVisible();
  await expect(legend.getByText('Estimated midpoint')).toBeVisible();
  await expect(legend.getByText('7-day average')).toBeVisible();
  await expect(dialog.locator('.diary-graph-svg .diary-graph-actual-marker')).toHaveCount(4);
  await expect(dialog.locator('.diary-graph-svg .diary-graph-estimated-marker')).toHaveCount(3);
  await expect(dialog.getByRole('list', { name: 'Weight graph values' }).getByText(
    /78\.6 kg.*7 of 7 days.*3 estimated/,
  )).toHaveCount(1);

  await dialog.getByRole('button', { name: 'Energy' }).click();
  await expect(dialog.getByRole('button', { name: 'Energy' })).toHaveClass(/btn-primary/);
  await expect(dialog.getByRole('button', { name: 'Weight' })).toHaveClass(/btn-secondary/);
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
  await expect(dialog.locator('.diary-graph-svg .diary-graph-energy-marker, .diary-graph-svg .diary-graph-partial-marker'))
    .toHaveCount(2);
  await dialog.getByRole('button', { name: 'Last 7 days' }).click();
  await expect(dialog.getByRole('button', { name: 'Last 7 days' })).toHaveClass(/btn-primary/);
  await expect(dialog.getByRole('button', { name: 'Last 30 days' })).toHaveClass(/btn-secondary/);
  await expect.poll(() => graphRequests.at(-1)?.searchParams.get('from'))
    .toBe(dateOffset(graphRequests.at(-1)!.searchParams.get('to')!, -6));

  await dialog.getByRole('button', { name: 'Custom range' }).click();
  const customPanel = dialog.locator('.diary-graph-custom-range-panel');
  await expect(customPanel).toBeAttached();
  const expansion = await customPanel.evaluate((element) => {
    const animation = element.getAnimations()[0];
    if (!animation?.effect) throw new Error('Expected an expand animation');
    const duration = animation.effect.getComputedTiming().duration;
    if (typeof duration !== 'number' || duration <= 0) throw new Error('Expected a timed animation');
    animation.pause();
    animation.currentTime = 0;
    const initialHeight = element.getBoundingClientRect().height;
    animation.currentTime = duration / 2;
    const halfwayHeight = element.getBoundingClientRect().height;
    animation.play();
    return { initialHeight, halfwayHeight };
  });
  expect(expansion.halfwayHeight).toBeGreaterThan(expansion.initialHeight);
  await customPanel.evaluate((element) => Promise.all(
    element.getAnimations().map((animation) => animation.finished),
  ));
  await expect(customPanel).toBeVisible();
  const startDate = dialog.getByLabel('Start date');
  const endDate = dialog.getByLabel('End date');
  const endValue = await endDate.inputValue();
  await startDate.fill(dateOffset(endValue, 1));
  await dialog.getByRole('button', { name: 'Apply range' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Start date must be on or before end date.');
  await expect(dialog.getByRole('button', { name: 'Last 7 days' })).toHaveClass(/btn-primary/);
  await expect(energyTable).toBeVisible();
  const requestsBeforeToggle = graphRequests.length;
  const customButton = dialog.getByRole('button', { name: 'Custom range' });
  await customButton.click();
  await expect(customButton).toHaveAttribute('aria-expanded', 'false');
  await expect(customPanel).toHaveCount(0);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Last 7 days' })).toHaveClass(/btn-primary/);
  expect(graphRequests.length).toBe(requestsBeforeToggle);
  await customButton.click();
  await expect(customButton).toHaveAttribute('aria-expanded', 'true');
  await expect(startDate).toHaveValue(dateOffset(endValue, 1));
  await customPanel.evaluate((element) => Promise.all(
    element.getAnimations().map((animation) => animation.finished),
  ));
  await startDate.fill(dateOffset(endValue, -10));
  await expect(energyTable).toBeVisible();
  const chartBounds = await dialog.locator('.diary-graph-svg').boundingBox();
  holdNextGraph = true;
  await dialog.getByRole('button', { name: 'Apply range' }).click();
  await graphStarted;
  await expect(customPanel).toHaveAttribute('inert', '');
  const animationResult = await customPanel.evaluate((element) => {
    const animation = element.getAnimations()[0];
    if (!animation?.effect) throw new Error('Expected a collapse animation');
    const duration = animation.effect.getComputedTiming().duration;
    if (typeof duration !== 'number' || duration <= 0) throw new Error('Expected a timed animation');
    animation.pause();
    animation.currentTime = 0;
    const initialHeight = element.getBoundingClientRect().height;
    const chart = element.closest('dialog')?.querySelector('.diary-graph-svg');
    const chartTop = chart?.getBoundingClientRect().top;
    animation.currentTime = duration / 2;
    const halfwayHeight = element.getBoundingClientRect().height;
    animation.play();
    return { initialHeight, halfwayHeight, chartTop };
  });
  expect(animationResult.chartTop).toBeDefined();
  expect(Math.abs(animationResult.chartTop! - chartBounds!.y)).toBeLessThanOrEqual(2);
  expect(animationResult.halfwayHeight).toBeGreaterThan(0);
  expect(animationResult.halfwayHeight).toBeLessThan(animationResult.initialHeight);
  await expect(dialog.getByRole('status')).toHaveText('Loading graph…');
  await expect(dialog.getByRole('table', { name: 'Energy graph data' })).toHaveCount(0);
  releaseGraph();
  await expect(energyTable).toBeVisible();
  await expect(startDate).toHaveCount(0);
  await expect(endDate).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Custom range' })).toHaveClass(/btn-primary/);
  await expect(dialog.getByRole('button', { name: 'Custom range' })).toBeFocused();
  await expect.poll(() => graphRequests.at(-1)?.searchParams.get('from'))
    .toBe(dateOffset(endValue, -10));
  expect(graphRequests.at(-1)?.searchParams.get('to')).toBe(endValue);
  await page.setViewportSize({ width: 320, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await dialog.getByRole('button', { name: 'Custom range' }).click();
  await expect(startDate).toHaveValue(dateOffset(endValue, -10));
  await expect(endDate).toHaveValue(endValue);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const [start, end, startLabel, endLabel, panel, apply] = await Promise.all([
      startDate, endDate, dialog.locator('label[for="diary-graph-start"]'),
      dialog.locator('label[for="diary-graph-end"]'), customPanel,
      dialog.getByRole('button', { name: 'Apply range' }),
    ].map((locator) => locator.boundingBox()));
    expect(Math.abs(start!.y - end!.y)).toBeLessThanOrEqual(1);
    expect(start!.x + start!.width).toBeLessThanOrEqual(end!.x);
    expect(startLabel!.y + startLabel!.height).toBeLessThanOrEqual(start!.y);
    expect(endLabel!.y + endLabel!.height).toBeLessThanOrEqual(end!.y);
    expect(start!.x).toBeGreaterThanOrEqual(panel!.x);
    expect(end!.x + end!.width).toBeLessThanOrEqual(panel!.x + panel!.width + 1);
    expect(Math.abs(apply!.x - end!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(apply!.width - end!.width)).toBeLessThanOrEqual(1);
    expect(apply!.y).toBeGreaterThanOrEqual(end!.y + end!.height);
    for (const input of [startDate, endDate]) {
      expect(await input.evaluate((element) => element.scrollWidth - element.clientWidth))
        .toBeLessThanOrEqual(1);
    }
    expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth))
      .toBeLessThanOrEqual(1);
  }
  const reducedDurations = await customPanel.evaluate((element) => {
    const opening = getComputedStyle(element).animationDuration;
    const probe = element.cloneNode(false) as HTMLElement;
    probe.classList.add('is-closing');
    element.parentElement!.appendChild(probe);
    const closing = getComputedStyle(probe).animationDuration;
    probe.remove();
    return [opening, closing];
  });
  for (const duration of reducedDurations) {
    expect(parseFloat(duration)).toBeLessThanOrEqual(0.001);
  }
  await startDate.fill(dateOffset(endValue, -11));
  const requestsBeforeClosing = graphRequests.length;
  await customButton.click();
  await expect(customPanel).toHaveCount(0);
  await expect(customButton).toHaveAttribute('aria-pressed', 'true');
  expect(graphRequests.length).toBe(requestsBeforeClosing);
  await customButton.click();
  await expect(startDate).toHaveValue(dateOffset(endValue, -11));
  failNextGraph = true;
  await dialog.getByRole('button', { name: 'Apply range' }).click();
  await expect(customPanel).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Custom range' })).toBeFocused();
  await expect(dialog.getByRole('alert')).toHaveText('Graph temporarily unavailable.');
  await expect(dialog.locator('.diary-graph-svg')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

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
  await expect(samDialog.locator('.diary-graph-svg .diary-graph-actual-marker')).toHaveCount(4);
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  releaseAlexGraph();
  await alexGraphFinished;
  await expect(samDialog).toBeVisible();
  expect(graphRequests.at(-1)?.pathname.split('/')[3]).toBe(samId);
});
