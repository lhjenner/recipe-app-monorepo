import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { mockIngredientApi } from '../support/mockIngredientListApi.ts';
import {
  mockRecipeApi,
  recipeDetail,
  recipeId,
  syntheticPngBytes,
} from '../support/mockRecipeApi.ts';

test.beforeEach(async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
});

for (const hasPhoto of [false, true]) {
  test(`photo interaction: clicking the recipe ${hasPhoto ? 'photo' : 'placeholder'} opens photo selection`, async ({ page }) => {
    await mockRecipeApi(page, {
      details: { [recipeId]: { ...recipeDetail, image: hasPhoto ? recipeDetail.image : null } },
    });
    await page.goto(`/recipes/${recipeId}`);
    const frame = page.locator('.recipe-image-frame');
    await expect(frame).toBeVisible();
    const bounds = await frame.boundingBox();
    expect(bounds).not.toBeNull();
    const chooserPromise = page.waitForEvent('filechooser', { timeout: 5_000 });
    await page.mouse.click(bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height / 2);
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: syntheticPngBytes });
    await expect(page.getByRole('dialog', { name: 'Crop recipe photo' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Crop recipe photo' })).toHaveCount(0);
  });

  test(`photo interaction: saving a crop ${hasPhoto ? 'replaces' : 'adds'} the photo`, async ({ page }) => {
    let uploads = 0;
    const details = { [recipeId]: { ...recipeDetail, image: hasPhoto ? recipeDetail.image : null } };
    await mockRecipeApi(page, {
      details,
      imageResponse: async (route) => {
        if (route.request().method() === 'PUT') {
          uploads++;
          expect(route.request().headers()['content-type']).toContain('multipart/form-data');
          expect(route.request().postData()).toContain('name="version"\r\n\r\n7');
          details[recipeId] = {
            ...details[recipeId]!,
            image: { ...recipeDetail.image!, sha256: 'b'.repeat(64) },
            version: 8,
          };
          await route.fulfill({ json: {
            id: recipeId, url: `/api/recipes/${recipeId}/image`,
            width: 1, height: 1, sha256: 'b'.repeat(64), version: 8,
          } });
        } else {
          await route.fulfill({ status: 200, contentType: 'image/png', body: syntheticPngBytes });
        }
      },
    });
    await page.goto(`/recipes/${recipeId}`);
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: hasPhoto ? 'Replace photo' : 'Add photo' }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: syntheticPngBytes });
    await page.getByRole('button', { name: 'Use cropped photo' }).click();
    await expect.poll(() => uploads).toBe(1);
    await expect(page.getByRole('img', { name: 'Tofu Bowl recipe' })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Crop recipe photo' })).toHaveCount(0);
  });
}

test('photo interaction: placeholder reveals an add icon on hover and keyboard focus', async ({ page }) => {
  await mockRecipeApi(page, {
    details: { [recipeId]: { ...recipeDetail, image: null } },
  });
  await page.goto(`/recipes/${recipeId}`);
  const add = page.getByRole('button', { name: 'Add photo' });
  const icon = add.locator('svg');
  await expect(icon).toHaveClass(/lucide-image-plus/);
  await expect(icon).toHaveCSS('opacity', '0');
  await add.hover();
  await expect(add).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.4)');
  await expect(icon).toHaveCSS('opacity', '1');
  await expect(page.getByRole('button', { name: 'Remove photo' })).toHaveCount(0);
  await page.mouse.move(0, 0);
  await add.focus();
  await expect(add).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.4)');
  await expect(icon).toHaveCSS('opacity', '1');
  const addBox = await add.boundingBox();
  expect(addBox).not.toBeNull();
  const chooserPromise = page.waitForEvent('filechooser');
  await add.click({ position: { x: addBox!.width - 28, y: 28 } });
  await (await chooserPromise).setFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: syntheticPngBytes });
  await expect(page.getByRole('dialog', { name: 'Crop recipe photo' })).toBeVisible();
});

test('photo interaction: reveals a replace icon at the top left and opens photo selection', async ({ page }) => {
  await mockRecipeApi(page);
  await page.goto(`/recipes/${recipeId}`);
  const replace = page.getByRole('button', { name: 'Replace photo' });
  const icon = replace.locator('svg');
  await expect(icon).toHaveCSS('opacity', '0');
  await replace.hover();
  await expect(icon).toHaveCSS('opacity', '1');
  await expect(icon).toHaveCSS('left', '8px');
  await expect(icon).toHaveCSS('top', '8px');
  await expect(page.getByRole('button', { name: 'Remove photo' })).toHaveCSS('opacity', '1');
  const chooserPromise = page.waitForEvent('filechooser');
  await replace.click({ position: { x: 28, y: 28 } });
  await (await chooserPromise).setFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: syntheticPngBytes });
  await expect(page.getByRole('dialog', { name: 'Crop recipe photo' })).toBeVisible();
});

test('photo interaction: reveals removal on hover and only removes after confirmation', async ({ page }) => {
  let deletes = 0;
  const details = { [recipeId]: { ...recipeDetail } };
  await mockRecipeApi(page, {
    details,
    imageResponse: async (route) => {
      if (route.request().method() === 'DELETE') {
        deletes++;
        details[recipeId] = { ...details[recipeId]!, image: null, version: 8 };
        await route.fulfill({ json: {
          id: recipeId, url: `/api/recipes/${recipeId}/image`, width: 0, height: 0, sha256: '', version: 8,
        } });
      } else {
        await route.fulfill({ status: 200, contentType: 'image/png', body: syntheticPngBytes });
      }
    },
  });
  await page.goto(`/recipes/${recipeId}`);
  await expect(page.getByRole('img', { name: 'Tofu Bowl recipe' })).toBeVisible();
  const replace = page.getByRole('button', { name: 'Replace photo' });
  await replace.hover();
  const remove = page.getByRole('button', { name: 'Remove photo' });
  await expect(remove).toBeVisible();
  await expect(replace).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.4)');
  await remove.click();
  const dialog = page.getByRole('dialog', { name: 'Remove photo for Tofu Bowl?' });
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(deletes).toBe(0);
  await replace.hover();
  await remove.click();
  await dialog.getByRole('button', { name: 'Remove photo' }).click();
  await expect(page.getByRole('img', { name: 'No recipe image' })).toBeVisible();
  expect(deletes).toBe(1);
});

test('photo interaction: dragging and resizing selects the area saved in the cropped photo', async ({ page }) => {
  let uploaded = false;
  await mockRecipeApi(page, {
    imageResponse: async (route) => {
      if (route.request().method() === 'PUT') {
        uploaded = true;
        await route.fulfill({ json: {
          id: recipeId, url: `/api/recipes/${recipeId}/image`,
          width: 200, height: 100, sha256: 'b'.repeat(64), version: 8,
        } });
      } else {
        await route.fulfill({ status: 200, contentType: 'image/png', body: syntheticPngBytes });
      }
    },
  });
  await page.goto(`/recipes/${recipeId}`);
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 400;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable');
    const pixels = context.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const index = (y * canvas.width + x) * 4;
        pixels.data[index] = Math.floor(x * 255 / canvas.width);
        pixels.data[index + 1] = Math.floor(y * 255 / canvas.height);
        pixels.data[index + 3] = 255;
      }
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Replace photo' }).click();
  await (await chooserPromise).setFiles({
    name: 'synthetic.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64'),
  });
  const dialog = page.getByRole('dialog', { name: 'Crop recipe photo' });
  const image = dialog.getByRole('img', { name: 'Photo preview' });
  const selection = dialog.getByRole('group', { name: /move the crop selection area/i });
  await expect(selection).toBeVisible();
  await expect(dialog.getByRole('slider')).toHaveCount(0);
  const initial = await selection.boundingBox();
  expect(initial).not.toBeNull();
  await page.mouse.move(initial!.x + initial!.width / 2, initial!.y + initial!.height / 2);
  await page.mouse.down();
  await page.mouse.move(initial!.x + initial!.width / 2 + 15, initial!.y + initial!.height / 2 + 10);
  await page.mouse.up();
  const moved = await selection.boundingBox();
  expect(moved!.x).toBeGreaterThan(initial!.x + 10);
  expect(moved!.y).toBeGreaterThan(initial!.y + 5);
  const handle = dialog.getByRole('button', { name: /south east drag handle/i });
  const handleBox = await handle.boundingBox();
  expect(handleBox).not.toBeNull();
  await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + handleBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(handleBox!.x + handleBox!.width / 2 - 60, handleBox!.y + handleBox!.height / 2 - 40);
  await page.mouse.up();
  const resized = await selection.boundingBox();
  const imageBox = await image.boundingBox();
  expect(resized!.width).toBeLessThan(moved!.width - 50);
  expect(resized!.height).toBeLessThan(moved!.height - 30);
  expect(imageBox).not.toBeNull();
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      const pixel = this.getContext('2d')?.getImageData(0, 0, 1, 1).data;
      sessionStorage.setItem('test-crop-result', JSON.stringify({
        width: this.width,
        height: this.height,
        pixel: pixel ? Array.from(pixel) : null,
      }));
      return original.call(this, callback, type, quality);
    };
  });
  await dialog.getByRole('button', { name: 'Use cropped photo' }).click();
  await expect.poll(() => uploaded).toBe(true);
  const actual = JSON.parse((await page.evaluate(() => sessionStorage.getItem('test-crop-result')))!) as {
    width: number; height: number; pixel: number[] | null;
  };
  const expected = [
    (resized!.x - imageBox!.x) / imageBox!.width * 600,
    (resized!.y - imageBox!.y) / imageBox!.height * 400,
    resized!.width / imageBox!.width * 600,
    resized!.height / imageBox!.height * 400,
  ];
  expect(Math.abs(actual.width - expected[2]!)).toBeLessThan(2);
  expect(Math.abs(actual.height - expected[3]!)).toBeLessThan(2);
  expect(actual.pixel).not.toBeNull();
  expect(Math.abs(actual.pixel![0]! - expected[0]! * 255 / 600)).toBeLessThan(2);
  expect(Math.abs(actual.pixel![1]! - expected[1]! * 255 / 400)).toBeLessThan(2);
});

test('photo interaction: crop selection and handles respond to keyboard arrows', async ({ page }) => {
  await mockRecipeApi(page);
  await page.goto(`/recipes/${recipeId}`);
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 400;
    return canvas.toDataURL('image/png').split(',')[1]!;
  });
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Replace photo' }).click();
  await (await chooserPromise).setFiles({
    name: 'synthetic.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64'),
  });
  const dialog = page.getByRole('dialog', { name: 'Crop recipe photo' });
  const selection = dialog.getByRole('group', { name: /move the crop selection area/i });
  const initial = await selection.boundingBox();
  expect(initial).not.toBeNull();
  await selection.focus();
  await page.keyboard.press('ArrowRight');
  const moved = await selection.boundingBox();
  expect(moved!.x).toBeGreaterThan(initial!.x);
  const handle = dialog.getByRole('button', { name: /south east drag handle/i });
  await handle.focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await selection.boundingBox())!.width).toBeLessThan(moved!.width);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
});

test('photo interaction: reveals removal when the image control receives keyboard focus', async ({ page }) => {
  await mockRecipeApi(page);
  await page.goto(`/recipes/${recipeId}`);
  const replace = page.getByRole('button', { name: 'Replace photo' });
  const remove = page.getByRole('button', { name: 'Remove photo' });
  await replace.focus();
  await expect(replace.locator('svg')).toHaveCSS('opacity', '1');
  await expect(remove).toHaveCSS('opacity', '1');
  await page.keyboard.press('Tab');
  await expect(remove).toBeFocused();
});

test.describe('photo interaction on touch screens', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 800 } });

  test('shows the add icon on a placeholder without hover', async ({ page }) => {
    await mockRecipeApi(page, {
      details: { [recipeId]: { ...recipeDetail, image: null } },
    });
    await page.goto(`/recipes/${recipeId}`);
    const add = page.getByRole('button', { name: 'Add photo' });
    await expect(add.locator('svg')).toHaveCSS('opacity', '1');
    const chooserPromise = page.waitForEvent('filechooser');
    await add.tap();
    await (await chooserPromise).setFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: syntheticPngBytes });
    await expect(page.getByRole('dialog', { name: 'Crop recipe photo' })).toBeVisible();
  });

  test('moves and resizes the crop with touch gestures', async ({ page }) => {
    await mockRecipeApi(page);
    await page.goto(`/recipes/${recipeId}`);
    const photo = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 400;
      return canvas.toDataURL('image/png').split(',')[1]!;
    });
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Replace photo' }).tap();
    await (await chooserPromise).setFiles({
      name: 'synthetic.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64'),
    });
    const dialog = page.getByRole('dialog', { name: 'Crop recipe photo' });
    const selection = dialog.getByRole('group', { name: /move the crop selection area/i });
    await expect(selection).toBeVisible();
    const initial = await selection.boundingBox();
    expect(initial).not.toBeNull();
    const client = await page.context().newCDPSession(page);
    const start = { x: initial!.x + initial!.width / 2, y: initial!.y + initial!.height / 2 };
    await client.send('Input.synthesizeScrollGesture', {
      x: start.x, y: start.y, xDistance: 10, yDistance: 8, gestureSourceType: 'touch',
    });
    const moved = await selection.boundingBox();
    expect(moved!.x).toBeGreaterThan(initial!.x + 5);
    expect(moved!.y).toBeGreaterThan(initial!.y + 3);
    const handle = dialog.getByRole('button', { name: /south east drag handle/i });
    const handleBox = await handle.boundingBox();
    expect(handleBox).not.toBeNull();
    const corner = { x: handleBox!.x + handleBox!.width / 2, y: handleBox!.y + handleBox!.height / 2 };
    await client.send('Input.synthesizeScrollGesture', {
      x: corner.x, y: corner.y, xDistance: -30, yDistance: -20, gestureSourceType: 'touch',
    });
    await expect.poll(async () => (await selection.boundingBox())!.width).toBeLessThan(moved!.width - 20);
    await expect(dialog.locator('.ReactCrop')).not.toHaveClass(/ReactCrop--active/);
    const cancel = dialog.getByRole('button', { name: 'Cancel' });
    await cancel.scrollIntoViewIfNeeded();
    const cancelBox = await cancel.boundingBox();
    expect(cancelBox).not.toBeNull();
    await client.send('Input.synthesizeTapGesture', {
      x: cancelBox!.x + cancelBox!.width / 2,
      y: cancelBox!.y + cancelBox!.height / 2,
      duration: 250,
      gestureSourceType: 'touch',
    });
    await expect(dialog).toHaveCount(0);
    await client.detach();
  });

  test('cancels photo selection without uploading', async ({ page }) => {
    let uploads = 0;
    await mockRecipeApi(page, {
      imageResponse: async (route) => {
        if (route.request().method() === 'PUT') uploads++;
        await route.fulfill({ status: 200, contentType: 'image/png', body: syntheticPngBytes });
      },
    });
    await page.goto(`/recipes/${recipeId}`);
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Replace photo' }).tap();
    await (await chooserPromise).setFiles({
      name: 'synthetic.png', mimeType: 'image/png', buffer: syntheticPngBytes,
    });
    const dialog = page.getByRole('dialog', { name: 'Crop recipe photo' });
    await dialog.getByRole('button', { name: 'Cancel' }).tap();
    await expect(dialog).toHaveCount(0);
    expect(uploads).toBe(0);
    await expect(page.getByRole('img', { name: 'Tofu Bowl recipe' })).toBeVisible();
  });

  test('keeps the remove control available without hover', async ({ page }) => {
    await mockRecipeApi(page);
    await page.goto(`/recipes/${recipeId}`);
    await expect(page.getByRole('button', { name: 'Replace photo' }).locator('svg')).toHaveCSS('opacity', '1');
    const remove = page.getByRole('button', { name: 'Remove photo' });
    await expect(remove).toHaveCSS('opacity', '1');
    await remove.tap();
    await expect(page.getByRole('dialog', { name: 'Remove photo for Tofu Bowl?' })).toBeVisible();
  });
});

test('renders ordered recipe metadata, tags, typed items, instructions, and its private image', async ({ page }) => {
  const api = await mockRecipeApi(page);
  await page.goto(`/recipes/${recipeId}`);

  await expect(page.getByRole('heading', { name: 'Tofu Bowl', level: 1 })).toBeVisible();
  await expect(page.getByText('Family recipe')).toBeVisible();
  await expect(page.getByText('2-3')).toBeVisible();
  await expect(page.getByText('about 15 minutes')).toBeVisible();
  await expect(page.getByText('quick')).toBeVisible();
  await expect(page.getByText('weeknight')).toBeVisible();
  await expect(page.locator('.recipe-steps')).toHaveCSS('list-style-type', 'none');
  await expect(page.getByRole('heading', { name: 'Step 1', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Step 2', exact: true })).toBeVisible();
  await expect(page.locator('#recipe-detail-heading + .recipe-heading-links .recipe-source')
    .getByRole('link', { name: 'View original recipe source' })).toBeVisible();
  await expect(page.locator('.recipe-metadata')).not.toContainText('Source URL');

  const step = page.getByRole('listitem').filter({ hasText: 'For the sauce' }).first();
  await expect(step.getByRole('heading', { name: 'For the sauce', level: 3 })).toBeVisible();
  await expect(step.locator('.recipe-step-note')).toHaveText('<script>not executable</script>');
  const stepContent = await step.innerText();
  expect(stepContent.indexOf('For the sauce')).toBeLessThan(stepContent.indexOf('1/2 block Firm Tofu'));
  expect(stepContent.indexOf('1/2 block Firm Tofu')).toBeLessThan(stepContent.indexOf('<script>not executable</script>'));
  expect(stepContent.indexOf('<script>not executable</script>')).toBeLessThan(stepContent.indexOf('Mix gently.'));
  await expect(page.getByText('Mix gently.\nDo not overwork.')).toBeVisible();
  await expect(page.getByText('Serve warm.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Tofu Bowl recipe' })).toBeVisible();
  expect(api.imageRequests.every((path) => path === `/api/recipes/${recipeId}/image`)).toBe(true);
});

test('shows the back link only on mobile and applies the shared tag style', async ({ page }) => {
  await mockRecipeApi(page);
  await page.goto(`/recipes/${recipeId}`);
  const backLink = page.locator('.recipe-back-link');
  for (const width of [375, 700, 701, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    if (width <= 700) {
      await expect(backLink).toBeVisible();
    } else {
      await expect(backLink).toBeHidden();
    }
  }
  const badge = page.getByRole('list', { name: 'Recipe tags' }).getByRole('listitem').first();
  await expect(badge).toHaveCSS('border-top-width', '0px');
  await expect(badge).toHaveCSS('color', 'rgb(49, 91, 70)');
  await expect(badge).toHaveCSS('background-image', 'linear-gradient(135deg, rgb(238, 241, 237), rgb(255, 255, 255))');
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await expect(badge).toHaveCSS('color', 'rgb(180, 225, 193)');
  await expect(badge).toHaveCSS('background-image', 'linear-gradient(135deg, rgb(54, 61, 56), rgb(44, 44, 44))');
});

test('places mobile actions beside the heading and desktop actions below tags', async ({ page }) => {
  test.slow();
  const details = { [recipeId]: { ...recipeDetail, name: 'Soup' } };
  await mockRecipeApi(page, { details });
  for (const width of [320, 375, 700, 701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of ['Soup', 'Superlong'.repeat(20)]) {
      details[recipeId] = { ...recipeDetail, name };
      await page.goto(`/recipes/${recipeId}`, { waitUntil: 'domcontentloaded' });
      const title = page.getByRole('heading', { level: 1 });
      const edit = page.getByRole('link', { name: 'Edit', exact: true });
      const add = page.getByRole('button', { name: 'Add to Grocery List', exact: true });
      const tags = page.getByRole('list', { name: 'Recipe tags' });
      if (width <= 700) {
        const trigger = page.getByRole('button', { name: 'Recipe actions' });
        await expect(trigger).toBeVisible();
        await expect(edit).toHaveCount(0);
        const [triggerBox, titleBox] = await Promise.all([trigger.boundingBox(), title.boundingBox()]);
        expect(Math.abs(triggerBox!.y - titleBox!.y)).toBeLessThan(3);
        expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(triggerBox!.x);
        const recipes = page.getByRole('link', { name: 'Back to Recipes', exact: true });
        const source = page.getByRole('link', { name: 'Original Recipe', exact: true });
        await expect(recipes).toHaveClass(/btn-secondary/);
        await expect(recipes).toHaveAttribute('href', '/recipes');
        await expect(source).toHaveClass(/btn-secondary/);
        await expect(source).toHaveAttribute('href', recipeDetail.sourceUrl!);
        await expect(source).toHaveAttribute('target', '_blank');
        await expect(source).toHaveAttribute('rel', 'noopener noreferrer');
        const [recipesBox, sourceBox, currentTitleBox] = await Promise.all([
          recipes.boundingBox(), source.boundingBox(), title.boundingBox(),
        ]);
        expect(recipesBox!.y).toBeGreaterThanOrEqual(currentTitleBox!.y + currentTitleBox!.height);
        expect(Math.abs(recipesBox!.y - sourceBox!.y)).toBeLessThan(2);
        expect(recipesBox!.x + recipesBox!.width).toBeLessThanOrEqual(sourceBox!.x);
        const buttonLayout = await page.locator('.recipe-heading-links').evaluate((element) => {
          const buttons = Array.from(element.querySelectorAll('a'));
          const bounds = buttons.map((button) => button.getBoundingClientRect());
          const container = element.getBoundingClientRect();
          return {
            left: bounds[0]!.left - container.left,
            right: container.right - bounds[1]!.right,
            widths: bounds.map((box) => box.width),
            heights: bounds.map((box) => box.height),
            fits: buttons.every((button) => button.scrollWidth <= button.clientWidth),
          };
        });
        expect(buttonLayout.left).toBeCloseTo(0, 0);
        expect(buttonLayout.right).toBeCloseTo(0, 0);
        expect(buttonLayout.widths[0]).toBeCloseTo(buttonLayout.widths[1]!, 0);
        expect(buttonLayout.heights[0]).toBeCloseTo(buttonLayout.heights[1]!, 0);
        expect(buttonLayout.fits).toBe(true);
        await trigger.click();
      }
      await expect(edit).toBeInViewport();
      await expect(edit).toHaveAttribute('href', `/recipes/${recipeId}/edit`);
      const [titleBox, editBox, addBox, tagsBox] = await Promise.all([
        title.boundingBox(), edit.boundingBox(), add.boundingBox(), tags.boundingBox(),
      ]);
      expect(titleBox).not.toBeNull();
      expect(editBox).not.toBeNull();
      expect(addBox).not.toBeNull();
      expect(tagsBox).not.toBeNull();
      expect(tagsBox!.y).toBeGreaterThanOrEqual(titleBox!.y + titleBox!.height);
      if (width > 700) {
        expect(editBox!.y).toBeGreaterThanOrEqual(tagsBox!.y + tagsBox!.height);
        expect(editBox!.x + editBox!.width).toBeLessThanOrEqual(addBox!.x);
        expect(Math.abs(editBox!.y - addBox!.y)).toBeLessThan(2);
      } else {
        expect(editBox!.y + editBox!.height).toBeLessThanOrEqual(addBox!.y);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
  details[recipeId] = { ...recipeDetail, tags: [] };
  await page.goto(`/recipes/${recipeId}`);
  await expect(page.getByRole('list', { name: 'Recipe tags' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}/edit$`));
});

test('mobile heading handles missing and unsafe original recipe sources', async ({ page }) => {
  const details = { [recipeId]: { ...recipeDetail, sourceUrl: null as string | null } };
  await mockRecipeApi(page, { details });
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(`/recipes/${recipeId}`);
  await expect(page.getByRole('link', { name: 'Back to Recipes', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Original Recipe' })).toHaveCount(0);
  details[recipeId] = { ...recipeDetail, sourceUrl: 'javascript:unsafe' };
  await page.goto(`/recipes/${recipeId}`);
  await expect(page.getByText('Link unavailable')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Original Recipe' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

for (const width of [375, 1280]) {
  test(`returns to Recipe List from the header after scrolling at ${width}px`, async ({ page }) => {
    await mockRecipeApi(page, {
      details: {
        [recipeId]: {
          ...recipeDetail,
          steps: Array.from({ length: 20 }, (_, position) => ({
            ...recipeDetail.steps[0]!,
            position,
          })),
        },
      },
    });
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/recipes/${recipeId}`);
    await page.getByRole('heading', { name: 'Step 20', exact: true }).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    if (width <= 700) {
      await page.getByTestId('mobile-menu-button').click();
    }
    const listLink = page.getByRole('link', { name: 'Recipe List', exact: true });
    await expect(listLink).not.toHaveAttribute('aria-current');
    await expect(listLink).not.toHaveClass(/app-navigation-link-active|flyout-link-active/);
    await listLink.click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(page.getByRole('heading', { name: 'Recipe List', exact: true })).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search recipes' })).toBeVisible();
  });
}

test('title-cases recipe and current Ingredient names while preserving other recipe text', async ({ page }) => {
  await mockRecipeApi(page);
  await page.goto(`/recipes/${recipeId}`);

  await expect(page.getByRole('heading', { name: 'Tofu Bowl' })).toBeVisible();
  await expect(page).toHaveTitle('Tofu Bowl – Recipe App');
  await expect(page.getByText('Firm Tofu', { exact: true })).toBeVisible();
  await expect(page.getByText('2-3')).toBeVisible();
  await expect(page.getByText('1/2')).toBeVisible();
  await expect(page.getByText('Mix gently.\nDo not overwork.')).toBeVisible();
  await expect(page.getByText('Serve warm.')).toBeVisible();
  await expect(page.getByText('<script>not executable</script>')).toBeVisible();
  await expect(page.locator('.recipe-detail-page script')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /delete|scale|duplicate/i })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'View original recipe source' }))
    .toHaveAttribute('href', recipeDetail.sourceUrl!);
  await expect(page.getByRole('link', { name: 'View original recipe source' }))
    .toHaveAttribute('rel', 'noopener noreferrer');
});

test('renders only valid absolute HTTP and HTTPS source URLs as external links', async ({ page }) => {
  const details = { [recipeId]: { ...recipeDetail, sourceUrl: 'javascript:alert(document.domain)' } };
  await mockRecipeApi(page, { details });
  await page.goto(`/recipes/${recipeId}`);

  await expect(page.getByText('javascript:alert(document.domain)', { exact: true })).toBeVisible();
  await expect(page.getByText('Link unavailable')).toBeVisible();
  await expect(page.getByRole('link', { name: /javascript:/i })).toHaveCount(0);

  for (const safeUrl of [
    'http://example.test/source',
    `https://example.test/${'long-recipe-path-'.repeat(20)}?source=original`,
  ]) {
    details[recipeId] = { ...recipeDetail, sourceUrl: safeUrl };
    await page.goto(`/recipes/${recipeId}`);
    await expect(page.getByRole('link', { name: 'View original recipe source' }))
      .toHaveAttribute('href', safeUrl);
    await expect(page.getByRole('link', { name: 'View original recipe source' }))
      .toHaveAttribute('rel', 'noopener noreferrer');
    await expect(page.getByText(safeUrl, { exact: true })).toHaveCount(0);
  }

  for (const unsafeUrl of [
    'https://[invalid',
    'data:text/html,unsafe',
    'https://user:password@example.test/private',
    ' https://example.test/space ',
  ]) {
    details[recipeId] = { ...recipeDetail, sourceUrl: unsafeUrl };
    await page.goto(`/recipes/${recipeId}`);
    await expect(page.getByText(unsafeUrl, { exact: true })).toBeVisible();
    await expect(page.getByText('Link unavailable')).toBeVisible();
    await expect(page.getByRole('link', { name: unsafeUrl })).toHaveCount(0);
  }
});

test('shows loading, retryable failures, and a distinct not-found state', async ({ page }) => {
  let releaseDetail: (() => void) | undefined;
  let shouldFail = true;
  await mockRecipeApi(page, {
    detailResponse: async (url) => {
      if (!url.pathname.endsWith(`/${recipeId}`)) {
        return { status: 404, body: { status: 404, title: 'Not Found' } };
      }
      if (shouldFail) {
        return await new Promise((resolve) => {
          releaseDetail = () => resolve({
            status: 503,
            body: { status: 503, title: 'Recipe service unavailable' },
          });
        });
      }
      return { status: 200, body: recipeDetail };
    },
  });
  await page.goto(`/recipes/${recipeId}`);

  await expect(page.getByRole('status')).toHaveText('Loading recipe…');
  releaseDetail?.();
  await expect(page.getByRole('alert')).toContainText('Recipe service unavailable');
  shouldFail = false;
  await page.getByRole('button', { name: 'Retry recipe' }).click();
  await expect(page.getByRole('heading', { name: 'Tofu Bowl' })).toBeVisible();

  await page.goto('/recipes/019a0000-0000-7000-8000-000000000003');
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.getByRole('heading', { name: 'Recipe not found' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to recipes' })).toHaveAttribute('href', '/recipes');
});

test('uses the authenticated image endpoint and shows readable recipe text when image delivery fails', async ({ page }) => {
  let failImage = true;
  const api = await mockRecipeApi(page, {
    imageResponse: async (route) => {
      await route.fulfill(failImage
        ? { status: 503, contentType: 'application/problem+json', json: { status: 503, title: 'Unavailable' } }
        : { status: 200, contentType: 'image/png', body: syntheticPngBytes });
    },
  });
  await page.goto(`/recipes/${recipeId}`);

  await expect(page.getByRole('heading', { name: 'Tofu Bowl' })).toBeVisible();
  await expect(page.getByText(/image.*(unavailable|could not load)/i)).toBeVisible();
  await expect(page.getByText('Mix gently.\nDo not overwork.')).toBeVisible();
  const initialImageRequestCount = api.imageRequests.length;
  expect(initialImageRequestCount).toBeGreaterThan(0);
  expect(api.imageRequests.every((path) => path === `/api/recipes/${recipeId}/image`)).toBe(true);

  failImage = false;
  await page.getByRole('button', { name: /retry image/i }).click();
  const image = page.getByRole('img', { name: 'Tofu Bowl recipe' });
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('width', '1');
  await expect(image).toHaveAttribute('height', '1');
  await expect(image).toHaveAttribute('src', /^blob:/);
  expect(api.imageRequests).toHaveLength(initialImageRequestCount + 1);
});

test('loads images only from the private app endpoint and fits responsive viewports', async ({ page }) => {
  const api = await mockRecipeApi(page);

  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/recipes/${recipeId}`);

    const image = page.getByRole('img', { name: 'Tofu Bowl recipe' });
    await expect(image).toBeVisible();
    expect(api.imageRequests.at(-1)).toBe(`/api/recipes/${recipeId}/image`);
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});

test('keeps desktop images compact beside the heading and preserves the mobile image order', async ({ page }) => {
  let releaseImage: (() => void) | undefined;
  await mockRecipeApi(page, {
    imageResponse: async (route) => {
      await new Promise<void>((resolve) => { releaseImage = resolve; });
      await route.fulfill({ status: 200, contentType: 'image/png', body: syntheticPngBytes });
    },
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/recipes/${recipeId}`);
  const frame = page.locator('.recipe-image-frame');
  await expect(page.getByText('Loading recipe image…')).toBeVisible();
  const loadingBounds = await frame.boundingBox();
  expect(loadingBounds).not.toBeNull();
  expect(loadingBounds!.width).toBeLessThanOrEqual(200);
  expect(loadingBounds!.height).toBeLessThanOrEqual(160);
  releaseImage?.();
  await expect(page.getByRole('img', { name: 'Tofu Bowl recipe' })).toBeVisible();
  await expect(frame).toHaveAttribute('aria-busy', 'false');
  expect(await frame.boundingBox()).toEqual(loadingBounds);

  for (const width of [701, 1280, 1920, 375, 700]) {
    await page.setViewportSize({ width, height: 900 });
    const { imageBounds, headingBounds, metadataBounds, stepsBounds } = await page
      .locator('.recipe-detail-page').evaluate((element) => {
        function bounds(selector: string) {
          const target = element.querySelector(selector);
          if (!target) {
            throw new Error(`Missing recipe layout element: ${selector}`);
          }
          const { x, y, width, height } = target.getBoundingClientRect();
          return { x, y, width, height };
        }
        return {
          imageBounds: bounds('.recipe-image-frame'),
          headingBounds: bounds('#recipe-detail-heading'),
          metadataBounds: bounds('.recipe-metadata'),
          stepsBounds: bounds('.recipe-steps'),
        };
      });
    expect(imageBounds).not.toBeNull();
    expect(headingBounds).not.toBeNull();
    expect(metadataBounds).not.toBeNull();
    expect(stepsBounds).not.toBeNull();
    if (width > 700) {
      expect(imageBounds!.width).toBeLessThanOrEqual(200);
      expect(imageBounds!.height).toBeLessThanOrEqual(160);
      expect(imageBounds!.x).toBeGreaterThanOrEqual(headingBounds!.x + headingBounds!.width);
      expect(metadataBounds!.y).toBeGreaterThanOrEqual(imageBounds!.y + imageBounds!.height);
      expect(imageBounds!.y).toBeLessThan(metadataBounds!.y);
    } else {
      expect(imageBounds!.y).toBeGreaterThanOrEqual(metadataBounds!.y + metadataBounds!.height);
      expect(imageBounds!.width).toBeCloseTo(metadataBounds!.width, 0);
    }
    expect(stepsBounds!.y, JSON.stringify({ width, imageBounds, metadataBounds, stepsBounds }))
      .toBeGreaterThanOrEqual(imageBounds!.y + imageBounds!.height);
    await expect(page.locator('.recipe-image')).toHaveCSS('object-fit', 'contain');
  }
});

test('shows a neutral placeholder without image requests when a recipe has no image', async ({ page }) => {
  const api = await mockRecipeApi(page, {
    details: { [recipeId]: { ...recipeDetail, image: null } },
  });
  for (const width of [375, 700, 701, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/recipes/${recipeId}`);
    await expect(page.getByRole('heading', { name: 'Tofu Bowl' })).toBeVisible();
    const placeholder = page.getByRole('img', { name: 'No recipe image', exact: true });
    await expect(placeholder).toBeVisible();
    await expect(placeholder.locator('.recipe-image-placeholder-icon svg')).toBeVisible();
    await expect(page.locator('.recipe-detail-page img')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /retry image|upload|replace/i })).toHaveCount(0);
    await expect(page.getByText('Serve warm.')).toBeVisible();
    const bounds = await page.locator('.recipe-overview').evaluate((element) => {
      const image = element.querySelector('.recipe-image-frame')!.getBoundingClientRect();
      const metadata = element.querySelector('.recipe-metadata')!.getBoundingClientRect();
      return {
        image: { x: image.x, y: image.y, width: image.width, height: image.height },
        metadata: { y: metadata.y, width: metadata.width, height: metadata.height },
      };
    });
    if (width > 700) {
      expect(bounds.image.width).toBeLessThanOrEqual(200);
      expect(bounds.image.height).toBeLessThanOrEqual(160);
      expect(bounds.metadata.y).toBeGreaterThanOrEqual(bounds.image.y + bounds.image.height);
    } else {
      expect(bounds.image.width).toBeCloseTo(bounds.metadata.width, 0);
      expect(bounds.image.y).toBeGreaterThanOrEqual(bounds.metadata.y + bounds.metadata.height);
    }
  }
  expect(api.imageRequests).toHaveLength(0);
});

test('rejects legacy identifiers and malformed detail URLs without capturing reserved recipe routes', async ({ page }) => {
  await mockRecipeApi(page);
  await mockIngredientApi(page, []);
  await page.goto('/recipes/legacy-recipe-id');
  await expect(page.getByRole('heading', { name: /not found/i })).toBeVisible();

  await page.goto('/recipes/not-a-guid');
  await expect(page.getByRole('heading', { name: /not found/i })).toBeVisible();

  await page.goto('/recipes/new');
  await expect(page.getByRole('heading', { name: 'Add Recipe' })).toBeVisible();
  await page.goto('/recipes/archived');
  await expect(page.getByRole('heading', { name: 'Archived Recipes' })).toBeVisible();
});

test('renders detail content without horizontal overflow at mobile and desktop widths', async ({ page }) => {
  await mockRecipeApi(page);

  for (const width of [375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/recipes/${recipeId}`);
    await expect(page.getByRole('heading', { name: 'Tofu Bowl' })).toBeVisible();
    expect(await page.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  }
});
