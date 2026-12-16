import { expect, test } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import {
  mockRecipeApi,
  recipeDetail,
  recipeId,
  syntheticPngBytes,
} from '../support/mockRecipeApi.ts';

test.beforeEach(async ({ page }) => {
  await mockAuthApi(page, { hasSession: true });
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
  await expect(page.locator('#recipe-detail-heading + .recipe-source')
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

test('shows the back link only on mobile and gives tags a primary-colour border', async ({ page }) => {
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
  await expect(badge).toHaveCSS('border-top-width', '1px');
  await expect(badge).toHaveCSS('border-top-style', 'solid');
  await expect(badge).toHaveCSS('border-top-color', 'rgb(74, 124, 89)');
  await expect(badge).toHaveCSS('color', 'rgb(30, 30, 30)');
  await expect(badge).toHaveCSS('background-color', 'rgb(238, 241, 237)');
});

test('places Edit beside short desktop titles and at the top of wrapped titles', async ({ page }) => {
  const details = { [recipeId]: { ...recipeDetail, name: 'Soup' } };
  await mockRecipeApi(page, { details });
  for (const width of [701, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const name of [
      'Soup',
      'Extraordinary '.repeat(12).trim(),
      'Superlong'.repeat(20),
    ]) {
      details[recipeId] = { ...recipeDetail, name };
      await page.goto(`/recipes/${recipeId}`);
      const title = page.getByRole('heading', { level: 1 });
      const edit = page.getByRole('link', { name: 'Edit', exact: true });
      const image = page.locator('.recipe-image-frame');
      await expect(edit).toBeInViewport();
      await expect(edit).toHaveAttribute('href', `/recipes/${recipeId}/edit`);
      const [titleBox, editBox, imageBox] = await Promise.all([
        title.boundingBox(), edit.boundingBox(), image.boundingBox(),
      ]);
      expect(titleBox).not.toBeNull();
      expect(editBox).not.toBeNull();
      expect(imageBox).not.toBeNull();
      expect(editBox!.x).toBeGreaterThanOrEqual(titleBox!.x + titleBox!.width);
      expect(editBox!.x - (titleBox!.x + titleBox!.width)).toBeLessThanOrEqual(16);
      expect(editBox!.x + editBox!.width).toBeLessThanOrEqual(imageBox!.x);
      expect(Math.abs(editBox!.y - titleBox!.y)).toBeLessThan(5);
      if (name !== 'Soup') {
        const lineHeight = await title.evaluate((element) => Number.parseFloat(getComputedStyle(element).lineHeight));
        expect(titleBox!.height).toBeGreaterThan(lineHeight * 1.5);
        const headingBox = await page.locator('.recipe-heading').boundingBox();
        expect(editBox!.x + editBox!.width).toBeCloseTo(headingBox!.x + headingBox!.width, 1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
  await page.getByRole('link', { name: 'Edit', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}/edit$`));
});

test('keeps Edit beside Back to recipes on mobile', async ({ page }) => {
  await mockRecipeApi(page);
  for (const width of [320, 700]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/recipes/${recipeId}`);
    const back = page.getByRole('link', { name: 'Back to recipes' });
    const edit = page.getByRole('link', { name: 'Edit', exact: true });
    await expect(edit).toBeInViewport();
    const [backBox, editBox, titleBox] = await Promise.all([
      back.boundingBox(), edit.boundingBox(), page.getByRole('heading', { level: 1 }).boundingBox(),
    ]);
    expect(backBox).not.toBeNull();
    expect(editBox).not.toBeNull();
    expect(titleBox).not.toBeNull();
    expect(editBox!.x).toBeGreaterThan(backBox!.x + backBox!.width);
    expect(Math.abs(editBox!.y + editBox!.height / 2 - backBox!.y - backBox!.height / 2)).toBeLessThan(1);
    expect(titleBox!.y).toBeGreaterThanOrEqual(editBox!.y + editBox!.height);
  }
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
  await expect(page.getByRole('button', { name: /edit|delete|archive|scale|duplicate/i })).toHaveCount(0);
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
    await expect(page.getByRole('img', { name: 'No recipe image', exact: true })).toBeVisible();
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
