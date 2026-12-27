import { expect, test, type Page } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';

const recipeId = '019a0000-0000-7000-8000-000000000001';
const recipe = {
  id: recipeId, name: 'Soup', sourceText: null, sourceUrl: null,
  servingsText: null, prepTimeText: null, cookTimeText: null,
  dateAddedAtUtc: '2026-10-25T00:00:00Z', version: 7, tags: [], steps: [{
    id: '019a0000-0000-7000-8000-000000000002',
    position: 0, instructions: 'Cook.', items: [],
  }],
};

async function setup(page: Page, initialPath: string) {
  const auth = await mockAuthApi(page, { hasSession: true });
  await page.route('**/api/ingredients?**', (route) => route.fulfill({
    json: { items: [], totalCount: 0, page: 1, pageSize: 100 },
  }));
  await page.route('**/api/recipes/authoring-options', (route) => route.fulfill({
    json: { tags: [], units: [], sources: [] },
  }));
  await page.route(`**/api/recipes/${recipeId}/edit`, (route) => route.fulfill({ json: recipe }));
  await page.goto(initialPath);
  await expect(page.getByLabel('Recipe name')).toBeVisible();
  return auth;
}

test('confirms clean navigation and Add Cancel returns home when opened from Edit', async ({ page }) => {
  await setup(page, `/recipes/${recipeId}/edit`);
  await page.getByRole('link', { name: 'Add Recipe' }).click();
  const leave = page.getByRole('dialog', { name: 'Leave recipe editor?' });
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(`/recipes/${recipeId}/edit`);

  await page.getByRole('link', { name: 'Add Recipe' }).click();
  await leave.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('dialog', { name: 'Leave recipe editor?' })
    .getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL('/home');
});

test('Add Cancel retains a non-Edit origin and its search parameters', async ({ page }) => {
  await page.route('**/api/recipes?**', (route) => route.fulfill({
    json: { items: [], totalCount: 0, page: 1, pageSize: 25 },
  }));
  await setup(page, '/recipes/new');
  await page.goto('/recipes?search=soup');
  await page.getByRole('main').getByRole('link', { name: 'Add Recipe' }).click();
  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('dialog', { name: 'Leave recipe editor?' })
    .getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL('/recipes?search=soup');
});

test('offers to keep editing or discard unsaved Recipe changes', async ({ page }) => {
  await setup(page, `/recipes/${recipeId}/edit`);
  await page.getByLabel('Recipe name').fill('Edited soup');
  await page.getByRole('link', { name: 'Add Recipe' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save changes before leaving?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button')).toHaveText(['Save changes', 'Cancel', 'Discard changes']);
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Recipe name')).toHaveValue('Edited Soup');
  await page.getByRole('link', { name: 'Add Recipe' }).click();
  await dialog.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
  expect(await page.evaluate((id) => sessionStorage.getItem(`recipe-authoring:${id}`), recipeId)).toBeNull();
});

test('lays out save, cancel and discard actions clearly on desktop and mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup(page, `/recipes/${recipeId}/edit`);
  await page.getByLabel('Recipe name').fill('Edited soup');
  await page.getByRole('link', { name: 'Add Recipe' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save changes before leaving?' });
  const buttons = dialog.getByRole('button');
  await expect(buttons).toHaveText(['Save changes', 'Cancel', 'Discard changes']);

  for (const width of [1280, 521, 520, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const dialogBox = await dialog.boundingBox();
    const boxes = await Promise.all((await buttons.all()).map((button) => button.boundingBox()));
    expect(dialogBox).not.toBeNull();
    expect(boxes.every((box) => box !== null)).toBe(true);
    const [save, cancel, discard] = boxes.map((box) => box!);
    for (const box of [save, cancel, discard]) {
      expect(box.height).toBeGreaterThanOrEqual(40);
      expect(box.x).toBeGreaterThanOrEqual(dialogBox!.x);
      expect(box.x + box.width).toBeLessThanOrEqual(dialogBox!.x + dialogBox!.width);
    }
    if (width > 520) {
      expect(cancel.y + cancel.height / 2).toBeCloseTo(save.y + save.height / 2, 1);
      expect(discard.y + discard.height / 2).toBeCloseTo(save.y + save.height / 2, 1);
      expect(cancel.x).toBeGreaterThanOrEqual(save.x + save.width);
      expect(discard.x).toBeGreaterThanOrEqual(cancel.x + cancel.width);
    } else {
      expect(cancel.y).toBeGreaterThanOrEqual(save.y + save.height);
      expect(discard.y).toBeGreaterThanOrEqual(cancel.y + cancel.height);
      expect(cancel.x).toBeCloseTo(save.x, 1);
      expect(discard.x).toBeCloseTo(save.x, 1);
      expect(cancel.width).toBeCloseTo(save.width, 1);
      expect(discard.width).toBeCloseTo(save.width, 1);
    }
  }
});

test('stays on Edit after a save failure and leaves only after a successful save', async ({ page }) => {
  let attempts = 0;
  await page.route(`**/api/recipes/${recipeId}`, async (route) => {
    attempts += 1;
    await route.fulfill(attempts === 1
      ? { status: 400, json: { title: 'Unable to save recipe' } }
      : { json: { ...recipe, name: 'Edited Soup', version: 8 } });
  });
  await setup(page, `/recipes/${recipeId}/edit`);
  await page.getByLabel('Recipe name').fill('Edited soup');
  await page.getByRole('link', { name: 'Add Recipe' }).click();
  await page.getByRole('dialog', { name: 'Save changes before leaving?' })
    .getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('alert')).toContainText('Unable to save recipe');
  await expect(page).toHaveURL(`/recipes/${recipeId}/edit`);
  await expect(page.getByLabel('Recipe name')).toHaveValue('Edited Soup');
  await page.getByRole('link', { name: 'Add Recipe' }).click();
  await page.getByRole('dialog', { name: 'Save changes before leaving?' })
    .getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
  expect(attempts).toBe(2);
});

test('preserves the editor on a 409 conflict and allows an explicit reload', async ({ page }) => {
  let reloadRequested = false;
  await page.route(`**/api/recipes/${recipeId}`, async (route) => {
    await route.fulfill({
      status: 409,
      json: {
        title: 'Recipe conflict',
        detail: 'This recipe was changed elsewhere.',
      },
    });
  });
  await setup(page, `/recipes/${recipeId}/edit`);
  await page.route(`**/api/recipes/${recipeId}/edit`, async (route) => {
    reloadRequested = true;
    await route.fulfill({ json: { ...recipe, name: 'Newer Soup', version: 8 } });
  });
  await page.getByLabel('Recipe name').fill('My unsaved soup');
  await page.getByRole('button', { name: 'Save and continue editing' }).click();
  await expect(page.getByRole('alert')).toContainText('This recipe was changed elsewhere.');
  await expect(page.getByLabel('Recipe name')).toHaveValue('My Unsaved Soup');
  await page.getByRole('button', { name: 'Reload latest' }).click();
  await expect.poll(() => reloadRequested).toBe(true);
  await expect(page.getByLabel('Recipe name')).toHaveValue('Newer Soup');
});

test('saving before leaving Add respects empty-step review and the original destination', async ({ page }) => {
  let request: { name: string; steps: unknown[] } | undefined;
  await page.route('**/api/recipes', async (route) => {
    request = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { ...recipe, name: 'New Soup', steps: [] } });
  });
  await setup(page, '/recipes/new');
  await page.getByLabel('Recipe name').fill('New soup');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('dialog', { name: 'Save changes before leaving?' })
    .getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Empty steps found' })).toBeVisible();
  await page.getByRole('button', { name: 'Save and remove empty Steps' }).click();
  await expect(page).toHaveURL('/home');
  expect(request).toMatchObject({ name: 'New Soup', steps: [] });
});

test('returning from empty-step review cancels the pending navigation', async ({ page }) => {
  await setup(page, '/recipes/new');
  await page.getByLabel('Recipe name').fill('New soup');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('dialog', { name: 'Save changes before leaving?' })
    .getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Return to editing' }).click();
  await expect(page).toHaveURL('/recipes/new');
  await expect(page.getByLabel('Recipe name')).toHaveValue('New Soup');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Save changes before leaving?' })).toBeVisible();
});

test('asks before signing out and does not end the session when navigation is cancelled', async ({ page }) => {
  const auth = await setup(page, `/recipes/${recipeId}/edit`);
  await page.getByLabel('Recipe name').fill('Edited soup');
  await page.getByRole('button', { name: 'Log out' }).click();
  const dialog = page.getByRole('dialog', { name: 'Save changes before leaving?' });
  await expect(dialog).toBeVisible();
  expect(auth.logoutRequestCount).toBe(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Recipe name')).toHaveValue('Edited Soup');
  await page.getByRole('button', { name: 'Log out' }).click();
  await dialog.getByRole('button', { name: 'Discard changes' }).click();
  await expect.poll(() => auth.logoutRequestCount).toBe(1);
  await expect(page).toHaveURL('/');
});

test('preserves the draft and navigation guard if sign-out fails', async ({ page }) => {
  const auth = await setup(page, `/recipes/${recipeId}/edit`);
  auth.setLogoutHandler(async (route) => {
    await route.fulfill({ status: 500, json: { title: 'Unable to log out' } });
    return false;
  });
  await page.getByLabel('Recipe name').fill('Edited soup');
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('dialog', { name: 'Save changes before leaving?' })
    .getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.getByText('The authentication service is unavailable. Please try again.')).toBeVisible();
  await expect(page.getByLabel('Recipe name')).toHaveValue('Edited Soup');
  await page.getByRole('link', { name: 'Add Recipe' }).click();
  await expect(page.getByRole('dialog', { name: 'Save changes before leaving?' })).toBeVisible();
});

test('saves Recipe changes before signing out', async ({ page }) => {
  let saved = false;
  await page.route(`**/api/recipes/${recipeId}`, async (route) => {
    saved = true;
    await route.fulfill({ json: { ...recipe, name: 'Edited Soup', version: 8 } });
  });
  const auth = await setup(page, `/recipes/${recipeId}/edit`);
  auth.setLogoutHandler(async (route) => {
    expect(saved).toBe(true);
    await route.fulfill({ status: 204 });
    return true;
  });
  await page.getByLabel('Recipe name').fill('Edited soup');
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByRole('dialog', { name: 'Save changes before leaving?' })
    .getByRole('button', { name: 'Save changes' }).click();
  await expect(page).toHaveURL('/');
  expect(auth.logoutRequestCount).toBe(1);
});
