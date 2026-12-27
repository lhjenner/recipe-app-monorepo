import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

test('shows distinct card borders in both themes and layouts', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  await mockAuthApi(page, { hasSession: true });
  await page.route('**/api/meal-planner**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/preference')) {
      await route.fulfill({ json: { weekStart: 'saturday', version: 0 } });
      return;
    }
    await route.fulfill({ json: {
      from: '2026-12-19',
      to: '2026-12-25',
      days: Array.from({ length: 7 }, (_, index) => ({
        id: null, date: `2026-12-${19 + index}`, note: null, version: null, occurrences: [],
      })),
    } });
  });
  await page.goto('/meal-planner');
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(7);
  const today = cards.filter({ has: page.locator('time[datetime="2026-12-19"]') });
  const otherDay = cards.filter({ has: page.locator('time[datetime="2026-12-20"]') });
  const weekStart = page.getByLabel('Week starts on');
  const dinnerSection = today.getByRole('region', { name: 'Dinner' });
  const emptyDinner = dinnerSection.locator('.meal-planner-empty-dinner');
  const noDinner = emptyDinner.getByText('No dinner planned');
  const addDinner = emptyDinner.getByRole('button', { name: 'Add dinner recipe' });
  const noNote = today.locator('.meal-planner-note > .meal-planner-empty');
  const todayHeader = today.locator('.meal-planner-card-header');
  const otherHeader = otherDay.locator('.meal-planner-card-header');
  const dayHandle = today.getByRole('button', { name: 'Drag Saturday day' });

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await dayHandle.evaluate((element) => getComputedStyle(element, '::before').content)).toBe('"⋮⋮"');
    const handleBox = (await dayHandle.boundingBox())!;
    const headerBox = (await todayHeader.boundingBox())!;
    const weekdayBox = (await today.getByText('Saturday').boundingBox())!;
    expect(handleBox.width).toBe(44);
    expect(handleBox.height).toBeGreaterThanOrEqual(44);
    expect(handleBox.y).toBeGreaterThanOrEqual(headerBox.y);
    expect(handleBox.y + handleBox.height).toBeLessThanOrEqual(headerBox.y + headerBox.height);
    expect(handleBox.x + handleBox.width).toBeLessThanOrEqual(weekdayBox.x);
    const emptyDinnerBox = (await emptyDinner.boundingBox())!;
    const noDinnerBox = (await noDinner.boundingBox())!;
    const addDinnerBox = (await addDinner.boundingBox())!;
    await expect(noDinner).toHaveCSS('font-style', 'italic');
    await expect(noDinner).toHaveCSS('text-align', 'center');
    await expect(noNote).toHaveCSS('font-style', 'italic');
    await expect(noNote).toHaveCSS('text-align', 'center');
    expect(addDinnerBox.y).toBeGreaterThan(noDinnerBox.y);
    expect(addDinnerBox.x).toBeCloseTo(emptyDinnerBox.x, 0);
    expect(addDinnerBox.width).toBeCloseTo(emptyDinnerBox.width, 0);
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      await expect(otherDay).toHaveCSS('border-top-style', 'solid');
      await expect(otherDay).toHaveCSS('border-top-width', '1px');
      const inputBorder = await weekStart.evaluate((element) => getComputedStyle(element).borderTopColor);
      await expect(otherDay).toHaveCSS('border-top-color', inputBorder);
      await expect(today).toHaveCSS('border-top-width', '2px');
      const todayBorder = await today.evaluate((element) => getComputedStyle(element).borderTopColor);
      expect(todayBorder).not.toBe(inputBorder);
      const themeColors = await page.evaluate(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--color-on-primary)';
        probe.style.backgroundColor = 'var(--color-primary)';
        document.body.appendChild(probe);
        const style = getComputedStyle(probe);
        const colors = { background: style.backgroundColor, foreground: style.color };
        probe.remove();
        return colors;
      });
      await expect(todayHeader).toHaveCSS('background-color', themeColors.background);
      await expect(todayHeader).toHaveCSS('color', themeColors.foreground);
      const cardWidth = (await today.boundingBox())!.width;
      const headerWidth = (await todayHeader.boundingBox())!.width;
      expect(cardWidth - headerWidth).toBeLessThanOrEqual(4);
      await expect(todayHeader.locator('svg')).toBeVisible();
    }
  }

  await dayHandle.click();
  await expect(todayHeader).toHaveAttribute('aria-expanded', 'true');
  await today.getByText('Saturday').click();
  await expect(todayHeader).toHaveAttribute('aria-expanded', 'false');
  await expect(otherHeader).toHaveAttribute('aria-expanded', 'false');
  await todayHeader.focus();
  await page.keyboard.press('Enter');
  await expect(todayHeader).toHaveAttribute('aria-expanded', 'true');
  await expect(otherHeader).toHaveAttribute('aria-expanded', 'true');

  await page.setViewportSize({ width: 320, height: 900 });
  await today.getByText('Saturday').click();
  await expect(todayHeader).toHaveAttribute('aria-expanded', 'false');
  await expect(otherHeader).toHaveAttribute('aria-expanded', 'true');
  await todayHeader.focus();
  await page.keyboard.press('Space');
  await expect(todayHeader).toHaveAttribute('aria-expanded', 'true');

  const rangeControl = page.locator('.meal-planner-range-control');
  const bulkAdd = page.getByRole('button', { name: 'Add all to Grocery List' });
  const clearWeek = page.getByRole('button', { name: 'Clear week' });
  await page.setViewportSize({ width: 1280, height: 900 });
  const desktopRange = (await rangeControl.boundingBox())!;
  const desktopWeekStart = (await weekStart.boundingBox())!;
  const desktopBulkAdd = (await bulkAdd.boundingBox())!;
  const desktopClearWeek = (await clearWeek.boundingBox())!;
  expect(desktopRange.x + desktopRange.width).toBeLessThan(desktopWeekStart.x);
  expect(desktopWeekStart.x + desktopWeekStart.width).toBeLessThan(desktopBulkAdd.x);
  expect(desktopBulkAdd.x + desktopBulkAdd.width).toBeLessThan(desktopClearWeek.x);

  await page.setViewportSize({ width: 320, height: 900 });
  // Measure together so resize-induced scrolling cannot skew viewport coordinates.
  const mobile = await page.locator('.meal-planner-controls').evaluate((controls) => ({
    weekStartY: controls.querySelector('#week-start')!.getBoundingClientRect().y,
    bulkAddY: controls.querySelector('.meal-planner-bulk-add')!.getBoundingClientRect().y,
    clearWeekY: controls.querySelector('.meal-planner-clear-week')!.getBoundingClientRect().y,
    weekRangeY: controls.querySelector('#week-range')!.getBoundingClientRect().y,
  }));
  expect(mobile.weekStartY).toBe(mobile.clearWeekY);
  expect(mobile.bulkAddY).toBeGreaterThan(mobile.weekStartY);
  expect(mobile.weekRangeY).toBeGreaterThan(mobile.bulkAddY);
});
