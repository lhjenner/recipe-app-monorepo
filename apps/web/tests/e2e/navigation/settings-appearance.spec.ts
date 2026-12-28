import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { mockRecipeApi } from '../support/mockRecipeApi.ts';

test.beforeEach(async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockRecipeApi(page);
});

test('saves appearance across navigation, reload, and the login screen', async ({ page }) => {
  await page.goto('/home');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');

  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog.getByLabel('Appearance')).toHaveValue('light');
  await dialog.getByLabel('Appearance').selectOption('dark');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.getByRole('link', { name: 'Recipe List' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' }).getByLabel('Appearance')).toHaveValue('dark');
  await page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('cancel discards a change and mobile settings restores focus', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/home');
  const settings = page.getByRole('button', { name: 'Settings' });
  await settings.click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Appearance').selectOption('dark');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(settings).toBeFocused();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
});

test('reports storage failure without claiming the choice was saved', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new Error('Storage unavailable'); };
  });
  await page.goto('/home');
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Appearance').selectOption('dark');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Could not save');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
});

test('reports an invalid saved value and lets the user replace it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('recipe-app.appearance', 'invalid'));
  await page.goto('/home');
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog.getByRole('alert')).toContainText('invalid');
  await expect(dialog.getByLabel('Appearance')).toHaveValue('light');
  await dialog.getByLabel('Appearance').selectOption('dark');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('recipe-app.appearance'))).toBe('dark');
});

test('updates another open tab and can switch back to light', async ({ page, context }) => {
  await page.goto('/home');
  const other = await context.newPage();
  await mockAuthApi(other, { hasSession: true });
  await other.goto('/home');

  await page.getByRole('button', { name: 'Settings' }).click();
  let dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Appearance').selectOption('dark');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.getByRole('button', { name: 'Settings' }).click();
  dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Appearance').selectOption('light');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('keeps header and settings controls readable in dark mode', async ({ page }) => {
  await page.goto('/home');
  await page.getByRole('button', { name: 'Settings' }).click();
  let dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Appearance').selectOption('dark');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  dialog = page.getByRole('dialog', { name: 'Settings' });

  const contrast = async (foreground: import('@playwright/test').Locator, background = foreground) => {
    const text = await foreground.evaluate((element) => getComputedStyle(element).color);
    const fill = await background.evaluate((element) => getComputedStyle(element).backgroundColor);
    const luminance = (color: string) => {
      const channels = color.match(/\d+/g)!.slice(0, 3).map((value) => {
        const channel = Number(value) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    };
    const values = [luminance(text), luminance(fill)].sort((a, b) => b - a);
    return (values[0] + 0.05) / (values[1] + 0.05);
  };

  expect(await contrast(page.getByRole('link', { name: 'Recipe App home' }), page.getByTestId('app-header'))).toBeGreaterThanOrEqual(4.5);
  expect(await contrast(dialog.getByRole('button', { name: 'Save' }))).toBeGreaterThanOrEqual(4.5);
  expect(await contrast(dialog.getByLabel('Appearance'))).toBeGreaterThanOrEqual(4.5);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('link', { name: 'Recipe List' }).click();
  expect(await contrast(page.getByRole('group', { name: 'Recipe view' }).getByRole('button', { name: 'List' }))).toBeGreaterThanOrEqual(4.5);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  expect(await contrast(page.getByRole('button', { name: 'Log in' }))).toBeGreaterThanOrEqual(4.5);
});
