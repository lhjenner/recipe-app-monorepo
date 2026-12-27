import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { expectAccordionChevron } from '../support/accordionAssertions.ts';
import { groceryList, mockGroceryApi, selectedStoreId } from '../support/mockGroceryApi.ts';
import { ingredient, mockIngredientApi, storeDefinitions, supermarkets } from '../support/mockIngredientListApi.ts';
import { mockRecipeApi, recipeId } from '../support/mockRecipeApi.ts';
import type {
  GroceryHistoryEvent,
  GroceryManualEntryCommand,
} from '../../../src/features/grocery-list/services/groceryListApi.ts';

test('Show completed uses the shared sliding toggle on mobile and desktop', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockRecipeApi(page);
  await mockGroceryApi(page);
  await page.route(/\/api\/grocery-list\?.*$/, (route) => route.fulfill({ json: groceryList }));

  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/recipes');
    const favourites = page.getByRole('checkbox', { name: 'Favourites only' });
    const getToggleStyle = (element: HTMLElement) => {
      const style = getComputedStyle(element);
      return {
        appearance: style.appearance,
        width: style.width,
        height: style.height,
        borderRadius: style.borderRadius,
        backgroundColor: style.backgroundColor,
      };
    };
    const uncheckedStyle = await favourites.evaluate(getToggleStyle);
    await favourites.check();
    const checkedStyle = await favourites.evaluate(getToggleStyle);

    await page.goto('/grocery-list');
    const toggle = page.getByRole('checkbox', { name: 'Show completed' });
    await expect(toggle).not.toBeChecked();
    expect(await toggle.evaluate(getToggleStyle)).toEqual(uncheckedStyle);
    await toggle.focus();
    await page.keyboard.press('Space');
    await expect(toggle).toBeChecked();
    await expect(toggle).toHaveAccessibleName('Show completed for:');
    expect(await toggle.evaluate(getToggleStyle)).toEqual(checkedStyle);
    const date = page.locator('input[type="date"]').and(page.getByLabel('Show completed for:', { exact: true }));
    await expect(date).toBeVisible();
    await page.keyboard.press('Space');
    await expect(toggle).not.toBeChecked();
    await expect(toggle).toHaveAccessibleName('Show completed');
    await expect(date).toHaveCount(0);
  }
});

test('completed date shares the toggle label and stays on the same row', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  const requests: string[] = [];
  await page.route(/\/api\/grocery-list\?.*$/, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: groceryList });
  });
  await page.goto('/grocery-list');
  const toggle = page.getByRole('checkbox', { name: /^Show completed/ });
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toHaveAccessibleName('Show completed');
  await expect(page.locator('input[type="date"]')).toHaveCount(0);
  await toggle.check();
  await expect(page.getByRole('checkbox', { name: 'Show completed for:', exact: true })).toBeChecked();
  const date = page.locator('input[type="date"]').and(page.getByLabel('Show completed for:', { exact: true }));
  const label = page.getByText('Show completed for:', { exact: true });
  await expect(date).toBeVisible();
  await expect(page.getByText('Completed on', { exact: true })).toHaveCount(0);
  for (const width of [320, 390, 700, 701, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const [toggleBox, labelBox, dateBox, controlsBox] = await Promise.all([
      toggle.boundingBox(), label.boundingBox(), date.boundingBox(), toggle.locator('..').locator('..').boundingBox(),
    ]);
    if (!toggleBox || !labelBox || !dateBox || !controlsBox) throw new Error('Completed controls must be visible');
    expect(dateBox.x - (labelBox.x + labelBox.width)).toBeGreaterThanOrEqual(4);
    expect(Math.max(toggleBox.y, labelBox.y, dateBox.y)).toBeLessThan(
      Math.min(toggleBox.y + toggleBox.height, labelBox.y + labelBox.height, dateBox.y + dateBox.height),
    );
    expect(dateBox.x + dateBox.width).toBeLessThanOrEqual(width);
    expect(dateBox.x + dateBox.width).toBeLessThanOrEqual(controlsBox.x + controlsBox.width);
  }
  await date.fill('2026-04-04');
  await expect.poll(() => requests.some((request) => {
    const params = new URL(request).searchParams;
    return params.get('includeCompleted') === 'true'
      && params.get('from') === '2026-04-04' && params.get('to') === '2026-04-04';
  })).toBe(true);
});

test('selected supermarket colors the mobile app background only on the Grocery List', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  const secondWoolworths = {
    ...storeDefinitions[2], id: '00000000-0000-7000-8000-000000000910', name: 'Another store',
  };
  const otherStore = {
    ...storeDefinitions[0], id: '00000000-0000-7000-8000-000000000911', name: 'Independent store',
  };
  await page.route('**/api/supermarkets', (route) => route.fulfill({
    json: [
      ...supermarkets.map((chain) => chain.code === 'woolworths'
        ? { ...chain, stores: [...chain.stores, secondWoolworths] }
        : chain),
      { id: '00000000-0000-7000-8000-000000000912', code: 'other', name: 'Other', stores: [otherStore] },
    ],
  }));
  await page.goto('/grocery-list');
  const shell = page.locator('.app-shell');
  const mainPage = page.getByRole('region', { name: 'Grocery List' });
  const store = page.getByLabel('Group for store');
  const colors = [
    { id: storeDefinitions[0].id, color: 'rgb(225, 26, 44)' },
    { id: storeDefinitions[1].id, color: 'rgb(255, 214, 0)' },
    { id: storeDefinitions[2].id, color: 'rgb(0, 80, 47)' },
    { id: secondWoolworths.id, color: 'rgb(0, 80, 47)' },
  ];
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    await store.selectOption('');
    const defaultColor = await shell.evaluate((element) => getComputedStyle(element).backgroundColor);
    const surfaceColor = await mainPage.evaluate((element) => getComputedStyle(element).backgroundColor);
    for (const { id, color } of colors) {
      await store.selectOption(id);
      await expect(shell).toHaveCSS('background-color', color);
      await expect(shell).toHaveCSS('background-image', 'none');
      await expect(mainPage).toHaveCSS('background-color', surfaceColor);
    }
    await page.setViewportSize({ width: 701, height: 844 });
    await expect(shell).toHaveCSS('background-color', defaultColor);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(shell).toHaveCSS('background-color', colors[3].color);
    await store.selectOption(otherStore.id);
    await expect(shell).toHaveCSS('background-color', defaultColor);
    await store.selectOption('');
    await expect(shell).toHaveCSS('background-color', defaultColor);
  }
  await store.selectOption(storeDefinitions[2].id);
  await page.reload();
  await expect(store).toHaveValue(storeDefinitions[2].id);
  await expect(shell).toHaveCSS('background-color', 'rgb(0, 80, 47)');
  await page.getByRole('button', { name: 'Grocery List actions' }).click();
  await page.getByRole('link', { name: 'Purchase history' }).click();
  await expect(page.getByRole('heading', { name: 'Purchase History' })).toBeVisible();
  await expect(shell).not.toHaveCSS('background-color', 'rgb(0, 80, 47)');
});

test('mobile grocery actions share the recipe menu pattern and preserve actions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAuthApi(page, { hasSession: true });
  await mockRecipeApi(page);
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  await page.goto('/grocery-list');

  const trigger = page.getByRole('button', { name: 'Grocery List actions' });
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Add items', exact: true })).toHaveCount(0);
  await trigger.click();
  const actions = page.getByRole('group', { name: 'Grocery List actions' });
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await expect(actions.locator('a, button')).toHaveText([
    'Add items', 'Common items', 'Pending items', 'Purchase history', 'Clear outstanding list',
  ]);
  await expect(actions.getByRole('link', { name: 'Purchase history' })).toHaveAttribute('href', '/grocery-list/history');
  const clearColors: string[] = [];
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    const clearColor = await actions.getByRole('button', { name: 'Clear outstanding list' })
      .evaluate((element) => getComputedStyle(element).color);
    clearColors.push(clearColor);
    const dangerColor = await page.evaluate(() => {
      const element = document.createElement('span');
      element.style.color = 'var(--color-danger)';
      document.body.appendChild(element);
      const color = getComputedStyle(element).color;
      element.remove();
      return color;
    });
    expect(clearColor).toBe(dangerColor);
  }
  await page.keyboard.press('Escape');
  await expect(actions).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('heading', { name: 'Grocery List' }).click();
  await expect(actions).toHaveCount(0);

  await trigger.click();
  await actions.getByRole('button', { name: 'Add items' }).click();
  const addDialog = page.getByRole('dialog', { name: 'Add items to Grocery List' });
  await expect(addDialog).toBeVisible();
  await addDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await actions.getByRole('button', { name: 'Common items' }).click();
  const commonDialog = page.getByRole('dialog', { name: 'Common Items' });
  await expect(commonDialog).toBeVisible();
  await commonDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await actions.getByRole('button', { name: 'Pending items' }).click();
  const pendingDialog = page.getByRole('dialog', { name: 'Pending Items' });
  await expect(pendingDialog).toBeVisible();
  await pendingDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await actions.getByRole('button', { name: 'Clear outstanding list' }).click();
  const clearDialog = page.getByRole('dialog', { name: 'Clear outstanding grocery list?' });
  await expect(clearDialog).toBeVisible();
  await expect(clearDialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await clearDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await actions.getByRole('link', { name: 'Purchase history' }).click();
  await expect(page.getByRole('heading', { name: 'Purchase History' })).toBeVisible();
  await page.goto(`/recipes/${recipeId}`);
  await page.getByRole('button', { name: 'Recipe actions' }).click();
  for (const [index, theme] of ['light', 'dark'].entries()) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    await expect(page.getByRole('button', { name: 'Archive', exact: true })).toHaveCSS('color', clearColors[index]);
  }
});

test('grocery actions switch at the mobile breakpoint and fit narrow screens', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await page.goto('/grocery-list');
  for (const width of [320, 390, 700, 701, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const trigger = page.getByRole('button', { name: 'Grocery List actions' });
    if (width <= 700) {
      await expect(trigger).toBeVisible();
      await trigger.click();
      const actions = page.getByRole('group', { name: 'Grocery List actions' });
      const box = await actions.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      await trigger.click();
    } else {
      await expect(trigger).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Add items', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Common items' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Purchase history' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Clear outstanding list' })).toBeVisible();
    }
  }
});

test('mobile grocery actions hide clear when there are no outstanding items', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await page.route('**/api/grocery-list', (route) =>
    route.fulfill({ json: { ...groceryList, items: [] } }));
  await page.goto('/grocery-list');
  await expect(page.getByText('There are no outstanding grocery items.')).toBeVisible();
  await page.getByRole('button', { name: 'Grocery List actions' }).click();
  await expect(page.getByRole('button', { name: 'Add items', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Clear outstanding list' })).toHaveCount(0);
});

test('mobile grocery actions disable adding until the list loads', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  let releaseList = () => {};
  const listReady = new Promise<void>((resolve) => { releaseList = resolve; });
  await page.route('**/api/grocery-list', async (route) => {
    await listReady;
    await route.fulfill({ json: groceryList });
  });
  await page.goto('/grocery-list');
  await page.getByRole('button', { name: 'Grocery List actions' }).click();
  const add = page.getByRole('button', { name: 'Add items', exact: true });
  await expect(add).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Common items' })).toBeEnabled();
  releaseList();
  await expect(add).toBeEnabled();
});

test('orders departments for shopping on mobile and desktop', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  const aisleItems = ['1', '11', '2'].map((number, index) => ({
    ...groceryList.items[3],
    id: `00000000-0000-7000-8000-00000000031${index}`,
    name: `item ${number}`,
    adHocDepartmentName: `Aisle ${number}`,
  }));
  await page.route('**/api/grocery-list', (route) =>
    route.fulfill({ json: { ...groceryList, items: [...groceryList.items, ...aisleItems] } }));
  await page.goto('/grocery-list');
  await page.getByLabel('Group for store').selectOption(selectedStoreId);

  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByRole('button', {
      name: /^(Produce|Aisle \d+|Pantry|Uncategorised|Not stocked here)$/,
    })).toHaveText(['Produce', 'Aisle 1', 'Aisle 2', 'Aisle 11', 'Pantry', 'Uncategorised', 'Not stocked here']);
  }
});

test('desktop floating actions follow the Add items button and open grocery dialogs', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 700 });
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  const items = Array.from({ length: 30 }, (_, index) => ({
    ...groceryList.items[0],
    id: `00000000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
    name: `item ${index + 1}`,
  }));
  await page.route('**/api/grocery-list', (route) =>
    route.fulfill({ json: { ...groceryList, items } }));
  await page.goto('/grocery-list');

  const floating = page.getByRole('button', { name: 'Quick add grocery items' });
  const headerAdd = page.getByRole('button', { name: 'Add items', exact: true });
  await expect(headerAdd).toBeVisible();
  await expect(floating).toHaveCount(0);
  await headerAdd.evaluate((button) => {
    const header = document.querySelector('.app-header');
    if (!header) throw new Error('App header must be present');
    window.scrollBy(0, button.getBoundingClientRect().bottom - header.getBoundingClientRect().bottom + 5);
  });
  await expect(floating).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(floating).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(floating).toBeVisible();
  const box = await floating.boundingBox();
  if (!box) throw new Error('Floating button must be visible');
  expect(box.width).toBe(box.height);
  expect(box.x + box.width).toBeGreaterThan(1200);
  expect(box.y + box.height).toBeGreaterThan(620);
  await expect(floating).toHaveClass(/btn-primary/);
  await expect(floating).toHaveCSS('border-radius', '50%');

  await floating.focus();
  await floating.press('Enter');
  const options = page.getByRole('group', { name: 'Quick add grocery items' });
  await expect(options.getByRole('button')).toHaveText(['Add items', 'Common items', 'Pending items']);
  await expect(floating).toHaveAttribute('aria-expanded', 'true');
  const optionsBox = await options.boundingBox();
  if (!optionsBox) throw new Error('Floating options must be visible');
  expect(optionsBox.y + optionsBox.height).toBeLessThan(box.y);
  await page.keyboard.press('Tab');
  await expect(options.getByRole('button', { name: 'Add items', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(options).toHaveCount(0);
  await expect(floating).toBeFocused();
  await floating.click();
  await page.mouse.click(10, 350);
  await expect(options).toHaveCount(0);

  for (const [action, dialogName] of [
    ['Add items', 'Add items to Grocery List'],
    ['Common items', 'Common Items'],
    ['Pending items', 'Pending Items'],
  ] as const) {
    await floating.click();
    await options.getByRole('button', { name: action, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: dialogName });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(floating).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(floating).toHaveCount(0);
  await expect(headerAdd).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(floating).toBeVisible();
  await floating.click();
  await options.getByRole('button', { name: 'Common items', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 700 });
  await page.getByRole('dialog', { name: 'Common Items' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(floating).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(floating).toBeVisible();
});

test('mobile floating actions stay visible and return focus after opening dialogs', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  const items = Array.from({ length: 20 }, (_, index) => ({
    ...groceryList.items[0],
    id: `00000000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
    name: `item ${index + 1}`,
  }));
  await page.route('**/api/grocery-list', (route) =>
    route.fulfill({ json: { ...groceryList, items } }));
  await page.goto('/grocery-list');

  const floating = page.getByRole('button', { name: 'Quick add grocery items' });
  const options = page.getByRole('group', { name: 'Quick add grocery items' });
  for (const width of [320, 390, 700]) {
    await page.setViewportSize({ width, height: 700 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(floating).toBeVisible();
    const box = await floating.boundingBox();
    if (!box) throw new Error('Floating button must be visible');
    expect(box.width).toBe(box.height);
    expect(width - box.x - box.width).toBeLessThanOrEqual(24);
    expect(700 - box.y - box.height).toBeLessThanOrEqual(24);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(floating).toBeVisible();
    const lastRemove = page.getByRole('button', { name: 'Remove item 9 from Grocery List' });
    const lastBox = await lastRemove.boundingBox();
    if (!lastBox) throw new Error('Last item action must be visible');
    expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(box.y);
  }
  for (const [action, dialogName] of [
    ['Add items', 'Add items to Grocery List'],
    ['Common items', 'Common Items'],
    ['Pending items', 'Pending Items'],
  ] as const) {
    await floating.click();
    await expect(options.getByRole('button')).toHaveText(['Add items', 'Common items', 'Pending items']);
    await options.getByRole('button', { name: action, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: dialogName });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(floating).toBeFocused();
  }
});

test('floating Add items stays disabled if the grocery list fails to load', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 320 });
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await page.route('**/api/grocery-list', (route) =>
    route.fulfill({ status: 503, json: { title: 'Unavailable' } }));
  await page.goto('/grocery-list');
  await expect(page.getByRole('button', { name: 'Retry grocery list' })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const floating = page.getByRole('button', { name: 'Quick add grocery items' });
  await expect(floating).toBeVisible();
  await floating.click();
  const options = page.getByRole('group', { name: 'Quick add grocery items' });
  await expect(options.getByRole('button', { name: 'Add items', exact: true })).toBeDisabled();
  await expect(options.getByRole('button', { name: 'Common items', exact: true })).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 700 });
  await expect(floating).toBeVisible();
  if (await floating.getAttribute('aria-expanded') === 'false') await floating.click();
  await expect(options.getByRole('button', { name: 'Add items', exact: true })).toBeDisabled();
  await expect(options.getByRole('button', { name: 'Common items', exact: true })).toBeEnabled();
});

test('grocery dialogs restore focus to the current layout after resizing', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  await page.goto('/grocery-list');
  for (const [action, dialogName, fromWidth, toWidth] of [
    ['Add items', 'Add items to Grocery List', 1280, 390],
    ['Add items', 'Add items to Grocery List', 390, 1280],
    ['Common items', 'Common Items', 390, 1280],
    ['Common items', 'Common Items', 1280, 390],
  ] as const) {
    await page.setViewportSize({ width: fromWidth, height: 844 });
    if (fromWidth <= 700) await page.getByRole('button', { name: 'Grocery List actions' }).click();
    await page.getByRole('button', { name: action, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: dialogName });
    await expect(dialog).toBeVisible();
    await page.setViewportSize({ width: toWidth, height: 844 });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    const returnTarget = toWidth <= 700 ? 'Grocery List actions' : action;
    await expect(page.getByRole('button', { name: returnTarget, exact: true })).toBeFocused();
  }
});

test('requires confirmation before removing an item and allows cancellation with Escape', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  let removals = 0;
  await page.route('**/api/grocery-list/items/*', async (route) => {
    expect(route.request().method()).toBe('DELETE');
    removals++;
    await route.fulfill({ status: 204 });
  });
  await page.goto('/grocery-list');
  const remove = page.getByRole('button', { name: 'Remove green apples from Grocery List' });
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Remove grocery item?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button')).toHaveText(['Remove item', 'Cancel']);
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
  expect(removals).toBe(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(removals).toBe(0);
  await expect(remove).toBeFocused();
  await remove.click();
  await dialog.getByRole('button', { name: 'Remove item', exact: true }).click();
  await expect.poll(() => removals).toBe(1);
});

for (const width of [390, 1280]) {
test(`records a whole-line purchase without confirmation and reverses it at ${width}px`, async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  const list = structuredClone(groceryList);
  list.items[1].storeMappings.push({
    storeId: '00000000-0000-7000-8000-000000000999',
    state: 'unmapped',
    departmentId: null,
    departmentName: null,
  });
  const historyEvents: GroceryHistoryEvent[] = [];
  let purchaseId = '';
  await page.route('**/api/grocery-list', (route) => {
    const response = structuredClone(list);
    response.items = response.items.filter((item) => item.state === 'outstanding');
    if (response.version > 1) response.items.find((item) => item.id === list.items[1].id)?.storeMappings.reverse();
    return route.fulfill({ json: response });
  });
  await page.route('**/api/grocery-list/purchase-history**', (route) => route.fulfill({
    json: { items: historyEvents, totalCount: historyEvents.length, page: 1, pageSize: 25 },
  }));
  await page.route('**/api/grocery-list/items/*/purchases', async (route) => {
    expect(route.request().method()).toBe('POST');
    const request = route.request().postDataJSON() as {
      expectedListVersion: number;
      expectedOutstandingQuantity: number;
      purchaseUnit: string;
      storeId: string | null;
    };
    expect(request).toMatchObject({
      expectedListVersion: 1,
      expectedOutstandingQuantity: 2,
      purchaseUnit: 'item',
      storeId: null,
    });
    purchaseId = '00000000-0000-7000-8000-000000000501';
    historyEvents.push({
      id: purchaseId,
      groceryItemId: list.items[0].id,
      kind: 'purchase',
      quantity: 2,
      purchaseUnit: 'item',
      occurredAtUtc: new Date().toISOString(),
      itemNameSnapshot: 'green apples',
      noteSnapshot: null,
      storeId: null,
      storeName: null,
      origin: 'manual',
      reversesEventId: null,
      isReversed: false,
    });
    list.version = 2;
    list.completedItemCount = 1;
    list.items[0].state = 'completed';
    list.items[0].outstandingPurchaseQuantity = 0;
    await route.fulfill({
      json: {
        commandId: '00000000-0000-7000-8000-000000000502',
        resultListVersion: 2,
        resultIds: [purchaseId],
      },
    });
  });
  await page.route('**/api/grocery-list/purchase-history/*/reverse', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().url()).toContain(purchaseId);
    historyEvents[0].isReversed = true;
    historyEvents.push({
      id: '00000000-0000-7000-8000-000000000504',
      groceryItemId: list.items[0].id,
      kind: 'reversal',
      quantity: 2,
      purchaseUnit: 'item',
      occurredAtUtc: new Date().toISOString(),
      itemNameSnapshot: 'green apples',
      noteSnapshot: null,
      storeId: null,
      storeName: null,
      origin: 'manual',
      reversesEventId: purchaseId,
      isReversed: false,
    });
    list.version = 3;
    list.completedItemCount = 0;
    list.items[0].state = 'outstanding';
    list.items[0].outstandingPurchaseQuantity = 2;
    await route.fulfill({
      json: {
        commandId: '00000000-0000-7000-8000-000000000503',
        resultListVersion: 3,
        resultIds: ['00000000-0000-7000-8000-000000000504'],
      },
    });
  });

  await page.setViewportSize({ width, height: 844 });
  await page.goto('/grocery-list');
  const itemRow = width > 700
    ? page.getByRole('row', { name: /Green Apples/ })
    : page.locator('.grocery-item-card').filter({ has: page.getByRole('heading', { name: 'Green Apples' }) });
  await itemRow.getByRole('button', { name: 'Mark purchased' }).click();
  await expect(page.getByRole('dialog', { name: 'Mark item purchased?' })).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Purchased: Green Apples' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo purchase of Green Apples' })).toBeEnabled();
  await expect(itemRow).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Grocery list updated.' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo purchase of Green Apples' }).click();
  await expect(page.getByRole('dialog', { name: 'Undo purchase?' })).toHaveCount(0);
  await expect(page.getByText('Purchase undone.', { exact: true })).toBeVisible();
  await expect(itemRow).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Grocery list updated.' })).toHaveCount(0);
  if (width <= 700) await page.getByRole('button', { name: 'Grocery List actions' }).click();
  await page.getByRole('link', { name: 'Purchase history' }).click();
  const history = width > 700
    ? page.getByRole('table', { name: 'Purchase history' })
    : page.getByRole('list', { name: 'Purchase history' });
  await expect(history.getByText('Purchase reversed')).toBeVisible();
  await expect(history.getByText('Purchase undone')).toBeVisible();
});
}

test('stacks purchase snackbars on mobile and undoes the selected purchase', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await page.clock.install({ time: new Date('2026-04-05T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-04-05T00:00:01Z'));
  await page.setViewportSize({ width: 320, height: 844 });
  const list = structuredClone(groceryList);
  list.items[1].name = 'extraordinarilylongunbrokeningredientnameforpurchases';
  const eventIds: string[] = [];
  let undoneId = '';
  await page.route('**/api/grocery-list', (route) => route.fulfill({ json: list }));
  await page.route('**/api/grocery-list/items/*/purchases', async (route) => {
    const itemId = new URL(route.request().url()).pathname.split('/').at(-2);
    const item = list.items.find((candidate) => candidate.id === itemId);
    if (!item) throw new Error('Unknown purchase item.');
    const eventId = `00000000-0000-7000-8000-00000000050${eventIds.length + 1}`;
    eventIds.push(eventId);
    item.state = 'completed';
    item.outstandingPurchaseQuantity = 0;
    list.version += 1;
    list.completedItemCount += 1;
    await route.fulfill({ json: {
      commandId: '00000000-0000-7000-8000-000000000511',
      resultListVersion: list.version,
      resultIds: [eventId],
    } });
  });
  await page.route('**/api/grocery-list/purchase-history/*/reverse', async (route) => {
    undoneId = new URL(route.request().url()).pathname.split('/').at(-2) ?? '';
    list.version += 1;
    list.completedItemCount -= 1;
    list.items[0].state = 'outstanding';
    list.items[0].outstandingPurchaseQuantity = 2;
    await route.fulfill({ json: {
      commandId: '00000000-0000-7000-8000-000000000512',
      resultListVersion: list.version,
      resultIds: ['00000000-0000-7000-8000-000000000513'],
    } });
  });
  await page.goto('/grocery-list');
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Green Apples' }) })
    .getByRole('button', { name: 'Mark purchased' }).click();
  const first = page.getByRole('status').filter({ hasText: 'Purchased: Green Apples' }).locator('..');
  await expect(first).toBeVisible();
  await page.clock.fastForward(1_000);
  const longName = 'Extraordinarilylongunbrokeningredientnameforpurchases';
  await page.getByRole('article').filter({ has: page.getByRole('heading', { name: longName }) })
    .getByRole('button', { name: 'Mark purchased' }).click();
  const second = page.getByRole('status').filter({ hasText: `Purchased: ${longName}` }).locator('..');
  await expect(second).toBeVisible();
  const undo = second.getByRole('button', { name: `Undo purchase of ${longName}` });
  await expect(undo).toBeEnabled();
  const [firstBox, secondBox, textBox, undoBox] = await Promise.all([
    first.boundingBox(), second.boundingBox(), second.getByRole('status').boundingBox(), undo.boundingBox(),
  ]);
  expect(firstBox).not.toBeNull();
  expect(secondBox).not.toBeNull();
  expect(textBox).not.toBeNull();
  expect(undoBox).not.toBeNull();
  expect(secondBox!.y + secondBox!.height).toBeLessThanOrEqual(firstBox!.y);
  expect(textBox!.height).toBeGreaterThan(30);
  expect(textBox!.x + textBox!.width).toBeLessThanOrEqual(undoBox!.x);
  expect(undoBox!.x + undoBox!.width).toBeLessThanOrEqual(secondBox!.x + secondBox!.width);
  await first.getByRole('button', { name: 'Undo purchase of Green Apples' }).click();
  await expect.poll(() => undoneId).toBe(eventIds[0]);
  await expect(page.getByRole('dialog', { name: 'Undo purchase?' })).toHaveCount(0);
  await expect(first).toHaveCount(0);
  await expect(second).toBeVisible();
});

test('allows retrying a failed grocery-list read needed for history Undo', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await page.route('**/api/grocery-list/purchase-history**', (route) => route.fulfill({
    json: {
      items: [{
        id: '00000000-0000-7000-8000-000000000401',
        groceryItemId: groceryList.items[0].id,
        kind: 'purchase',
        quantity: 2,
        purchaseUnit: 'item',
        occurredAtUtc: '2026-04-04T11:00:00Z',
        itemNameSnapshot: 'green apples',
        noteSnapshot: null,
        storeId: null,
        storeName: null,
        origin: 'manual',
        reversesEventId: null,
        isReversed: false,
      }],
      totalCount: 1,
      page: 1,
      pageSize: 25,
    },
  }));
  let listAvailable = false;
  await page.route('**/api/grocery-list', (route) => {
    return listAvailable
      ? route.fulfill({ json: groceryList })
      : route.fulfill({ status: 503, json: { title: 'List unavailable' } });
  });
  await page.goto('/grocery-list/history');
  await expect(page.getByRole('alert')).toContainText('Unable to refresh the grocery list for Undo');
  const undo = page.getByRole('table', { name: 'Purchase history' })
    .getByRole('button', { name: 'Undo purchase' });
  await expect(undo).toBeDisabled();
  listAvailable = true;
  await page.getByRole('button', { name: 'Retry grocery list' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(undo).toBeEnabled();
});

for (const width of [320, 390, 1280]) {
test(`purchase history displays responsive Undo and requires confirmation at ${width}px`, async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  let reversals = 0;
  const eventId = '00000000-0000-7000-8000-000000000501';
  const reversedEvent: GroceryHistoryEvent = {
    id: '00000000-0000-7000-8000-000000000503',
    groceryItemId: groceryList.items[0].id,
    kind: 'purchase',
    quantity: 2,
    purchaseUnit: 'item',
    occurredAtUtc: '2026-04-04T11:30:00Z',
    itemNameSnapshot: 'green apples',
    noteSnapshot: null,
    storeId: null,
    storeName: null,
    origin: 'manual',
    reversesEventId: null,
    isReversed: true,
  };
  await page.route('**/api/grocery-list/purchase-history**', (route) => route.fulfill({
    json: {
      items: [{
        id: eventId,
        groceryItemId: groceryList.items[0].id,
        kind: 'purchase',
        quantity: 2,
        purchaseUnit: 'item',
        occurredAtUtc: '2026-04-04T11:30:00Z',
        itemNameSnapshot: 'green apples',
        noteSnapshot: null,
        storeId: null,
        storeName: null,
        origin: 'manual',
        reversesEventId: null,
        isReversed: false,
      }, reversedEvent],
      totalCount: 2,
      page: 1,
      pageSize: 25,
    },
  }));
  await page.route('**/api/grocery-list/purchase-history/*/reverse', async (route) => {
    reversals++;
    await route.fulfill({ json: {
      commandId: '00000000-0000-7000-8000-000000000511',
      resultListVersion: 2,
      resultIds: ['00000000-0000-7000-8000-000000000512'],
    } });
  });
  await page.setViewportSize({ width, height: 844 });
  await page.goto('/grocery-list/history');
  const history = width > 700
    ? page.getByRole('table', { name: 'Purchase history' })
    : page.getByRole('list', { name: 'Purchase history' });
  await expect(history.getByText('5 Apr 2026', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('1 events', { exact: false })).toHaveCount(0);
  if (width > 700) {
    await expect(history.getByRole('columnheader')).toHaveText(['Date', 'Item', 'Quantity', 'Store', 'Record']);
    await expect(history.getByRole('columnheader', { name: 'Quantity' })).toHaveCSS('text-align', 'center');
    for (const quantity of await history.getByRole('cell', { name: '2', exact: true }).all()) {
      await expect(quantity).toHaveCSS('text-align', 'center');
    }
  } else {
    for (const card of await history.getByRole('listitem').all()) {
      await expect(card).toHaveCSS('border-color', 'rgb(74, 124, 89)');
    }
  }
  const record = history.getByText('Purchase recorded', { exact: true });
  const undo = history.getByRole('button', { name: width > 700 ? 'Undo purchase' : 'Undo purchase of Green Apples' });
  if (width <= 700) await expect(undo.locator('svg')).toBeVisible();
  const [recordBox, undoBox] = await Promise.all([record.boundingBox(), undo.boundingBox()]);
  expect(recordBox).not.toBeNull();
  expect(undoBox).not.toBeNull();
  expect(recordBox!.x + recordBox!.width).toBeLessThanOrEqual(undoBox!.x);
  expect(recordBox!.y).toBeLessThan(undoBox!.y + undoBox!.height);
  expect(recordBox!.y + recordBox!.height).toBeGreaterThan(undoBox!.y);
  if (width > 700) expect(recordBox!.height).toBeLessThanOrEqual(24);
  if (width <= 700) {
    for (const label of await history.getByRole('term').filter({ hasText: /^Record$/ }).all()) {
      const value = label.locator('..').getByRole('definition');
      const [labelBox, valueBox] = await Promise.all([label.boundingBox(), value.boundingBox()]);
      expect(labelBox).not.toBeNull();
      expect(valueBox).not.toBeNull();
      expect(labelBox!.x + labelBox!.width).toBeLessThanOrEqual(valueBox!.x);
      expect(labelBox!.y).toBeLessThan(valueBox!.y + valueBox!.height);
      expect(labelBox!.y + labelBox!.height).toBeGreaterThan(valueBox!.y);
    }
  }
  const recordContainer = record.locator('..');
  const containerBox = await recordContainer.boundingBox();
  expect(containerBox).not.toBeNull();
  expect(Math.abs(containerBox!.x + containerBox!.width - undoBox!.x - undoBox!.width)).toBeLessThanOrEqual(1);
  if (width > 700) {
    const purchaseRow = history.getByRole('row').filter({ hasText: 'Purchase recorded' });
    const reversedRow = history.getByRole('row').filter({ hasText: 'Purchase reversed' });
    const [purchaseRowBox, reversedRowBox, dateBox] = await Promise.all([
      purchaseRow.boundingBox(),
      reversedRow.boundingBox(),
      purchaseRow.getByRole('cell').first().boundingBox(),
    ]);
    expect(purchaseRowBox).not.toBeNull();
    expect(reversedRowBox).not.toBeNull();
    expect(dateBox).not.toBeNull();
    expect(Math.abs(purchaseRowBox!.height - reversedRowBox!.height)).toBeLessThanOrEqual(1);
    const datePadding = await purchaseRow.getByRole('cell').first()
      .evaluate((cell) => Number.parseFloat(getComputedStyle(cell).paddingTop));
    expect(Math.abs(recordBox!.y - dateBox!.y - datePadding)).toBeLessThanOrEqual(1);
    expect(undoBox!.height).toBeLessThanOrEqual(recordBox!.height);
  }
  await undo.click();
  const dialog = page.getByRole('dialog', { name: 'Undo purchase?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button')).toHaveText(['Undo purchase', 'Cancel']);
  const [titleBox, confirmBox] = await Promise.all([
    dialog.getByRole('heading', { name: 'Undo purchase?' }).boundingBox(),
    dialog.getByRole('button', { name: 'Undo purchase' }).boundingBox(),
  ]);
  expect(Math.abs(confirmBox!.x - titleBox!.x)).toBeLessThanOrEqual(1);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(reversals).toBe(0);
  await undo.click();
  await dialog.getByRole('button', { name: 'Undo purchase' }).click();
  await expect.poll(() => reversals).toBe(1);
});
}

test('grocery dialogs contain focus, close with Escape and restore the trigger', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  await page.goto('/grocery-list');
  for (const trigger of [
    page.getByRole('button', { name: 'Add items', exact: true }),
    page.getByRole('row', { name: /Green Apples/ }).getByRole('button', { name: 'Edit', exact: true }),
  ]) {
    await trigger.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('input').first()).toBeFocused();
    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      await expect(dialog).toHaveCSS('color', await page.locator('body').evaluate((element) =>
        getComputedStyle(element).color));
    }
    await page.getByLabel('Group for store').evaluate((element: HTMLSelectElement) => element.focus());
    await expect(dialog.locator('input').first()).toBeFocused();
    for (let index = 0; index < 15; index++) {
      await page.keyboard.press('Tab');
      const focus = await dialog.evaluate((element) => ({
        inside: element.contains(document.activeElement),
        activeTag: document.activeElement?.tagName,
        modal: element.matches(':modal'),
        documentFocused: document.hasFocus(),
      }));
      expect(focus.modal).toBe(true);
      expect(focus.inside || (!focus.documentFocused && focus.activeTag === 'BODY'),
        JSON.stringify(focus)).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    await expect.poll(() => dialog.evaluate((element) =>
      element.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
});

test('cancels a manual entry from the form actions without submitting', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  let submissions = 0;
  await page.route('**/api/grocery-list/items', async (route) => {
    submissions++;
    await route.abort();
  });
  await page.goto('/grocery-list');
  const trigger = page.getByRole('button', { name: 'Add items', exact: true });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    if (width <= 700) await page.getByRole('button', { name: 'Grocery List actions' }).click();
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Add items to Grocery List' });
    await dialog.getByRole('combobox', { name: 'Name' }).fill('Oats');
    const add = dialog.getByRole('button', { name: 'Add to Grocery List' });
    const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
    await expect(cancel).toHaveClass(/btn-danger-secondary/);
    await expect(add.locator('..').getByRole('button')).toHaveText(['Add to Grocery List', 'Add row', 'Cancel']);
    await expect(dialog.getByRole('button', { name: 'Close' })).toHaveCount(0);
    await cancel.click();
    await expect(dialog).toHaveCount(0);
    await expect(width <= 700 ? page.getByRole('button', { name: 'Grocery List actions' }) : trigger).toBeFocused();
  }
  expect(submissions).toBe(0);
});

test('manual entry suggests Ingredients while typing and links only a chosen suggestion', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  const searches = await mockIngredientApi(page, [
    ingredient('crumpets'), ingredient('crushed chilli'),
  ]);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  await page.goto('/grocery-list');
  await page.getByRole('button', { name: 'Add items', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add items to Grocery List' });
  const name = dialog.getByRole('combobox', { name: 'Name', exact: true });
  await name.fill('cru');
  await expect(dialog.getByRole('option')).toHaveText(['Crumpets', 'Crushed Chilli']);
  await expect(dialog.getByRole('button', { name: /^Create / })).toHaveCount(0);

  await name.fill('crum');
  await expect(dialog.getByRole('option')).toHaveText(['Crumpets']);
  await expect.poll(() => searches.some((search) =>
    new URLSearchParams(search).get('search') === 'crum')).toBe(true);
  await dialog.getByRole('option', { name: 'Crumpets', exact: true }).click();
  await expect(name).toHaveValue('Crumpets');
  await expect(dialog.getByRole('listbox')).toHaveCount(0);
  const badge = dialog.getByRole('img', { name: 'Linked to existing Ingredient' });
  await expect(badge).toBeVisible();
  await expect(badge).toHaveAttribute('title', 'Linked to existing Ingredient');
  await expect(badge).toHaveCSS('border-radius', '50%');
  await expect(dialog.getByRole('button', { name: 'Use as an ad-hoc item' })).toHaveCount(0);

  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const nameBox = await name.boundingBox();
    const badgeBox = await badge.boundingBox();
    const arrowBox = await dialog.getByRole('button', { name: 'Show Name options' }).boundingBox();
    expect(nameBox).not.toBeNull();
    expect(badgeBox).not.toBeNull();
    expect(arrowBox).not.toBeNull();
    expect(badgeBox!.x).toBeGreaterThan(nameBox!.x);
    expect(badgeBox!.y).toBeGreaterThan(nameBox!.y);
    expect(badgeBox!.y + badgeBox!.height).toBeLessThan(nameBox!.y + nameBox!.height);
    expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(arrowBox!.x);
    expect(badgeBox!.width).toBeLessThanOrEqual(24);
    expect(badgeBox!.height).toBe(badgeBox!.width);
  }

  await name.fill('crumpets');
  await dialog.getByRole('spinbutton', { name: 'Quantity' }).focus();
  await expect(name).toHaveValue('Crumpets');
  await expect(badge).toHaveCount(0);
  await expect(dialog.getByRole('checkbox', { name: 'Save to master Ingredient list' })).toBeVisible();
  await name.fill('crum');
  await dialog.getByRole('option', { name: 'Crumpets', exact: true }).click();
  await expect(badge).toBeVisible();
});

test('manual entry aligns name, quantity, note and remove controls responsively', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  await page.goto('/grocery-list');
  await page.getByRole('button', { name: 'Add items', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add items to Grocery List' });
  const firstRow = dialog.getByRole('group', { name: 'Item 1' });
  await expect(firstRow.getByRole('button', { name: 'Remove row' })).toHaveCount(0);
  const firstName = (await firstRow.getByRole('combobox', { name: 'Name' }).boundingBox())!;
  const firstStepper = (await firstRow.getByRole('spinbutton', { name: 'Quantity' }).locator('..').boundingBox())!;
  expect(Math.abs(firstName.y - firstStepper.y)).toBeLessThanOrEqual(1);
  await dialog.getByRole('button', { name: 'Add row' }).click();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
    const primaryColor = await dialog.getByRole('button', { name: 'Add to Grocery List' })
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    for (const item of ['Item 1', 'Item 2']) {
      await expect(dialog.getByRole('group', { name: item })).toHaveCSS('border-top-color', primaryColor);
    }
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  const row = dialog.getByRole('group', { name: 'Item 1' });
  const name = row.getByRole('combobox', { name: 'Name' });
  const quantity = row.getByRole('spinbutton', { name: 'Quantity' });
  const stepper = quantity.locator('..');
  const note = row.getByLabel('Note (optional)');
  const remove = row.getByRole('button', { name: 'Remove row' });

  for (const width of [701, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const nameBox = (await name.boundingBox())!;
    const stepperBox = (await stepper.boundingBox())!;
    const noteBox = (await note.boundingBox())!;
    const removeBox = (await remove.boundingBox())!;
    expect(Math.abs(nameBox.y - stepperBox.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(noteBox.y - removeBox.y)).toBeLessThanOrEqual(1);
    expect(noteBox.y).toBeGreaterThan(nameBox.y);
    expect(Math.abs(nameBox.x - noteBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(nameBox.width - noteBox.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(stepperBox.x - removeBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(stepperBox.width - removeBox.width)).toBeLessThanOrEqual(1);
  }

  const saveIngredient = row.getByRole('checkbox', { name: 'Save to master Ingredient list' });
  await saveIngredient.check();
  const category = row.getByLabel('Category (optional)');
  await expect(category).toBeVisible();
  expect((await category.boundingBox())!.y).toBeGreaterThan((await note.boundingBox())!.y);
  await saveIngredient.uncheck();

  for (const width of [320, 390, 700]) {
    await page.setViewportSize({ width, height: 844 });
    const mobileName = (await name.boundingBox())!;
    const mobileStepper = (await stepper.boundingBox())!;
    const mobileNote = (await note.boundingBox())!;
    const mobileRemove = (await remove.boundingBox())!;
    expect(mobileNote.y).toBeGreaterThan(mobileName.y);
    expect(mobileStepper.y).toBeGreaterThan(mobileNote.y);
    expect(Math.abs(mobileName.x - mobileNote.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(mobileName.width - mobileNote.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(mobileStepper.y - mobileRemove.y), JSON.stringify({ width, mobileStepper, mobileRemove }))
      .toBeLessThanOrEqual(1);
    expect(mobileRemove.x).toBeGreaterThan(mobileStepper.x + mobileStepper.width);
    await expect.poll(() => remove.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    await quantity.fill('9999');
    const quantityFits = await quantity.evaluate((element: HTMLInputElement) => {
      const style = getComputedStyle(element);
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d')!;
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const availableWidth = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      return context.measureText(element.value).width <= availableWidth;
    });
    expect(quantityFits).toBe(true);
  }
  await dialog.getByRole('group', { name: 'Item 2' }).getByRole('button', { name: 'Remove row' }).click();
  await expect(dialog.getByRole('group', { name: 'Item 2' })).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Remove row' })).toHaveCount(0);
  await expect(quantity).toBeVisible();
});

test('duplicate review opens above the draft, supports Escape, and cancels both dialogs', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  let submissions = 0;
  await page.route('**/api/grocery-list/items', async (route) => {
    submissions++;
    await route.fulfill({
      status: 409,
      json: {
        detail: 'One or more entries match an outstanding item.',
        duplicateReviews: [{
          entryIndex: 0, targetItemId: groceryList.items[0].id, targetEntryIndex: null,
          existingQuantity: 1, increment: 1, resultingQuantity: 2,
          itemName: 'green apples', purchaseUnit: 'item',
        }],
      },
    });
  });
  await page.goto('/grocery-list');
  const trigger = page.getByRole('button', { name: 'Add items', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Add items to Grocery List' });
  await dialog.getByRole('combobox', { name: 'Name' }).fill('green apples');
  await dialog.getByRole('button', { name: 'Add to Grocery List' }).click();
  const review = page.getByRole('dialog', { name: 'Review matching grocery items' });
  await expect(review).toBeVisible();
  await expect(review.getByText('Green Apples', { exact: true })).toBeVisible();
  await expect(review.getByText('Green Apples', { exact: true })).toHaveCSS('font-weight', '600');
  await expect(review.getByText('New Total: 2 item(s)', { exact: true })).toBeVisible();
  await expect(review.getByRole('button', { name: 'Back to editing' })).toBeFocused();
  for (const width of [320, 390, 700]) {
    await page.setViewportSize({ width, height: 844 });
    const [nameBottom, totalTop] = await review.getByRole('listitem').evaluate((item) => {
      const [name, total] = item.firstElementChild!.children;
      return [name.getBoundingClientRect().bottom, total.getBoundingClientRect().top];
    });
    expect(totalTop).toBeGreaterThanOrEqual(nameBottom);
    const buttons = await Promise.all(['Confirm reviewed increments', 'Back to editing', 'Cancel'].map(
      (name) => review.getByRole('button', { name, exact: true }).boundingBox(),
    ));
    for (const [index, button] of buttons.entries()) {
      expect(button).not.toBeNull();
      expect(button!.width).toBeCloseTo(buttons[0]!.width, 1);
      if (index > 0) expect(button!.y).toBeGreaterThanOrEqual(buttons[index - 1]!.y + buttons[index - 1]!.height);
    }
  }
  for (const width of [701, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const [confirm, back, cancel] = await Promise.all(
      ['Confirm reviewed increments', 'Back to editing', 'Cancel'].map(
        (name) => review.getByRole('button', { name, exact: true }).boundingBox(),
      ),
    );
    expect(confirm).not.toBeNull();
    expect(back).not.toBeNull();
    expect(cancel).not.toBeNull();
    expect(confirm!.y + confirm!.height).toBeLessThanOrEqual(back!.y);
    expect(back!.width).toBeCloseTo(cancel!.width, 1);
    expect(back!.x).toBeCloseTo(confirm!.x, 1);
    expect(cancel!.x + cancel!.width).toBeCloseTo(confirm!.x + confirm!.width, 1);
  }
  await page.keyboard.press('Escape');
  await expect(review).toHaveCount(0);
  await expect(dialog.getByRole('combobox', { name: 'Name' })).toHaveValue('Green Apples');
  await expect(dialog.getByRole('button', { name: 'Add to Grocery List' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Add to Grocery List' }).click();
  await expect(review).toBeVisible();
  await review.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(submissions).toBe(2);
  await trigger.click();
  await expect(dialog.getByRole('combobox', { name: 'Name' })).toHaveValue('');
});

test('confirms a selected duplicate while adding non-duplicate items', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  const commands: GroceryManualEntryCommand[] = [];
  await page.route('**/api/grocery-list/items', async (route) => {
    const command = route.request().postDataJSON() as GroceryManualEntryCommand;
    commands.push(command);
    if (commands.length === 1) {
      await route.fulfill({
        status: 409,
        json: {
          detail: 'Review duplicate grocery items.',
          duplicateReviews: [0, 2].map((entryIndex) => ({
            entryIndex, targetItemId: groceryList.items[entryIndex].id, targetEntryIndex: null,
            existingQuantity: 1, increment: 1, resultingQuantity: 2,
            itemName: command.items[entryIndex].name, purchaseUnit: 'item',
          })),
        },
      });
    } else {
      await route.fulfill({
        status: 201,
        json: { commandId: command.commandId, resultListVersion: 2, resultIds: [groceryList.items[0].id] },
      });
    }
  });
  await page.goto('/grocery-list');
  await page.getByRole('button', { name: 'Add items', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add items to Grocery List' });
  await dialog.getByRole('group', { name: 'Item 1' }).getByRole('combobox', { name: 'Name' }).fill('Oats');
  for (const [index, name] of ['Rice', 'Beans'].entries()) {
    await dialog.getByRole('button', { name: 'Add row' }).click();
    await dialog.getByRole('group', { name: `Item ${index + 2}` }).getByRole('combobox', { name: 'Name' }).fill(name);
  }
  await dialog.getByRole('button', { name: 'Add to Grocery List' }).click();
  const review = page.getByRole('dialog', { name: 'Review matching grocery items' });
  await expect(review.getByText('1 other item will be added.')).toBeVisible();
  for (const width of [320, 390, 700]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await review.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    const buttons = await Promise.all([
      'Confirm reviewed increments', 'Back to editing', 'Skip duplicates and add other items',
    ].map((name) => review.getByRole('button', { name, exact: true }).boundingBox()));
    for (const [index, button] of buttons.entries()) {
      expect(button).not.toBeNull();
      expect(button!.width).toBeCloseTo(buttons[0]!.width, 1);
      if (index > 0) expect(button!.y).toBeGreaterThanOrEqual(buttons[index - 1]!.y + buttons[index - 1]!.height);
    }
  }
  await page.setViewportSize({ width: 1280, height: 844 });
  const [confirm, back, skip] = await Promise.all(
    ['Confirm reviewed increments', 'Back to editing', 'Skip duplicates and add other items'].map(
      (name) => review.getByRole('button', { name, exact: true }).boundingBox(),
    ),
  );
  expect(confirm).not.toBeNull();
  expect(back).not.toBeNull();
  expect(skip).not.toBeNull();
  expect(confirm!.y + confirm!.height).toBeLessThanOrEqual(back!.y);
  expect(back!.y).toBeCloseTo(skip!.y, 1);
  expect(back!.width).toBeCloseTo(skip!.width, 1);
  expect(back!.x).toBeCloseTo(confirm!.x, 1);
  expect(skip!.x + skip!.width).toBeCloseTo(confirm!.x + confirm!.width, 1);
  await review.getByRole('button', { name: 'Remove Oats from review' }).click();
  await expect(review.getByRole('status')).toHaveText('1 removed item will not be added.');
  await expect(review.getByRole('button', { name: 'Remove Beans from review' })).toHaveCount(0);
  await review.getByRole('button', { name: 'Confirm reviewed increments' }).click();
  await expect(dialog).toHaveCount(0);
  expect(commands).toHaveLength(2);
  expect(commands[1].items.map((item) => item.name)).toEqual(['Rice', 'Beans']);
  expect(commands[1].reviewedDuplicates).toHaveLength(1);
  expect(commands[1].reviewedDuplicates[0].entryIndex).toBe(1);
  expect(commands[1].commandId).not.toBe(commands[0].commandId);
});

test('retries the exact selected batch after an uncertain response', async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
  await mockGroceryApi(page);
  await mockIngredientApi(page, []);
  for (const lookup of ['categories', 'departments']) {
    await page.route(`**/api/${lookup}`, (route) => route.fulfill({ json: [] }));
  }
  const commands: GroceryManualEntryCommand[] = [];
  await page.route('**/api/grocery-list/items', async (route) => {
    const command = route.request().postDataJSON() as GroceryManualEntryCommand;
    commands.push(command);
    if (commands.length === 1) {
      await route.fulfill({
        status: 409,
        json: {
          detail: 'Review duplicate grocery items.',
          duplicateReviews: [{
            entryIndex: 0, targetItemId: groceryList.items[0].id, targetEntryIndex: null,
            existingQuantity: 1, increment: 1, resultingQuantity: 2,
            itemName: 'Oats', purchaseUnit: 'item',
          }],
        },
      });
    } else if (commands.length === 2) {
      await route.fulfill({ status: 500, json: { detail: 'The result is unknown.' } });
    } else {
      await route.fulfill({
        status: 201,
        json: { commandId: command.commandId, resultListVersion: 2, resultIds: [groceryList.items[0].id] },
      });
    }
  });
  await page.goto('/grocery-list');
  await page.getByRole('button', { name: 'Add items', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add items to Grocery List' });
  await dialog.getByRole('group', { name: 'Item 1' }).getByRole('combobox', { name: 'Name' }).fill('Oats');
  await dialog.getByRole('button', { name: 'Add row' }).click();
  await dialog.getByRole('group', { name: 'Item 2' }).getByRole('combobox', { name: 'Name' }).fill('Rice');
  await dialog.getByRole('button', { name: 'Add to Grocery List' }).click();
  const review = page.getByRole('dialog', { name: 'Review matching grocery items' });
  await review.getByRole('button', { name: 'Skip duplicates and add other items' }).click();
  await expect(review.getByRole('alert')).toHaveText('The result is unknown.');
  await expect(review.getByRole('button', { name: 'Back to editing' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(review).toBeVisible();
  await review.getByRole('button', { name: 'Retry addition' }).click();
  await expect(dialog).toHaveCount(0);
  expect(commands).toHaveLength(3);
  expect(commands[2]).toEqual(commands[1]);
  expect(commands[2].items.map((item) => item.name)).toEqual(['Rice']);
});

test.describe('Grocery list reads', () => {
  test('expands recipe sources from the requirement without shifting desktop columns', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockGroceryApi(page);
    const recipeName = 'Apple Crumble With Cinnamon, Maple Syrup and Toasted Walnuts';
    await page.route('**/api/grocery-list', (route) => route.fulfill({
      json: {
        ...groceryList,
        items: groceryList.items.map((item) => item.name === 'rolled oats' ? {
          ...item,
          name: 'maple syrup',
          dimension: 'volume',
          requirementAmount: 20,
          requirementUnit: 'ml',
          outstandingPurchaseQuantity: 1,
          contributions: [1, 2].map((step) => ({
            id: `00000000-0000-7000-8000-00000000050${step}`,
            origin: 'recipe',
            state: 'outstanding',
            originalAmountText: '2',
            originalUnitText: 'tsp',
            originalNotesText: null,
            interpretedAmount: 10,
            canonicalUnit: 'ml',
            unresolvedReason: null,
            recipeId: '00000000-0000-7000-8000-000000000503',
            recipeStepId: `00000000-0000-7000-8000-00000000051${step}`,
            recipeStepItemId: null,
            recipeNameSnapshot: recipeName,
          })),
        } : item),
      },
    }));
    await page.setViewportSize({ width: 900, height: 844 });
    await page.goto('/grocery-list');

    const table = page.getByRole('table', { name: 'Outstanding grocery items' });
    const requirement = table.getByText('Requirement: 20 ml', { exact: true });
    const source = table.getByRole('link', { name: new RegExp(recipeName, 'i') });
    const actions = table.getByRole('row', { name: /Maple Syrup/ }).getByRole('cell').last();
    const edit = actions.getByRole('button', { name: 'Edit', exact: true });
    const remove = actions.getByRole('button', { name: /Remove maple syrup/ });
    await expect(requirement).toBeVisible();
    await expect(table.getByText(/unverified Recipe suggestion/)).toHaveCount(0);
    await expect(source).toBeHidden();
    const columnGeometry = () => table.getByRole('columnheader').evaluateAll((headers) =>
      headers.map((header) => {
        const { x, width } = header.getBoundingClientRect();
        return { x, width };
      }),
    );
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await requirement.scrollIntoViewIfNeeded();
    const collapsedEdit = await edit.boundingBox();
    const collapsedRemove = await remove.boundingBox();
    const actionCell = await actions.boundingBox();
    expect(collapsedEdit!.x + collapsedEdit!.width).toBeLessThan(collapsedRemove!.x);
    expect(collapsedRemove!.y).toBeLessThan(collapsedEdit!.y + collapsedEdit!.height);
    expect(collapsedEdit!.y).toBeLessThan(collapsedRemove!.y + collapsedRemove!.height);
    expect(collapsedRemove!.x + collapsedRemove!.width).toBeLessThanOrEqual(actionCell!.x + actionCell!.width);
    const collapsedColumns = await columnGeometry();
    const collapsedRequirement = await requirement.boundingBox();
    expect(collapsedRequirement).not.toBeNull();
    const chevronPoint = { x: collapsedRequirement!.x + 7, y: collapsedRequirement!.y + 10 };
    await page.mouse.click(chevronPoint.x, chevronPoint.y);
    await expect(source).toBeVisible();
    await expect(source).toHaveCount(1);
    await expect(source.locator('..')).toHaveText(/ — 4 tsp$/);
    expect(await columnGeometry()).toEqual(collapsedColumns);
    expect(await requirement.boundingBox()).toEqual(collapsedRequirement);
    expect(await edit.boundingBox()).toEqual(collapsedEdit);
    expect(await remove.boundingBox()).toEqual(collapsedRemove);
    await page.mouse.click(chevronPoint.x, chevronPoint.y);
    await expect(source).toBeHidden();
    expect(await columnGeometry()).toEqual(collapsedColumns);
    await page.setViewportSize({ width: 320, height: 844 });
    const mobileItem = page.locator('.grocery-item-card').filter({ hasText: 'Maple Syrup' });
    await expect(mobileItem.getByText('Requirement: 20 ml', { exact: true })).toBeVisible();
    await expect(mobileItem.getByText(/unverified Recipe suggestion/)).toHaveCount(0);
  });

  test('toggles departments independently and preserves expansion across desktop and mobile', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockGroceryApi(page);
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.goto('/grocery-list');
    await page.getByLabel('Group for store').selectOption(selectedStoreId);

    const table = page.getByRole('table', { name: 'Outstanding grocery items' });
    const produce = table.getByRole('button', { name: 'Produce', exact: true });
    const pantry = table.getByRole('button', { name: 'Pantry', exact: true });
    await expect(produce).toHaveAttribute('aria-expanded', 'true');
    await expectAccordionChevron(produce, true);
    await expect(pantry).toHaveAttribute('aria-expanded', 'true');
    await produce.click();
    await expect(produce).toHaveAttribute('aria-expanded', 'false');
    await expectAccordionChevron(produce, false);
    await expect(table.getByRole('row', { name: /Green Apples/ })).toHaveCount(0);
    await expect(table.getByRole('row', { name: /Rolled Oats/ })).toBeVisible();
    await pantry.focus();
    await pantry.press('Enter');
    await expect(pantry).toHaveAttribute('aria-expanded', 'false');
    await expect(table.getByRole('row', { name: /Rolled Oats/ })).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileProduce = page.getByRole('heading', { name: 'Produce', exact: true }).getByRole('button');
    const mobilePantry = page.getByRole('heading', { name: 'Pantry', exact: true }).getByRole('button');
    await expect(mobileProduce).toHaveAttribute('aria-expanded', 'false');
    await expectAccordionChevron(mobileProduce, false);
    await expect(mobilePantry).toHaveAttribute('aria-expanded', 'false');
    await mobileProduce.click();
    await expectAccordionChevron(mobileProduce, true);
    await expect(page.getByRole('heading', { name: 'Green Apples', exact: true })).toBeVisible();
    await expect(mobilePantry).toHaveAttribute('aria-expanded', 'false');
    await mobilePantry.focus();
    await mobilePantry.press('Space');
    await expect(page.getByRole('heading', { name: 'Rolled Oats', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Green Apples', exact: true })).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 844 });
    await expect(produce).toHaveAttribute('aria-expanded', 'true');
    await expect(pantry).toHaveAttribute('aria-expanded', 'true');
  });

  test('matches mobile department heading colours to desktop in both themes', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockGroceryApi(page);
    await page.goto('/grocery-list');
    await page.getByLabel('Group for store').selectOption(selectedStoreId);

    for (const theme of ['light', 'dark']) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; }, theme);
      await page.setViewportSize({ width: 1280, height: 844 });
      const desktopHeading = page.getByRole('table', { name: 'Outstanding grocery items' })
        .getByRole('row', { name: 'Produce', exact: true }).locator('th');
      const colours = await desktopHeading.evaluate((element) => {
        const style = getComputedStyle(element);
        return { background: style.backgroundColor, text: style.color };
      });

      for (const width of [320, 390]) {
        await page.setViewportSize({ width, height: 844 });
        for (const name of ['Produce', 'Pantry', 'Uncategorised', 'Not stocked here']) {
          const heading = page.getByRole('heading', { name, exact: true });
          await expect(heading).toBeVisible();
          await expect(heading).toHaveCSS('background-color', colours.background);
          await expect(heading).toHaveCSS('color', colours.text);
        }
      }
    }
  });

  test('groups desktop items by selected-store department and persists the store', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await mockGroceryApi(page);
    await page.route('**/api/grocery-list', (route) => route.fulfill({
      json: {
        ...groceryList,
        items: groceryList.items.map((item, index) => index === 0
          ? { ...item, note: 'A shopping note that wraps over several lines in the requirements column. '.repeat(3) }
          : item),
      },
    }));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/grocery-list');

    await expect(page.getByRole('heading', { name: 'Grocery List', exact: true })).toBeVisible();
    const table = page.getByRole('table', { name: 'Outstanding grocery items' });
    await expect(table).toBeVisible();
    await page.getByLabel('Group for store').selectOption(selectedStoreId);
    await expect(table.getByText('Produce', { exact: true })).toBeVisible();
    await expect(table.getByText('Not stocked here', { exact: true })).toBeVisible();
    await expect(table.getByText('Pantry', { exact: true })).toBeVisible();
    await expect(table.getByRole('row', { name: /Green Apples/ })).toBeVisible();
    const itemRow = table.getByRole('row', { name: /Green Apples/ });
    const rowBox = await itemRow.boundingBox();
    const actionBox = await itemRow.getByRole('cell').last().boundingBox();
    expect(rowBox).not.toBeNull();
    expect(actionBox).not.toBeNull();
    expect(Math.abs(actionBox!.y + actionBox!.height - rowBox!.y - rowBox!.height)).toBeLessThanOrEqual(1);
    for (const cell of await table.locator('tbody:last-child > tr:last-child > *').all()) {
      await expect(cell).toHaveCSS('border-bottom-width', '0px');
    }
    await page.reload();
    await expect(page.getByLabel('Group for store')).toHaveValue(selectedStoreId);
  });

  test('renders equivalent mobile cards and loads history with an Auckland date scope', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    const requests = await mockGroceryApi(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/grocery-list');

    await page.getByLabel('Group for store').selectOption(selectedStoreId);
    await expect(page.getByRole('table', { name: 'Outstanding grocery items' })).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Green Apples', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Not stocked here', exact: true })).toBeVisible();
    for (const card of await page.getByRole('article').all()) {
      await expect(card).toHaveCSS('border-color', 'rgb(74, 124, 89)');
    }

    await page.getByRole('button', { name: 'Grocery List actions' }).click();
    await page.getByRole('link', { name: 'Purchase history' }).click();
    await expect(page.getByRole('heading', { name: 'Purchase History' })).toBeVisible();
    await expect(page.getByTestId('mobile-page-title')).toHaveText('Purchase History');
    await expect(page.getByRole('heading', { name: 'Green Apples' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Purchase history' }).getByText('Purchase reversed')).toBeVisible();
    await expect(requests.some((url) => new URL(url).searchParams.get('from') !== null)).toBe(true);

    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      for (const name of ['From', 'To']) {
        const input = page.getByLabel(name, { exact: true });
        const label = page.locator(`label[for="${await input.getAttribute('id')}"]`);
        const labelBox = await label.boundingBox();
        const inputBox = await input.boundingBox();
        expect(labelBox).not.toBeNull();
        expect(inputBox).not.toBeNull();
        expect(labelBox!.x + labelBox!.width).toBeLessThan(inputBox!.x);
        expect(labelBox!.y).toBeLessThan(inputBox!.y + inputBox!.height);
        expect(labelBox!.y + labelBox!.height).toBeGreaterThan(inputBox!.y);
      }
    }

    await page.getByRole('checkbox', { name: 'Show all dates' }).check();
    await expect.poll(() => requests.some((url) =>
      new URL(url).searchParams.get('allDates') === 'true')).toBe(true);
  });

  test('discovers a second-device update through visible-page polling', async ({ page }) => {
    await mockAuthApi(page, { hasSession: true });
    await page.clock.install({ time: new Date('2026-04-05T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-04-05T00:00:01Z'));
    let readCount = 0;
    let secondDeviceUpdated = false;
    await page.route('**/api/supermarkets', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', json: [] }));
    await page.route('**/api/grocery-list/common-items', (route) =>
      route.fulfill({ status: 200, json: [] }));
    await page.route('**/api/grocery-list', async (route) => {
      readCount += 1;
      const body = secondDeviceUpdated ? groceryList : { ...groceryList, items: [] };
      await route.fulfill({ status: 200, contentType: 'application/json', json: body });
    });
    await page.goto('/grocery-list');
    await expect(page.getByText('There are no outstanding grocery items.', { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('status').filter({ hasText: 'There are no outstanding grocery items.' }))
      .toHaveCSS('border-color', 'rgb(74, 124, 89)');
    await page.setViewportSize({ width: 1280, height: 844 });
    const initialReadCount = readCount;

    secondDeviceUpdated = true;
    await page.clock.fastForward(15_000);

    const notice = page.getByRole('status').filter({ hasText: 'Grocery list updated.' });
    const snackbar = notice.locator('..');
    await expect(notice).toBeVisible();
    await expect(snackbar.locator('..')).toHaveCSS('position', 'fixed');
    await expect(snackbar).toHaveCSS('font-weight', '600');
    await expect(snackbar).toHaveCSS('background-color', 'rgb(4, 219, 162)');
    await expect(snackbar).toHaveCSS('border-top-color', 'rgb(4, 219, 162)');
    await expect(snackbar).toHaveCSS('color', 'rgb(30, 30, 30)');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await expect(snackbar).toHaveCSS('background-color', 'rgb(7, 84, 71)');
    await expect(snackbar).toHaveCSS('border-top-color', 'rgb(7, 84, 71)');
    await expect(snackbar).toHaveCSS('color', 'rgb(228, 233, 227)');
    await expect(page.getByRole('table', { name: 'Outstanding grocery items' })).toBeVisible();
    expect(readCount).toBeGreaterThan(initialReadCount);
    await page.clock.fastForward(4_000);
    await expect(notice).toHaveCount(0);
  });
});
