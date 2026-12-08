import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

const profileId = '019a0000-0000-7000-8000-000000000001';

for (const width of [1280, 390, 320]) {
  test(`manages people in a shared modal at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await mockAuthApi(page, { hasSession: true });
    const profiles = [{
      id: profileId, displayName: 'sample person', archivedAtUtc: null as string | null, version: 1,
    }];
    await page.route('**/api/diary-profiles**', async (route) => {
      const url = new URL(route.request().url());
      const method = route.request().method();
      if (url.pathname.includes('/days/')) {
        await route.fulfill({ json: {
          profileId, date: url.pathname.split('/').at(-1), weightKg: null, weightVersion: null,
          weightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
          previousWeightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 }, meals: [],
        } });
      } else if (url.pathname === '/api/diary-profiles' && method === 'GET') {
        await route.fulfill({ json: { profiles } });
      } else if (url.pathname === '/api/diary-profiles' && method === 'POST') {
        const request = route.request().postDataJSON() as { displayName: string };
        const profile = {
          id: '019a0000-0000-7000-8000-000000000002',
          displayName: request.displayName, archivedAtUtc: null, version: 1,
        };
        profiles.push(profile);
        await route.fulfill({ status: 201, json: profile });
      } else {
        const profile = profiles.find((item) => url.pathname.includes(item.id));
        if (!profile) throw new Error(`Unexpected profile request: ${url.pathname}`);
        if (method === 'PUT') {
          const request = route.request().postDataJSON() as { displayName: string; version: number };
          expect(request.version).toBe(profile.version);
          profile.displayName = request.displayName;
          profile.version += 1;
          await route.fulfill({ json: profile });
        } else {
          profile.archivedAtUtc = url.pathname.endsWith('/archive')
            ? '2026-01-01T00:00:00Z' : null;
          await route.fulfill({ status: 204 });
        }
      }
    });

    await page.goto('/food-diary');
    const manage = page.getByRole('button', { name: 'Manage', exact: true });
    await expect(manage).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Manage people' })).toHaveCount(0);
    await expect(page.getByLabel('Add person', { exact: true })).toHaveCount(0);
    const profileField = page.getByRole('combobox', { name: 'Profile', exact: true });
    const fieldBounds = await page.locator('.food-diary-profile-input-row').boundingBox();
    const dropdownBounds = await profileField.boundingBox();
    const manageBounds = await manage.boundingBox();
    expect(manageBounds!.x).toBeGreaterThan(fieldBounds!.x);
    expect(manageBounds!.x + manageBounds!.width)
      .toBeLessThanOrEqual(fieldBounds!.x + fieldBounds!.width + 1);
    expect(Math.abs(manageBounds!.x + manageBounds!.width - dropdownBounds!.x - dropdownBounds!.width))
      .toBeLessThanOrEqual(1);

    await manage.click();
    const dialog = page.getByRole('dialog', { name: 'Manage people', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Add person', { exact: true })).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Archive', exact: true }))
      .toHaveClass(/btn-danger-secondary/);
    const bounds = await dialog.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(manage).toBeFocused();

    await manage.click();
    await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
    await expect(dialog.getByLabel('Person name', { exact: true })).toHaveValue('Sample Person');
    await dialog.getByLabel('Person name', { exact: true }).fill('renamed person');
    await dialog.getByRole('button', { name: 'Save name', exact: true }).click();
    await expect(dialog.getByText('Renamed Person', { exact: true })).toBeVisible();
    expect(profiles[0].displayName).toBe('Renamed Person');

    await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
    await expect(dialog.getByText('Renamed Person (Archived)', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(manage).toBeFocused();
    await expect(profileField).toBeDisabled();
    const disabledDropdown = await profileField.boundingBox();
    const manageAfterArchive = await manage.boundingBox();
    expect(Math.abs(manageAfterArchive!.x + manageAfterArchive!.width
      - disabledDropdown!.x - disabledDropdown!.width)).toBeLessThanOrEqual(1);
    await manage.click();
    const restore = dialog.getByRole('button', { name: 'Restore', exact: true });
    await expect(restore).not.toHaveClass(/btn-danger-secondary/);
    await restore.click();
    await expect(dialog.getByText('Renamed Person', { exact: true })).toBeVisible();
    await dialog.getByLabel('Add person', { exact: true }).fill('another person');
    await dialog.getByRole('button', { name: 'Add person', exact: true }).click();
    await expect(dialog.getByText('Another Person', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(profileField).toHaveValue(profiles[1].id);
  });
}

test('retains a failed people-management draft and prevents dismissal during saving', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  let releaseSave: () => void = () => { throw new Error('No pending save'); };
  const saveReleased = new Promise<void>((resolve) => { releaseSave = resolve; });
  await page.route('**/api/diary-profiles**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'POST') {
      await saveReleased;
      await route.fulfill({ status: 400, json: { detail: 'That person already exists.' } });
    } else if (url.pathname.includes('/days/')) {
      await route.fulfill({ json: {
        profileId, date: url.pathname.split('/').at(-1), weightKg: null, weightVersion: null,
        weightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
        previousWeightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 }, meals: [],
      } });
    } else {
      await route.fulfill({ json: { profiles: [{
        id: profileId, displayName: 'Sample Person', archivedAtUtc: null, version: 1,
      }] } });
    }
  });
  await page.goto('/food-diary');
  await page.getByRole('button', { name: 'Manage', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Manage people', exact: true });
  await dialog.getByLabel('Add person', { exact: true }).fill('sample person');
  await dialog.getByRole('button', { name: 'Add person', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  releaseSave();
  await expect(dialog.getByRole('alert')).toHaveText('That person already exists.');
  await expect(dialog.getByLabel('Add person', { exact: true })).toHaveValue('Sample Person');
  await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeEnabled();
});
