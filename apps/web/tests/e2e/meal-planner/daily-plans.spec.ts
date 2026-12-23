import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { mockAuthApi } from '../support/mockAuthApi.ts';
import { recipeSummary } from '../support/mockRecipeApi.ts';

const start = '2026-12-19';
const end = '2026-12-25';
const recipeId = '019a0000-0000-7000-8000-000000000001';

interface SeedOccurrence {
  id: string;
  recipeId: string;
  name: string;
  isArchived: boolean;
  isAvailable: boolean;
  mealType: 'lunch' | 'dinner';
  position: number;
}

interface SeedDay {
  date: string;
  note?: string | null;
  occurrences?: SeedOccurrence[];
}

interface MockOptions {
  seedDays?: SeedDay[];
  groceryOccurrenceIds?: string[];
  failFirstNoteWrite?: boolean;
}

function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  const current = new Date(`${from}T00:00:00Z`);
  const last = new Date(`${to}T00:00:00Z`);
  while (current <= last) {
    dates.push(current.toISOString().slice(0, 10));
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return dates;
}

function emptyDay(date: string): {
  id: string | null;
  date: string;
  note: string | null;
  version: number | null;
  occurrences: SeedOccurrence[];
} {
  return { id: null, date, note: null, version: null, occurrences: [] as SeedOccurrence[] };
}

function problem(status: number, title: string) {
  return {
    status,
    contentType: 'application/problem+json',
    body: JSON.stringify({ status, title }),
  };
}

async function installApiMocks(page: Page, options: MockOptions = {}) {
  const days = new Map<string, ReturnType<typeof emptyDay>>((options.seedDays ?? []).map((day) => [day.date, {
    id: '019a0000-0000-7000-8000-000000000020',
    date: day.date,
    note: day.note ?? null,
    version: 1,
    occurrences: day.occurrences ?? [],
  }]));
  const groceryOccurrenceIds = [...(options.groceryOccurrenceIds ?? [])];
  const clearRequests: Record<string, unknown>[] = [];
  let occurrenceSequence = 30;
  let groceryListVersion = groceryOccurrenceIds.length;
  let failNoteWrite = options.failFirstNoteWrite ?? false;

  function getRange(from: string, to: string) {
    return {
      from,
      to,
      days: datesBetween(from, to).map((date) => days.get(date) ?? emptyDay(date)),
    };
  }

  await page.route('**/api/meal-planner**', async (route: Route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith('/preference')) {
      await route.fulfill({ json: { weekStart: 'saturday', version: 0 } });
      return;
    }
    if (path.endsWith('/clear-preview')) {
      const from = url.searchParams.get('start') ?? start;
      const to = url.searchParams.get('end') ?? end;
      const matches = getRange(from, to).days.flatMap((day) => day.occurrences)
        .filter((occurrence) => groceryOccurrenceIds.includes(occurrence.id))
        .map((occurrence) => ({
          occurrenceId: occurrence.id,
          recipeId: occurrence.recipeId,
          recipeName: occurrence.name,
          outstandingContributionCount: 1,
        }));
      await route.fulfill({ json: {
        start: from,
        end: to,
        plan: getRange(from, to),
        groceryListVersion,
        groceryMatches: matches,
      } });
      return;
    }
    if (path === '/api/meal-planner' && route.request().method() === 'GET') {
      await route.fulfill({ json: getRange(
        url.searchParams.get('from') ?? start,
        url.searchParams.get('to') ?? end,
      ) });
      return;
    }
    const recipeDay = path.match(/\/days\/(\d{4}-\d{2}-\d{2})\/recipes$/);
    if (recipeDay && route.request().method() === 'POST') {
      const date = recipeDay[1]!;
      const body = route.request().postDataJSON() as {
        recipeId: string;
        mealType?: 'lunch' | 'dinner';
      };
      const mealType = body.mealType ?? 'dinner';
      const previous = days.get(date) ?? emptyDay(date);
      const occurrence: SeedOccurrence = {
        id: `019a0000-0000-7000-8000-${String(++occurrenceSequence).padStart(12, '0')}`,
        recipeId: body.recipeId,
        name: 'tomato soup',
        isArchived: false,
        isAvailable: true,
        mealType,
        position: previous.occurrences.filter((item) => item.mealType === mealType).length,
      };
      const updated = {
        ...previous,
        id: previous.id ?? '019a0000-0000-7000-8000-000000000020',
        version: (previous.version ?? 0) + 1,
        occurrences: [...previous.occurrences, occurrence],
      };
      days.set(date, updated);
      await route.fulfill({ json: updated });
      return;
    }
    if (recipeDay && route.request().method() === 'DELETE') {
      const date = recipeDay[1]!;
      const body = route.request().postDataJSON() as { occurrenceId: string };
      const previous = days.get(date) ?? emptyDay(date);
      const updated = {
        ...previous,
        version: (previous.version ?? 0) + 1,
        occurrences: previous.occurrences.filter((item) => item.id !== body.occurrenceId),
      };
      days.set(date, updated);
      await route.fulfill({ json: updated });
      return;
    }
    const noteDay = path.match(/\/days\/(\d{4}-\d{2}-\d{2})\/note$/);
    if (noteDay && route.request().method() === 'PUT') {
      if (failNoteWrite) {
        failNoteWrite = false;
        await route.fulfill(problem(500, 'The note could not be saved.'));
        return;
      }
      const date = noteDay[1]!;
      const body = route.request().postDataJSON() as { note: string | null };
      const previous = days.get(date) ?? emptyDay(date);
      const updated = {
        ...previous,
        id: previous.id ?? '019a0000-0000-7000-8000-000000000020',
        version: (previous.version ?? 0) + 1,
        note: body.note,
      };
      days.set(date, updated);
      await route.fulfill({ json: updated });
      return;
    }
    if (path === '/api/meal-planner/clear' && route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      clearRequests.push(body);
      for (const date of datesBetween(start, end)) {
        days.set(date, { ...emptyDay(date), id: '019a0000-0000-7000-8000-000000000020', version: 2 });
      }
      await route.fulfill({ json: getRange(start, end) });
      return;
    }
    await route.fulfill({ status: 404 });
  });

  await page.route('**/api/recipes**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/recipes/authoring-options') {
      await route.fulfill({ json: { tags: ['Quick', 'Vegetarian'], units: [], sources: [] } });
      return;
    }
    if (url.pathname === '/api/recipes') {
      const currentPage = Number(url.searchParams.get('page') ?? '1');
      const items = currentPage === 1
        ? Array.from({ length: 25 }, (_, index) => recipeSummary({
          id: index === 0
            ? recipeId
            : `019a0000-0000-7000-8000-${String(index + 100).padStart(12, '0')}`,
          name: index === 0 ? 'tomato soup' : `recipe ${index + 1}`,
        }))
        : [recipeSummary({
          id: '019a0000-0000-7000-8000-000000000126',
          name: 'recipe 26',
        })];
      await route.fulfill({ json: {
        items,
        totalCount: 26,
        page: currentPage,
        pageSize: 25,
      } });
      return;
    }
    await route.fulfill({ json: {
      id: recipeId,
      name: 'tomato soup',
      sourceText: null,
      sourceUrl: null,
      servingsText: null,
      prepTimeText: null,
      cookTimeText: null,
      dateAddedAtUtc: null,
      isFavourite: false,
      version: 1,
      tags: [],
      steps: [],
      image: null,
    } });
  });

  await page.route('**/api/grocery-list', async (route) => {
    await route.fulfill({ json: { id: null, version: groceryListVersion, completedItemCount: 0, items: [] } });
  });
  await page.route('**/api/grocery-list/recipes/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/preview')) {
      await route.fulfill({ json: {
        recipeId,
        recipeName: 'tomato soup',
        recipeVersion: 1,
        ingredientFingerprint: 'A'.repeat(64),
        groceryListId: null,
        listVersion: groceryListVersion,
        hasOutstandingAddition: groceryListVersion > 0,
        included: [{
          recipeStepId: '019a0000-0000-7000-8000-000000000021',
          stepPosition: 0,
          recipeStepItemId: '019a0000-0000-7000-8000-000000000022',
          itemPosition: 0,
          ingredientId: '019a0000-0000-7000-8000-000000000023',
          ingredientName: 'tomato',
          ingredientIsArchived: false,
          originalNameText: 'tomato',
          originalAmountText: '1',
          originalUnitText: 'item',
          originalNotesText: null,
          interpretationStatus: 'known',
          interpretedAmount: 1,
          dimension: 'count',
          canonicalUnit: 'item',
          countLabel: 'item',
          unresolvedReason: null,
        }],
        excluded: [{ stepPosition: 0, itemPosition: 1, text: 'water', reason: 'ineligible ingredient' }],
      } });
      return;
    }
    const body = route.request().postDataJSON() as { mealPlanRecipeOccurrenceId: string };
    groceryOccurrenceIds.push(body.mealPlanRecipeOccurrenceId);
    groceryListVersion += 1;
    await route.fulfill({
      status: 201,
      json: {
        commandId: '019a0000-0000-7000-8000-000000000024',
        resultListVersion: groceryListVersion,
        resultIds: [],
      },
    });
  });

  await mockAuthApi(page, { hasSession: true });
  return { groceryOccurrenceIds, clearRequests, days };
}

test('highlights an existing grocery recipe in its collapsed header on desktop and mobile', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  const occurrenceId = '019a0000-0000-7000-8000-000000000031';
  await installApiMocks(page, {
    groceryOccurrenceIds: [occurrenceId],
    seedDays: [{
      date: start,
      occurrences: [{
        id: occurrenceId, recipeId, name: 'tomato soup', isArchived: false, isAvailable: true,
        mealType: 'lunch', position: 0,
      }],
    }],
  });
  await page.goto('/meal-planner');
  await page.getByRole('button', { name: 'Add all to Grocery List' }).click();
  const row = page.getByRole('dialog', { name: 'Add Recipes to Grocery List' })
    .locator('.meal-planner-bulk-add-review-item');
  const summary = row.locator('summary');
  const name = summary.getByText('Tomato Soup');
  const warning = summary.getByText('Already on Grocery List');
  await expect(warning).toBeVisible();
  await expect(row.locator('details')).not.toHaveAttribute('open');
  await expect(summary.locator('svg.lucide-triangle-alert')).toBeVisible();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const [nameBox, warningBox, border] = await Promise.all([
      name.boundingBox(),
      warning.boundingBox(),
      row.evaluate((element) => ({
        actual: getComputedStyle(element).borderTopColor,
        expected: getComputedStyle(element).getPropertyValue('--color-information-banner-border').trim(),
      })),
    ]);
    expect(nameBox).not.toBeNull();
    expect(warningBox).not.toBeNull();
    expect(warningBox!.y).toBeGreaterThanOrEqual(nameBox!.y + nameBox!.height);
    expect(border.actual).toBe(await row.evaluate((element) => {
      const probe = document.createElement('span');
      probe.style.color = getComputedStyle(element).getPropertyValue('--color-information-banner-border');
      element.appendChild(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }));
    expect(border.expected).not.toBe('');
  }
});

test('adds every planned occurrence in date and meal order without another repeat confirmation', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  const lunchId = '019a0000-0000-7000-8000-000000000031';
  const dinnerId = '019a0000-0000-7000-8000-000000000032';
  const { groceryOccurrenceIds, days } = await installApiMocks(page, {
    seedDays: [{
      date: start,
      occurrences: [
        {
          id: dinnerId, recipeId, name: 'tomato soup', isArchived: false, isAvailable: true,
          mealType: 'dinner', position: 0,
        },
        {
          id: lunchId, recipeId, name: 'tomato soup', isArchived: false, isAvailable: true,
          mealType: 'lunch', position: 0,
        },
      ],
    }],
  });
  await page.goto('/meal-planner');

  await page.getByRole('button', { name: 'Add all to Grocery List' }).click();
  const review = page.getByRole('dialog', { name: 'Add Recipes to Grocery List' });
  await expect(review.getByRole('listitem')).toHaveCount(2);
  const firstAccordion = review.locator('details').first();
  await expect(firstAccordion).not.toHaveAttribute('open');
  await firstAccordion.locator('summary').click();
  const includedIngredient = firstAccordion.locator('.meal-planner-bulk-add-ingredients li');
  await expect(includedIngredient.locator('.meal-planner-bulk-add-ingredient-name')).toHaveText('Tomato');
  await expect(includedIngredient.locator('.meal-planner-bulk-add-ingredient-amount')).toHaveText('1 item');
  await expect(includedIngredient.locator('strong')).toHaveCount(0);
  await expect(firstAccordion).not.toContainText('water');
  const firstReviewRow = review.locator('.meal-planner-bulk-add-review-item').first();
  const amount = includedIngredient.locator('.meal-planner-bulk-add-ingredient-amount');
  const deleteButton = firstReviewRow.getByRole('button', { name: 'Exclude Tomato Soup from Grocery List' });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const [amountBox, deleteBox, ingredientBox] = await Promise.all([
      amount.boundingBox(),
      deleteButton.boundingBox(),
      includedIngredient.boundingBox(),
    ]);
    expect(amountBox).not.toBeNull();
    expect(deleteBox).not.toBeNull();
    expect(ingredientBox).not.toBeNull();
    expect(Math.abs(
      (amountBox!.x + amountBox!.width) - (deleteBox!.x + deleteBox!.width),
    )).toBeLessThan(2);
    expect(ingredientBox!.y).toBeGreaterThan(deleteBox!.y + deleteBox!.height + 4);
  }
  await expect(review.getByText('— Repeated in this week')).toBeVisible();
  await review.getByRole('button', { name: 'Add to Grocery List' }).click();

  const results = page.getByRole('dialog', { name: 'Grocery List results' });
  await expect(results.getByRole('listitem')).toHaveCount(2);
  await expect(results.getByRole('img', { name: 'Added to Grocery List' })).toHaveCount(2);
  const progress = results.getByRole('progressbar', { name: 'Recipe addition progress' });
  await expect(progress).toHaveAttribute('value', '2');
  const [progressBox, doneBox] = await Promise.all([
    progress.boundingBox(),
    results.getByRole('button', { name: 'Done' }).boundingBox(),
  ]);
  expect(progressBox).not.toBeNull();
  expect(doneBox).not.toBeNull();
  const progressCenterY = progressBox!.y + progressBox!.height / 2;
  const doneCenterY = doneBox!.y + doneBox!.height / 2;
  expect(Math.abs(progressCenterY - doneCenterY)).toBeLessThan(8);
  expect(groceryOccurrenceIds).toEqual([lunchId, dinnerId]);
  expect(days.get(start)?.occurrences).toHaveLength(2);
});

for (const viewport of [{ width: 1280, height: 1400 }, { width: 390, height: 1200 }]) {
  for (const meal of ['lunch', 'dinner'] as const) {
    test(`empty ${meal} dropzone has room around its contents at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
      await installApiMocks(page, { seedDays: [{
        date: start,
        occurrences: [{
          id: '019a0000-0000-7000-8000-000000000025',
          recipeId,
          name: 'tomato soup',
          isArchived: true,
          isAvailable: true,
          mealType: meal === 'lunch' ? 'dinner' : 'lunch',
          position: 0,
        }],
      }] });
      await page.goto('/meal-planner');
      const day = page.getByRole('article').filter({ has: page.locator(`time[datetime="${start}"]`) });
      const section = day.getByRole('region', { name: meal === 'lunch' ? 'Lunch' : 'Dinner' });
      const handle = day.getByRole('button', { name: 'Drag Tomato Soup recipe' });
      const heading = section.getByRole('heading');
      const button = section.getByRole('button', { name: `Add ${meal} recipe` });
      await expect(handle).toBeVisible();
      const before = (await section.boundingBox())!;
      const source = (await handle.boundingBox())!;
      const target = (await section.boundingBox())!;
      const from = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
      const to = { x: target.x + target.width / 2, y: target.y + target.height / 2 };

      if (viewport.width < 700) {
        const client = await page.context().newCDPSession(page);
        await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
        await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
      } else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 10 });
        await page.mouse.move(to.x, to.y);
      }

      await expect(section).toHaveAttribute('data-drop-indicator', 'target');
      await expect(section).toHaveCSS('box-shadow', /inset/);
      const box = (await section.boundingBox())!;
      const headingBox = (await heading.boundingBox())!;
      const buttonBox = (await button.boundingBox())!;
      expect(box.width).toBeCloseTo(before.width, 0);
      expect(box.height).toBeCloseTo(before.height, 0);
      expect(headingBox.y - box.y).toBeGreaterThanOrEqual(12);
      expect(headingBox.y - box.y).toBeLessThanOrEqual(15);
      expect(headingBox.x - box.x).toBeGreaterThanOrEqual(8);
      expect(buttonBox.x - box.x).toBeGreaterThanOrEqual(8);
      expect(box.x + box.width - buttonBox.x - buttonBox.width).toBeGreaterThanOrEqual(8);
      expect(box.y + box.height - buttonBox.y - buttonBox.height).toBeGreaterThanOrEqual(8);
      if (meal === 'lunch') {
        const header = (await day.getByRole('button', { name: 'Collapse the Saturday card' }).boundingBox())!;
        expect(box.y - header.y - header.height).toBeGreaterThanOrEqual(8);
      } else {
        const lunchButton = (await day.getByRole('region', { name: 'Lunch' })
          .getByRole('button', { name: 'Add another recipe' }).boundingBox())!;
        expect(box.y - lunchButton.y - lunchButton.height).toBeGreaterThanOrEqual(8);
      }
    });
  }
}

async function expectNoteDropzoneSpacing(note: Locator) {
  const box = (await note.boundingBox())!;
  const heading = (await note.getByRole('heading', { name: 'Note' }).boundingBox())!;
  expect(heading.x - box.x).toBeGreaterThanOrEqual(8);
  for (const button of await note.getByRole('button').all()) {
    const bounds = (await button.boundingBox())!;
    expect(bounds.x - box.x).toBeGreaterThanOrEqual(8);
    expect(box.x + box.width - bounds.x - bounds.width).toBeGreaterThanOrEqual(8);
    expect(box.y + box.height - bounds.y - bounds.height).toBeGreaterThanOrEqual(8);
  }
}

test('anchors notes to desktop card bottoms without adding mobile whitespace', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  const occurrences: SeedOccurrence[] = Array.from({ length: 3 }, (_, index) => ({
    id: `019a0000-0000-7000-8000-00000000003${index}`,
    recipeId,
    name: 'Planned recipe',
    isArchived: false,
    isAvailable: true,
    mealType: index === 0 ? 'lunch' : 'dinner',
    position: index,
  }));
  await installApiMocks(page, { seedDays: [
    { date: start, note: 'Remember the picnic', occurrences },
    { date: '2026-12-20', note: 'Remember the picnic', occurrences: [occurrences[0]!] },
  ] });
  await page.goto('/meal-planner');
  await page.evaluate(() => document.fonts.ready);
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(7);
  for (const width of [1280, 701, 700, 390]) {
    await page.setViewportSize({ width, height: 1200 });
    for (const card of (await cards.all()).slice(0, 3)) {
      const cardBox = (await card.boundingBox())!;
      const note = card.getByRole('region', { name: 'Day note' });
      const noteBox = (await note.boundingBox())!;
      const dinnerBox = (await card.getByRole('region', { name: 'Dinner' }).boundingBox())!;
      const border = await card.evaluate((element) => parseFloat(getComputedStyle(element).borderBottomWidth));
      expect(cardBox.y + cardBox.height - noteBox.y - noteBox.height).toBeCloseTo(12 + border, 0);
      const gap = noteBox.y - dinnerBox.y - dinnerBox.height;
      if (width > 700) {
        expect(gap).toBeGreaterThanOrEqual(16);
      } else {
        expect(gap).toBeCloseTo(16, 0);
      }
    }
  }
});

for (const width of [1280, 390]) {
  test(`collapsed day cards have flush headers at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1200 });
    await page.clock.setFixedTime(new Date('2026-12-22T00:00:00Z'));
    await installApiMocks(page, { seedDays: [
      { date: start, note: 'Saturday note' },
      { date: '2026-12-21', note: 'Monday note' },
    ] });
    await page.goto('/meal-planner');
    const cards = page.getByRole('article');
    await expect(cards).toHaveCount(7);
    for (const card of await cards.all()) {
      const header = card.locator('.meal-planner-card-header');
      if (await header.getAttribute('aria-expanded') === 'true') await header.click();
    }

    for (const card of await cards.all()) {
      const header = card.locator('.meal-planner-card-header');
      await expect(header).toHaveAttribute('aria-expanded', 'false');
      await expect(card.locator('[aria-label="Has note"]')).toHaveCount(0);
      const cardBox = (await card.boundingBox())!;
      const headerBox = (await header.boundingBox())!;
      const bottomBorder = await card.evaluate((element) => parseFloat(getComputedStyle(element).borderBottomWidth));
      expect(cardBox.y + cardBox.height - headerBox.y - headerBox.height).toBeCloseTo(bottomBorder, 1);
    }

    const saturday = cards.filter({ has: page.locator(`time[datetime="${start}"]`) });
    await saturday.getByRole('button', { name: 'Expand the Saturday card' }).click();
    await expect(saturday.getByText('Saturday note')).toBeVisible();
  });
}

test('highlights valid planner drop targets while dragging', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  const occurrence: SeedOccurrence = {
    id: '019a0000-0000-7000-8000-000000000025',
    recipeId,
    name: 'tomato soup',
    isArchived: true,
    isAvailable: true,
    mealType: 'dinner',
    position: 0,
  };
  await installApiMocks(page, {
    seedDays: [
      { date: start, note: 'First note', occurrences: [occurrence] },
      {
        date: '2026-12-20',
        note: 'Second note',
        occurrences: [{ ...occurrence, id: '019a0000-0000-7000-8000-000000000026' }],
      },
    ],
  });
  await page.goto('/meal-planner');
  await page.evaluate(() => {
    const original = DataTransfer.prototype.setDragImage;
    DataTransfer.prototype.setDragImage = function (element, x, y) {
      document.documentElement.dataset.testDragImage = element.className;
      original.call(this, element, x, y);
    };
  });
  const source = page.getByRole('article').filter({ has: page.locator(`time[datetime="${start}"]`) });
  const target = page.getByRole('article').filter({ has: page.locator('time[datetime="2026-12-20"]') });
  await expect(source).toBeVisible();

  async function dragOver(sourceBox: { x: number; y: number; width: number; height: number },
    targetBox: { x: number; y: number; width: number; height: number }) {
    await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2, { steps: 10 });
    await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + targetBox.height / 2);
  }

  const dayHandle = await source.getByRole('button', { name: 'Drag Saturday day' }).boundingBox();
  const targetHeader = await target.getByRole('button', { name: 'Collapse the Sunday card' }).boundingBox();
  expect(dayHandle).not.toBeNull();
  expect(targetHeader).not.toBeNull();
  await dragOver(dayHandle!, targetHeader!);
  await expect(target).toHaveAttribute('data-drop-indicator', 'target');
  await expect(target).toHaveCSS('box-shadow', /inset/);
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await expect(target).not.toHaveAttribute('data-drop-indicator');

  const noteHandle = await source.getByRole('button', { name: 'Drag day note' }).boundingBox();
  expect(await source.getByRole('button', { name: 'Drag day note' })
    .evaluate((element) => getComputedStyle(element, '::before').content)).toBe('"⋮⋮"');
  const targetNote = target.getByRole('region', { name: 'Day note' });
  const noteBox = await targetNote.boundingBox();
  expect(noteHandle).not.toBeNull();
  expect(noteBox).not.toBeNull();
  await dragOver(noteHandle!, noteBox!);
  await expect(targetNote).toHaveAttribute('data-drop-indicator', 'target');
  await expect(targetNote).toHaveCSS('box-shadow', /inset/);
  await expectNoteDropzoneSpacing(targetNote);
  expect((await targetNote.boundingBox())!.height).toBeCloseTo(noteBox!.height, 0);
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await expect(targetNote).not.toHaveAttribute('data-drop-indicator');

  const sourceRecipe = source.getByRole('listitem').filter({ hasText: 'Tomato Soup' });
  const targetRecipe = target.getByRole('listitem').filter({ hasText: 'Tomato Soup' });
  const sourceRecipeBox = await sourceRecipe.getByRole('button', { name: 'Drag Tomato Soup recipe' }).boundingBox();
  const targetRecipeBox = await targetRecipe.boundingBox();
  expect(sourceRecipeBox).not.toBeNull();
  expect(targetRecipeBox).not.toBeNull();
  await dragOver(
    sourceRecipeBox!,
    { x: targetRecipeBox!.x + targetRecipeBox!.width - 6, y: targetRecipeBox!.y + 3, width: 3, height: 3 },
  );
  await expect(page.locator('html')).toHaveAttribute('data-test-drag-image', /meal-planner-recipe-item/);
  await expect(targetRecipe).toHaveAttribute('data-drop-indicator', 'target');
  await expect(targetRecipe).toHaveCSS('box-shadow', /inset/);
  const targetLunch = target.getByRole('region', { name: 'Lunch' });
  const lunchBox = await targetLunch.boundingBox();
  expect(lunchBox).not.toBeNull();
  await page.mouse.move(lunchBox!.x + lunchBox!.width / 2, lunchBox!.y + lunchBox!.height / 2, { steps: 10 });
  await page.mouse.move(lunchBox!.x + lunchBox!.width / 2, lunchBox!.y + lunchBox!.height / 2);
  await expect(targetLunch).toHaveAttribute('data-drop-indicator', 'target');
  await expect(targetRecipe).not.toHaveAttribute('data-drop-indicator');
  await page.mouse.move(5, 5);
  await page.mouse.up();
  await expect(targetLunch).not.toHaveAttribute('data-drop-indicator');
});

test('moves a planned recipe with its mobile touch handle and cancels safely', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1200 });
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const occurrence: SeedOccurrence = {
    id: '019a0000-0000-7000-8000-000000000025',
    recipeId,
    name: 'tomato soup',
    isArchived: true,
    isAvailable: true,
    mealType: 'dinner',
    position: 0,
  };
  const other: SeedOccurrence = {
    ...occurrence,
    id: '019a0000-0000-7000-8000-000000000026',
    name: 'noodle soup',
    position: 1,
  };
  const mocks = await installApiMocks(page, { seedDays: [{ date: start, occurrences: [occurrence, other] }] });
  const requests: Record<string, unknown>[] = [];
  await page.route('**/api/meal-planner/moves/recipes', async (route) => {
    requests.push(route.request().postDataJSON() as Record<string, unknown>);
    const updated = {
      ...mocks.days.get(start)!,
      version: 2,
      occurrences: [{ ...occurrence, mealType: 'lunch' as const }, other],
    };
    mocks.days.set(start, updated);
    await route.fulfill({ json: { from: start, to: start, days: [updated] } });
  });
  const swaps: Record<string, unknown>[] = [];
  await page.route('**/api/meal-planner/swaps/recipes', async (route) => {
    swaps.push(route.request().postDataJSON() as Record<string, unknown>);
    const updated = {
      ...mocks.days.get(start)!,
      version: 3,
      occurrences: [
        { ...other, mealType: 'lunch' as const, position: 0 },
        { ...occurrence, mealType: 'dinner' as const },
      ],
    };
    mocks.days.set(start, updated);
    await route.fulfill({ json: { from: start, to: start, days: [updated] } });
  });
  await page.goto('/meal-planner');
  const day = page.getByRole('article').filter({ has: page.locator(`time[datetime="${start}"]`) });
  const handle = day.getByRole('button', { name: 'Drag Tomato Soup recipe' });
  const lunch = day.getByRole('region', { name: 'Lunch' });
  await expect(handle).toBeVisible();
  const handleBox = (await handle.boundingBox())!;
  const recipeBox = (await day.getByRole('listitem').filter({ hasText: 'Tomato Soup' }).boundingBox())!;
  const lunchBox = (await lunch.boundingBox())!;
  const from = { x: handleBox.x + handleBox.width / 2, y: handleBox.y + handleBox.height / 2 };
  const to = { x: lunchBox.x + lunchBox.width / 2, y: lunchBox.y + lunchBox.height / 2 };

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
  const preview = page.getByTestId('drag-container-preview');
  await expect(preview.locator('.meal-planner-recipe-item')).toContainText('Tomato Soup');
  await expect(preview).toHaveAttribute('aria-hidden', 'true');
  await expect(preview).toHaveCSS('opacity', '0.65');
  const previewBox = (await preview.locator('.meal-planner-recipe-item').boundingBox())!;
  expect(previewBox.width).toBeCloseTo(recipeBox.width, 0);
  expect(previewBox.height).toBeCloseTo(recipeBox.height, 0);
  await expect(lunch).toHaveAttribute('data-drop-indicator', 'target');
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect(preview).toHaveCount(0);
  await expect(lunch).not.toHaveAttribute('data-drop-indicator');
  expect(requests).toHaveLength(0);

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
  await expect(lunch).toHaveAttribute('data-drop-indicator', 'target');
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(lunch.getByText('Tomato Soup')).toBeVisible();
  expect(requests).toEqual([expect.objectContaining({
    occurrenceId: occurrence.id,
    targetDate: start,
    targetMealType: 'lunch',
    sourceVersion: 1,
    targetVersion: 1,
  })]);

  const movedHandle = lunch.getByRole('button', { name: 'Drag Tomato Soup recipe' });
  const targetRecipe = day.getByRole('listitem').filter({ hasText: 'Noodle Soup' });
  const movedBox = (await movedHandle.boundingBox())!;
  const targetBox = (await targetRecipe.boundingBox())!;
  const movedPoint = { x: movedBox.x + movedBox.width / 2, y: movedBox.y + movedBox.height / 2 };
  const targetPoint = { x: targetBox.x + targetBox.width / 2, y: targetBox.y + targetBox.height / 2 };
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [movedPoint] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [targetPoint] });
  await expect(targetRecipe).toHaveAttribute('data-drop-indicator', 'target');
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(lunch.getByText('Noodle Soup')).toBeVisible();
  await expect(day.getByRole('region', { name: 'Dinner' }).getByText('Tomato Soup')).toBeVisible();
  expect(swaps).toEqual([expect.objectContaining({
    sourceOccurrenceId: occurrence.id,
    targetOccurrenceId: other.id,
    sourceVersion: 2,
    targetVersion: 2,
  })]);

  await page.route('**/api/meal-planner/swaps/recipes', (route) =>
    route.fulfill(problem(409, 'The planner changed.')));
  const dinnerHandle = day.getByRole('region', { name: 'Dinner' })
    .getByRole('button', { name: 'Drag Tomato Soup recipe' });
  const lunchRecipe = lunch.getByRole('listitem');
  const dinnerHandleBox = (await dinnerHandle.boundingBox())!;
  const lunchRecipeBox = (await lunchRecipe.boundingBox())!;
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: dinnerHandleBox.x + dinnerHandleBox.width / 2, y: dinnerHandleBox.y + dinnerHandleBox.height / 2 }],
  });
  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: lunchRecipeBox.x + lunchRecipeBox.width / 2, y: lunchRecipeBox.y + lunchRecipeBox.height / 2 }],
  });
  await expect(lunchRecipe).toHaveAttribute('data-drop-indicator', 'target');
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.getByRole('alert')).toContainText('changed in another session');
  await expect(lunch.getByText('Noodle Soup')).toBeVisible();
});

test('highlights saved notes with the shared warning banner style', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  const text = `Remember the picnic ${'x'.repeat(180)}`;
  await installApiMocks(page, { seedDays: [{ date: start, note: text }] });
  await page.goto('/meal-planner');
  const saturday = page.getByRole('article').filter({ has: page.locator(`time[datetime="${start}"]`) });
  const sunday = page.getByRole('article').filter({ has: page.locator('time[datetime="2026-12-20"]') });
  const note = saturday.getByRole('region', { name: 'Day note' });
  const banner = note.getByText(text);
  const emptyNote = sunday.getByRole('region', { name: 'Day note' });
  await expect(banner).toHaveClass(/warning-banner/);
  await expect(note.getByRole('button', { name: 'Drag day note' })).toBeVisible();
  await expect(emptyNote.getByRole('button', { name: 'Drag day note' })).toHaveCount(0);
  await expect(emptyNote.locator('.warning-banner')).toHaveCount(0);
  expect(await banner.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);

  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => document.documentElement.setAttribute('data-theme', value), theme);
    const expected = await page.evaluate(() => {
      const sample = document.createElement('div');
      sample.className = 'warning-banner';
      document.body.appendChild(sample);
      const style = getComputedStyle(sample);
      const result = {
        background: style.backgroundColor,
        border: style.borderTopColor,
        color: style.color,
      };
      sample.remove();
      return result;
    });
    await expect(banner).toHaveCSS('background-color', expected.background);
    await expect(banner).toHaveCSS('border-top-color', expected.border);
    await expect(banner).toHaveCSS('color', expected.color);
  }

  await page.setViewportSize({ width: 320, height: 1400 });
  expect(await banner.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect(await note.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await note.getByRole('button', { name: 'Edit note' }).click();
  await expect(note.locator('.warning-banner')).toHaveCount(0);
  await expect(note.getByRole('textbox', { name: 'Note' })).toHaveValue(text);
  await note.getByRole('button', { name: 'Cancel' }).click();
  await expect(banner).toHaveClass(/warning-banner/);
  await note.getByRole('button', { name: 'Remove note' }).click();
  await expect(note.getByText('No note')).toBeVisible();
  await expect(note.locator('.warning-banner')).toHaveCount(0);
  await expect(note.getByRole('button', { name: 'Drag day note' })).toHaveCount(0);
  await note.getByRole('button', { name: 'Add note' }).click();
  await note.getByRole('textbox', { name: 'Note' }).fill('Remember the picnic');
  await note.getByRole('button', { name: 'Save note' }).click();
  await expect(note.getByRole('button', { name: 'Drag day note' })).toBeVisible();
});

test('moves a note with its mobile touch handle and cancels safely', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 1800 });
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const next = '2026-12-20';
  const mocks = await installApiMocks(page, {
    seedDays: [{ date: start, note: 'First note' }, { date: next }],
  });
  const requests: Record<string, unknown>[] = [];
  await page.route('**/api/meal-planner/swaps/notes', async (route) => {
    requests.push(route.request().postDataJSON() as Record<string, unknown>);
    const source = { ...mocks.days.get(start)!, note: null, version: 2 };
    const target = { ...mocks.days.get(next)!, note: 'First note', version: 2 };
    mocks.days.set(start, source);
    mocks.days.set(next, target);
    await route.fulfill({ json: { from: start, to: next, days: [source, target] } });
  });
  await page.goto('/meal-planner');
  const source = page.getByRole('article').filter({ has: page.locator(`time[datetime="${start}"]`) });
  const target = page.getByRole('article').filter({ has: page.locator(`time[datetime="${next}"]`) });
  const handle = source.getByRole('button', { name: 'Drag day note' });
  const targetNote = target.getByRole('region', { name: 'Day note' });
  await expect(handle).toBeVisible();
  const handleBox = (await handle.boundingBox())!;
  const targetBox = (await targetNote.boundingBox())!;
  const from = { x: handleBox.x + handleBox.width / 2, y: handleBox.y + handleBox.height / 2 };
  const to = { x: targetBox.x + targetBox.width / 2, y: targetBox.y + targetBox.height / 2 };

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
  await expect(targetNote).toHaveAttribute('data-drop-indicator', 'target');
  await expect(targetNote).toHaveCSS('box-shadow', /inset/);
  await expectNoteDropzoneSpacing(targetNote);
  expect((await targetNote.boundingBox())!.height).toBeCloseTo(targetBox.height, 0);
  await client.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await expect(targetNote).not.toHaveAttribute('data-drop-indicator');
  expect(requests).toHaveLength(0);

  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
  await expect(targetNote).toHaveAttribute('data-drop-indicator', 'target');
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(targetNote.getByText('First note')).toBeVisible();
  await expect(source.getByText('No note')).toBeVisible();
  await expect(handle).toHaveCount(0);
  await expect(targetNote.getByRole('button', { name: 'Drag day note' })).toBeVisible();
  expect(requests).toEqual([expect.objectContaining({
    sourceDate: start,
    targetDate: next,
    sourceVersion: 1,
    targetVersion: 1,
  })]);
});

test('adds repeated dinners, attributes grocery demand, and preserves a failed note edit', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  const archived = {
    id: '019a0000-0000-7000-8000-000000000025',
    recipeId,
    name: 'old soup',
    isArchived: true,
    isAvailable: true,
    mealType: 'dinner' as const,
    position: 0,
  };
  const unavailable = {
    id: '019a0000-0000-7000-8000-000000000026',
    recipeId: '019a0000-0000-7000-8000-000000000027',
    name: 'missing stew',
    isArchived: false,
    isAvailable: false,
    mealType: 'dinner' as const,
    position: 0,
  };
  const mocks = await installApiMocks(page, {
    seedDays: [
      { date: '2026-12-21', occurrences: [archived] },
      { date: '2026-12-22', occurrences: [unavailable] },
    ],
    failFirstNoteWrite: true,
  });
  await page.goto('/meal-planner');
  const saturday = page.getByRole('article').filter({ has: page.locator(`time[datetime="${start}"]`) });
  await expect(saturday).toBeVisible();

  await saturday.getByRole('button', { name: 'Add dinner recipe' }).click();
  const picker = page.getByRole('dialog', { name: 'Add a recipe' });
  await expect(picker.getByRole('combobox', { name: 'Tags' })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Cancel' })).toHaveClass(/btn-danger-secondary/);
  await expect(picker.getByRole('button', { name: 'Recipe 25' })).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Recipe 25' })
    .locator('.recipe-image-placeholder--compact')).toBeVisible();
  await expect(picker.getByRole('button', { name: 'Recipe 26' })).toHaveCount(0);
  await page.setViewportSize({ width: 512, height: 768 });
  const pickerHeading = picker.getByRole('heading', { name: 'Add a recipe' });
  const cancelButton = picker.getByRole('button', { name: 'Cancel' });
  const stickyControls = [
    pickerHeading,
    cancelButton,
    picker.getByRole('searchbox', { name: 'Search active recipes' }),
    picker.getByRole('combobox', { name: 'Tags' }),
  ];
  const stickyHeader = picker.locator('.meal-planner-picker-sticky-header');
  const headingBox = (await pickerHeading.boundingBox())!;
  const cancelBox = (await cancelButton.boundingBox())!;
  expect(cancelBox.y + cancelBox.height / 2)
    .toBeCloseTo(headingBox.y + headingBox.height / 2, 0);
  const stickyPositions = await Promise.all(stickyControls.map(async (control) =>
    (await control.boundingBox())!.y));
  await picker.hover();
  await page.mouse.wheel(0, 1800);
  await expect(picker.getByRole('button', { name: 'Recipe 26' })).toBeVisible();
  const dialogTop = (await picker.boundingBox())!.y;
  expect((await stickyHeader.boundingBox())!.y).toBeCloseTo(dialogTop + 1, 0);
  for (const [index, control] of stickyControls.entries()) {
    await expect(control).toBeVisible();
    expect((await control.boundingBox())!.y).toBeCloseTo(stickyPositions[index]!, 0);
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('button', { name: 'Tomato Soup', exact: true }).click();
  await saturday.getByRole('region', { name: 'Dinner' })
    .getByRole('button', { name: 'Add another recipe' }).click();
  await page.getByRole('button', { name: 'Tomato Soup', exact: true }).click();
  await expect(saturday.getByText('Tomato Soup', { exact: true })).toHaveCount(2);

  const firstRecipe = saturday.locator('.meal-planner-recipe-item').first();
  const recipeImage = firstRecipe.locator('.meal-planner-recipe-image');
  await expect(recipeImage.locator('.recipe-image-placeholder--compact')).toBeVisible();
  const recipeInfo = firstRecipe.locator('.meal-planner-recipe-info');
  const recipeImageLink = firstRecipe.getByRole('link', { name: 'View Tomato Soup recipe' });
  const recipeNameLink = recipeInfo.getByRole('link', { name: 'Tomato Soup', exact: true });
  const recipeActions = firstRecipe.locator('.meal-planner-recipe-actions');
  const groceryAction = recipeActions.getByRole('button', { name: 'Add to Grocery List' });
  const removeAction = recipeActions.getByRole('button', { name: 'Remove Tomato Soup from the planner' });
  const recipeHandle = firstRecipe.getByRole('button', { name: 'Drag Tomato Soup recipe' });
  const dayHandle = saturday.getByRole('button', { name: 'Drag Saturday day' });
  await expect(recipeHandle).toHaveCSS('background-color', await dayHandle.evaluate(
    (element) => getComputedStyle(element).color,
  ));
  await expect(recipeHandle).toHaveCSS('color', await dayHandle.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  ));
  await expect(recipeHandle).toHaveCSS('border-top-color', await dayHandle.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  ));
  const desktopRecipe = (await firstRecipe.boundingBox())!;
  const desktopHandle = (await recipeHandle.boundingBox())!;
  const desktopImage = (await recipeImage.boundingBox())!;
  const desktopInfo = (await recipeInfo.boundingBox())!;
  const desktopActions = (await recipeActions.boundingBox())!;
  const desktopGroceryAction = (await groceryAction.boundingBox())!;
  const desktopRemoveAction = (await removeAction.boundingBox())!;
  const desktopActionGap = await recipeActions.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).columnGap));
  expect(desktopHandle.width).toBe(44);
  expect(desktopHandle.height).toBeGreaterThanOrEqual(44);
  expect(desktopHandle.x + desktopHandle.width).toBeCloseTo(desktopRecipe.x + desktopRecipe.width - 9, 0);
  expect(desktopHandle.y).toBeCloseTo(desktopRecipe.y + 9, 0);
  expect(desktopInfo.x + desktopInfo.width).toBeLessThanOrEqual(desktopHandle.x);
  await expect(recipeImageLink).toHaveAttribute('href', `/recipes/${recipeId}`);
  await expect(recipeNameLink).toHaveAttribute('href', `/recipes/${recipeId}`);
  expect(desktopActions.x).toBeCloseTo(desktopImage.x, 0);
  expect(desktopGroceryAction.y).toBeCloseTo(desktopRemoveAction.y, 0);
  expect(desktopGroceryAction.width).toBeCloseTo(desktopRemoveAction.width, 0);
  expect(desktopGroceryAction.x).toBeCloseTo(desktopActions.x, 0);
  expect(desktopRemoveAction.x + desktopRemoveAction.width)
    .toBeCloseTo(desktopActions.x + desktopActions.width, 0);
  expect(desktopGroceryAction.width * 2 + desktopActionGap).toBeCloseTo(desktopActions.width, 0);
  expect(desktopActions.y).toBeGreaterThan(
    Math.max(desktopImage.y + desktopImage.height, desktopInfo.y + desktopInfo.height),
  );
  await expect(groceryAction.locator('.icon-button-label')).toBeVisible();
  await expect(groceryAction.locator('svg')).toBeHidden();
  const cardContent = saturday.locator('.meal-planner-card-content');
  const addAnotherButton = saturday.getByRole('button', { name: 'Add another recipe' });
  const desktopContentWidth = await cardContent.evaluate((element) => {
    const style = getComputedStyle(element);
    return element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });
  const desktopAddAnotherRecipe = (await addAnotherButton.boundingBox())!;
  expect(desktopAddAnotherRecipe.width).toBeCloseTo(desktopContentWidth, 0);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileImage = (await recipeImage.boundingBox())!;
  const mobileActions = (await recipeActions.boundingBox())!;
  const mobileRecipe = (await firstRecipe.boundingBox())!;
  const mobileHandle = (await recipeHandle.boundingBox())!;
  expect(mobileHandle.x + mobileHandle.width).toBeCloseTo(mobileRecipe.x + mobileRecipe.width - 9, 0);
  expect(mobileHandle.y + mobileHandle.height).toBeCloseTo(mobileRecipe.y + mobileRecipe.height - 9, 0);
  expect(mobileActions.x + mobileActions.width).toBeLessThanOrEqual(mobileHandle.x);
  expect(mobileActions.x).toBeCloseTo(mobileImage.x, 0);
  expect(mobileActions.y).toBeGreaterThan(mobileImage.y + mobileImage.height);
  const mobileContentWidth = await cardContent.evaluate((element) => {
    const style = getComputedStyle(element);
    return element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });
  const mobileAddAnotherRecipe = (await addAnotherButton.boundingBox())!;
  expect(mobileAddAnotherRecipe.width).toBeCloseTo(mobileContentWidth, 0);
  await expect(groceryAction.locator('.icon-button-label')).toBeHidden();
  await expect(groceryAction.locator('svg')).toBeVisible();
  await expect(removeAction.locator('.icon-button-label')).toBeHidden();
  await expect(removeAction.locator('svg')).toBeVisible();
  for (const width of [320, 700, 701]) {
    await page.setViewportSize({ width, height: 844 });
    const item = (await firstRecipe.boundingBox())!;
    const grip = (await recipeHandle.boundingBox())!;
    const info = (await recipeInfo.boundingBox())!;
    const actions = (await recipeActions.boundingBox())!;
    expect(grip.x + grip.width).toBeCloseTo(item.x + item.width - 9, 0);
    if (width <= 700) {
      expect(grip.y + grip.height).toBeCloseTo(item.y + item.height - 9, 0);
      expect(actions.x + actions.width).toBeLessThanOrEqual(grip.x);
    } else {
      expect(grip.y).toBeCloseTo(item.y + 9, 0);
      expect(info.x + info.width).toBeLessThanOrEqual(grip.x);
    }
  }
  await page.setViewportSize({ width: 1280, height: 720 });

  const groceryButtons = saturday.getByRole('button', { name: 'Add to Grocery List' });
  await groceryButtons.first().click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('link', { name: 'View Grocery List' })).toBeVisible();
  expect(mocks.groceryOccurrenceIds).toHaveLength(1);
  expect(mocks.groceryOccurrenceIds[0]).toBe(
    mocks.days.get(start)?.occurrences[0]?.id,
  );

  await saturday.getByRole('button', { name: 'Add note' }).click();
  const note = 'Keep this note even when the save fails.';
  await saturday.getByRole('textbox', { name: 'Note' }).fill(note);
  await saturday.getByRole('button', { name: 'Save note' }).click();
  await expect(saturday.getByRole('alert')).toContainText('request failed');
  await expect(saturday.getByRole('textbox', { name: 'Note' })).toHaveValue(note);
  await saturday.getByRole('button', { name: 'Save note' }).click();
  await expect(saturday.getByText(note)).toBeVisible();
  const dayNote = saturday.getByRole('region', { name: 'Day note' });
  const noteHandle = dayNote.getByRole('button', { name: 'Drag day note' });
  const desktopNote = (await dayNote.boundingBox())!;
  const desktopNoteHandle = (await noteHandle.boundingBox())!;
  expect(desktopNoteHandle.width).toBe(44);
  expect(desktopNoteHandle.height).toBeGreaterThanOrEqual(44);
  expect(desktopNoteHandle.x + desktopNoteHandle.width).toBeCloseTo(desktopNote.x + desktopNote.width - 8, 0);
  expect(desktopNoteHandle.y).toBeCloseTo(desktopNote.y + 13, 0);
  for (const property of ['background-color', 'color', 'border-top-color']) {
    await expect(noteHandle).toHaveCSS(property, await recipeHandle.evaluate(
      (element, name) => getComputedStyle(element).getPropertyValue(name), property,
    ));
  }
  const editNote = dayNote.getByRole('button', { name: 'Edit note' });
  const removeNote = dayNote.getByRole('button', { name: 'Remove note' });
  const desktopNoteActions = (await dayNote.locator('.meal-planner-note-actions').boundingBox())!;
  const desktopEditNote = (await editNote.boundingBox())!;
  const desktopRemoveNote = (await removeNote.boundingBox())!;
  expect(desktopEditNote.y).toBeCloseTo(desktopRemoveNote.y, 0);
  expect(desktopRemoveNote.x).toBeGreaterThan(desktopEditNote.x);
  expect(desktopEditNote.width).toBeCloseTo(desktopRemoveNote.width, 0);
  expect(desktopEditNote.x).toBeCloseTo(desktopNoteActions.x, 0);
  expect(desktopRemoveNote.x + desktopRemoveNote.width)
    .toBeCloseTo(desktopNoteActions.x + desktopNoteActions.width, 0);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileEditNote = (await editNote.boundingBox())!;
  const mobileNote = (await dayNote.boundingBox())!;
  const mobileNoteHandle = (await noteHandle.boundingBox())!;
  expect(mobileNoteHandle.x + mobileNoteHandle.width).toBeCloseTo(mobileNote.x + mobileNote.width - 8, 0);
  expect(mobileNoteHandle.y).toBeCloseTo(mobileNote.y + 13, 0);
  const mobileRemoveNote = (await removeNote.boundingBox())!;
  const mobileNoteActions = (await dayNote.locator('.meal-planner-note-actions').boundingBox())!;
  expect(mobileEditNote.y).toBeCloseTo(mobileRemoveNote.y, 0);
  expect(mobileRemoveNote.x).toBeGreaterThan(mobileEditNote.x);
  expect(mobileEditNote.width).toBeCloseTo(mobileRemoveNote.width, 0);
  expect(mobileEditNote.x).toBeCloseTo(mobileNoteActions.x, 0);
  expect(mobileRemoveNote.x + mobileRemoveNote.width)
    .toBeCloseTo(mobileNoteActions.x + mobileNoteActions.width, 0);
  await page.setViewportSize({ width: 1280, height: 720 });

  const monday = page.getByRole('article').filter({ has: page.locator('time[datetime="2026-12-21"]') });
  await expect(monday.getByText('Archived')).toBeVisible();
  await expect(monday.getByText('Restore this recipe before adding it to the Grocery List.')).toBeVisible();
  const tuesday = page.getByRole('article').filter({ has: page.locator('time[datetime="2026-12-22"]') });
  await expect(tuesday.getByText('Unavailable', { exact: true })).toBeVisible();
  await expect(tuesday.locator('.meal-planner-recipe-image-link')).toHaveCount(0);
  await expect(tuesday.locator('.meal-planner-recipe-name')).toHaveCount(0);
  await expect(saturday.locator('[aria-label="Has note"]')).toHaveCount(0);
  await saturday.getByRole('button', { name: 'Collapse the Saturday card' }).click();
  await expect(saturday.locator('[aria-label="Has note"]')).toHaveCount(0);
  await saturday.getByRole('button', { name: 'Expand the Saturday card' }).click();
  await expect(saturday.getByText(note)).toBeVisible();
  await recipeImageLink.click();
  await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
  await expect(page.getByRole('heading', { name: 'Tomato Soup' })).toBeVisible();
});

test('cancels week clear safely and offers occurrence-attributed Grocery List removal', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-19T00:00:00Z'));
  const occurrence: SeedOccurrence = {
    id: '019a0000-0000-7000-8000-000000000031',
    recipeId,
    name: 'tomato soup',
    isArchived: false,
    isAvailable: true,
    mealType: 'dinner',
    position: 0,
  };
  const mocks = await installApiMocks(page, {
    seedDays: [
      { date: start, note: 'Shopping list note', occurrences: [occurrence] },
      { date: '2026-12-26', note: 'Outside the selected week' },
    ],
    groceryOccurrenceIds: [occurrence.id],
  });
  await page.goto('/meal-planner');

  await page.getByRole('button', { name: 'Clear week' }).click();
  const dialog = page.getByRole('dialog', { name: 'Clear selected week?' });
  await expect(dialog).toContainText('Tomato Soup (1 contributions)');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(mocks.clearRequests).toHaveLength(0);

  await page.getByRole('button', { name: 'Clear week' }).click();
  const reopened = page.getByRole('dialog', { name: 'Clear selected week?' });
  await reopened.getByRole('button', { name: 'Clear week and remove contributions' }).click();
  await expect(reopened).not.toBeVisible();
  expect(mocks.clearRequests).toHaveLength(1);
  expect(mocks.clearRequests[0]).toMatchObject({
    start,
    end,
    removeGroceryContributions: true,
    expectedGroceryListVersion: 1,
  });
  expect(mocks.clearRequests[0]?.expectedDays).toHaveLength(7);
  expect(mocks.clearRequests[0]?.expectedDays).toContainEqual({ date: start, version: 1 });
  expect(mocks.days.get('2026-12-26')?.note).toBe('Outside the selected week');
  await expect(page.getByText('Shopping list note')).toHaveCount(0);
});
