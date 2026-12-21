import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MealPlannerPage from '../../../src/features/meal-planner/pages/MealPlannerPage';
import {
  addCalendarDays,
  getAucklandToday,
  getSevenDates,
  getWeekStart,
} from '../../../src/features/meal-planner/models/mealPlannerDates';
import type { MealPlanDay, MealPlannerRange } from '../../../src/features/meal-planner/services/mealPlannerApi';

const mocks = vi.hoisted(() => ({
  getMealPlannerPreference: vi.fn(),
  getMealPlannerRange: vi.fn(),
  updateMealPlannerPreference: vi.fn(),
  addMealPlanRecipe: vi.fn(),
  removeMealPlanRecipe: vi.fn(),
  updateMealPlanNote: vi.fn(),
  moveMealPlanRecipe: vi.fn(),
  swapMealPlanRecipes: vi.fn(),
  swapMealPlanDays: vi.fn(),
  swapMealPlanNotes: vi.fn(),
  getMealPlannerClearPreview: vi.fn(),
  clearMealPlannerWeek: vi.fn(),
  getRecipeList: vi.fn(),
  getRecipeAuthoringOptions: vi.fn(),
}));

vi.mock('../../../src/features/meal-planner/services/mealPlannerApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/meal-planner/services/mealPlannerApi')>(),
  getMealPlannerPreference: mocks.getMealPlannerPreference,
  getMealPlannerRange: mocks.getMealPlannerRange,
  updateMealPlannerPreference: mocks.updateMealPlannerPreference,
  addMealPlanRecipe: mocks.addMealPlanRecipe,
  removeMealPlanRecipe: mocks.removeMealPlanRecipe,
  updateMealPlanNote: mocks.updateMealPlanNote,
  moveMealPlanRecipe: mocks.moveMealPlanRecipe,
  swapMealPlanRecipes: mocks.swapMealPlanRecipes,
  swapMealPlanDays: mocks.swapMealPlanDays,
  swapMealPlanNotes: mocks.swapMealPlanNotes,
  getMealPlannerClearPreview: mocks.getMealPlannerClearPreview,
  clearMealPlannerWeek: mocks.clearMealPlannerWeek,
}));

vi.mock('../../../src/shared/hooks/useIsMobile', () => ({
  useIsMobile: () => false,
}));

vi.mock('../../../src/features/recipes/hooks/useRecipeData', () => ({
  useRecipe: (id: string | null) => ({
    data: id ? { image: null } : null,
    isLoading: false,
    error: null,
    reload: vi.fn(),
  }),
  useRecipeImage: (imageUrl: string | null) => ({
    url: imageUrl ? `blob:${imageUrl}` : null,
    isLoading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

vi.mock('../../../src/features/recipes/services/recipesApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/recipes/services/recipesApi')>(),
  getRecipeList: mocks.getRecipeList,
  getRecipeAuthoringOptions: mocks.getRecipeAuthoringOptions,
}));

const recipeId = '019a0000-0000-7000-8000-000000000001';
const storedDays = new Map<string, MealPlanDay>();
let occurrenceSequence = 0;

class MockIntersectionObserver implements IntersectionObserver {
  static instances: MockIntersectionObserver[] = [];

  readonly root: Element | Document | null;
  readonly rootMargin: string;
  readonly scrollMargin: string;
  readonly thresholds: ReadonlyArray<number>;
  private target: Element | null = null;
  private readonly callback: IntersectionObserverCallback;

  constructor(
    callback: IntersectionObserverCallback,
    options: IntersectionObserverInit = {},
  ) {
    this.callback = callback;
    this.root = options.root ?? null;
    this.rootMargin = options.rootMargin ?? '0px';
    this.scrollMargin = options.scrollMargin ?? '0px';
    const threshold = options.threshold ?? 0;
    this.thresholds = Array.isArray(threshold) ? threshold : [threshold];
    MockIntersectionObserver.instances.push(this);
  }

  observe(target: Element) {
    this.target = target;
  }

  unobserve() {}

  disconnect() {}

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }

  trigger() {
    if (!this.target) throw new Error('No observed element is registered.');
    const bounds = this.target.getBoundingClientRect();
    this.callback([{
      boundingClientRect: bounds,
      intersectionRatio: 1,
      intersectionRect: bounds,
      isIntersecting: true,
      rootBounds: null,
      target: this.target,
      time: performance.now(),
    }], this);
  }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  MockIntersectionObserver.instances = [];
});

function emptyDay(date: string): MealPlanDay {
  return { id: null, date, note: null, version: null, occurrences: [] };
}

function renderMealPlanner() {
  return render(
    <MemoryRouter>
      <MealPlannerPage />
    </MemoryRouter>,
  );
}

function makeRange(from: string, to: string): MealPlannerRange {
  return {
    from,
    to,
    days: getSevenDates(from).map((date) => storedDays.get(date) ?? emptyDay(date)),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-19T00:00:00Z'));
  vi.clearAllMocks();
  storedDays.clear();
  occurrenceSequence = 0;
  mocks.getMealPlannerPreference.mockResolvedValue({ weekStart: 'saturday', version: 1 });
  mocks.getMealPlannerRange.mockImplementation(async (from: string, to: string) => makeRange(from, to));
  mocks.getRecipeList.mockResolvedValue({
    items: [{ id: recipeId, name: 'tomato soup', imageUrl: null }],
    totalCount: 1,
    page: 1,
    pageSize: 25,
  });
  mocks.getRecipeAuthoringOptions.mockResolvedValue({ tags: ['quick', 'vegetarian'], units: [], sources: [] });
  mocks.addMealPlanRecipe.mockImplementation(async (
    date: string,
    selectedRecipeId: string,
    mealType: 'lunch' | 'dinner',
  ) => {
    const previous = storedDays.get(date) ?? emptyDay(date);
    const updated = {
      ...previous,
      id: previous.id ?? '019a0000-0000-7000-8000-000000000010',
      version: (previous.version ?? 0) + 1,
      occurrences: [...previous.occurrences, {
        id: `019a0000-0000-7000-8000-${String(++occurrenceSequence).padStart(12, '0')}`,
        recipeId: selectedRecipeId,
        name: 'tomato soup',
        isArchived: false,
        isAvailable: true,
        mealType,
        position: previous.occurrences.length,
      }],
    };
    storedDays.set(date, updated);
    return updated;
  });
  mocks.removeMealPlanRecipe.mockImplementation(async (date: string, occurrenceId: string) => {
    const previous = storedDays.get(date) ?? emptyDay(date);
    const updated = {
      ...previous,
      version: (previous.version ?? 0) + 1,
      occurrences: previous.occurrences.filter((item) => item.id !== occurrenceId),
    };
    storedDays.set(date, updated);
    return updated;
  });
  mocks.updateMealPlanNote.mockImplementation(async (date: string, note: string | null) => {
    const previous = storedDays.get(date) ?? emptyDay(date);
    const updated = {
      ...previous,
      id: previous.id ?? '019a0000-0000-7000-8000-000000000010',
      version: (previous.version ?? 0) + 1,
      note: note?.trim() ? note : null,
    };
    storedDays.set(date, updated);
    return updated;
  });
  mocks.moveMealPlanRecipe.mockImplementation(async (
    occurrenceId: string,
    targetDate: string,
  ) => {
    let sourceDate: string | null = null;
    let movedOccurrence: MealPlanDay['occurrences'][number] | null = null;
    for (const [date, day] of storedDays) {
      const occurrence = day.occurrences.find((item) => item.id === occurrenceId);
      if (occurrence) {
        sourceDate = date;
        movedOccurrence = occurrence;
        storedDays.set(date, {
          ...day,
          version: (day.version ?? 0) + 1,
          occurrences: day.occurrences.filter((item) => item.id !== occurrenceId),
        });
      }
    }
    if (!sourceDate || !movedOccurrence) {
      const start = getWeekStart(getAucklandToday(), 'saturday');
      return makeRange(start, addCalendarDays(start, 6));
    }
    const target = storedDays.get(targetDate) ?? emptyDay(targetDate);
    const updatedTarget = {
      ...target,
      id: target.id ?? '019a0000-0000-7000-8000-000000000010',
      version: (target.version ?? 0) + 1,
      occurrences: [...target.occurrences, movedOccurrence],
    };
    storedDays.set(targetDate, updatedTarget);
    const start = getWeekStart(getAucklandToday(), 'saturday');
    return makeRange(start, addCalendarDays(start, 6));
  });
  mocks.swapMealPlanRecipes.mockImplementation(async (
    sourceOccurrenceId: string,
    targetOccurrenceId: string,
  ) => {
    let sourceDayDate: string | null = null;
    let targetDayDate: string | null = null;
    let sourceOccurrence: MealPlanDay['occurrences'][number] | null = null;
    let targetOccurrence: MealPlanDay['occurrences'][number] | null = null;
    for (const [date, day] of storedDays) {
      const source = day.occurrences.find((item) => item.id === sourceOccurrenceId);
      const target = day.occurrences.find((item) => item.id === targetOccurrenceId);
      if (source) {
        sourceDayDate = date;
        sourceOccurrence = source;
      }
      if (target) {
        targetDayDate = date;
        targetOccurrence = target;
      }
    }
    if (sourceDayDate && targetDayDate && sourceOccurrence && targetOccurrence) {
      const sourceDay = storedDays.get(sourceDayDate)!;
      const targetDay = storedDays.get(targetDayDate)!;
      storedDays.set(sourceDayDate, {
        ...sourceDay,
        occurrences: sourceDay.occurrences.map((item) =>
          item.id === sourceOccurrenceId ? targetOccurrence! : item),
      });
      storedDays.set(targetDayDate, {
        ...targetDay,
        occurrences: targetDay.occurrences.map((item) =>
          item.id === targetOccurrenceId ? sourceOccurrence! : item),
      });
    }
    const start = getWeekStart(getAucklandToday(), 'saturday');
    return makeRange(start, addCalendarDays(start, 6));
  });
  mocks.swapMealPlanDays.mockImplementation(async (sourceDate: string, targetDate: string) => {
    const source = storedDays.get(sourceDate) ?? emptyDay(sourceDate);
    const target = storedDays.get(targetDate) ?? emptyDay(targetDate);
    storedDays.set(sourceDate, {
      ...source,
      note: target.note,
      occurrences: target.occurrences,
      version: (source.version ?? 0) + 1,
    });
    storedDays.set(targetDate, {
      ...target,
      note: source.note,
      occurrences: source.occurrences,
      version: (target.version ?? 0) + 1,
    });
    const start = getWeekStart(getAucklandToday(), 'saturday');
    return makeRange(start, addCalendarDays(start, 6));
  });
  mocks.swapMealPlanNotes.mockImplementation(async (sourceDate: string, targetDate: string) => {
    const source = storedDays.get(sourceDate) ?? emptyDay(sourceDate);
    const target = storedDays.get(targetDate) ?? emptyDay(targetDate);
    storedDays.set(sourceDate, {
      ...source,
      note: target.note,
      version: (source.version ?? 0) + 1,
    });
    storedDays.set(targetDate, {
      ...target,
      note: source.note,
      version: (target.version ?? 0) + 1,
    });
    const start = getWeekStart(getAucklandToday(), 'saturday');
    return makeRange(start, addCalendarDays(start, 6));
  });
  mocks.getMealPlannerClearPreview.mockImplementation(async (start: string, end: string) => ({
    start,
    end,
    plan: makeRange(start, end),
    groceryListVersion: 4,
    groceryMatches: [{
      occurrenceId: '019a0000-0000-7000-8000-000000000011',
      recipeId,
      recipeName: 'tomato soup',
      outstandingContributionCount: 2,
    }],
  }));
  mocks.clearMealPlannerWeek.mockImplementation(async (preview: { start: string; end: string }) => ({
    ...makeRange(preview.start, preview.end),
    days: getSevenDates(preview.start).map(emptyDay),
  }));
});

test('shows a Week range label and offers Today off the current week', async () => {
  renderMealPlanner();

  const rangeSelector = await screen.findByRole('combobox', { name: 'Week range' });
  const currentStart = getWeekStart(getAucklandToday(), 'saturday');
  expect(rangeSelector).toHaveValue(currentStart);
  expect(screen.getByText('Week range', { exact: true })).toBeVisible();
  await screen.findAllByRole('article');
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
  const nextStart = addCalendarDays(currentStart, 7);
  await waitFor(() => expect(rangeSelector).toHaveValue(nextStart));

  fireEvent.click(screen.getByRole('button', { name: 'Today' }));
  await waitFor(() => expect(rangeSelector).toHaveValue(currentStart));
  expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument();
});

test('highlights only valid day, note, and recipe drop targets and clears feedback', async () => {
  const start = getWeekStart(getAucklandToday(), 'saturday');
  const next = addCalendarDays(start, 1);
  const occurrence = {
    id: '019a0000-0000-7000-8000-000000000011',
    recipeId,
    name: 'tomato soup',
    isArchived: false,
    isAvailable: true,
    mealType: 'dinner' as const,
    position: 0,
  };
  storedDays.set(start, { ...emptyDay(start), version: 1, note: 'Source note', occurrences: [occurrence] });
  storedDays.set(next, { ...emptyDay(next), version: 2, note: 'Target note' });
  renderMealPlanner();
  const source = await screen.findByRole('article', { name: new RegExp(start) });
  const target = screen.getByRole('article', { name: new RegExp(next) });
  const data = new Map<string, string>();
  const dataTransfer = {
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? '',
    effectAllowed: 'all',
    dropEffect: 'none',
  };

  const dayHandle = within(source).getByRole('button', { name: 'Drag Saturday day' });
  fireEvent.dragStart(dayHandle, { dataTransfer });
  fireEvent.dragOver(within(target).getByRole('heading', { name: 'Dinner' }), { dataTransfer });
  expect(target).toHaveAttribute('data-drop-indicator', 'target');
  fireEvent.drop(within(target).getByRole('heading', { name: 'Dinner' }), { dataTransfer });
  await waitFor(() => expect(mocks.swapMealPlanDays).toHaveBeenCalledWith(start, next, 1, 2));
  expect(target).not.toHaveAttribute('data-drop-indicator');
  fireEvent.dragEnd(dayHandle, { dataTransfer });

  const noteHandle = within(source).getByRole('button', { name: 'Drag day note' });
  fireEvent.dragStart(noteHandle, { dataTransfer });
  const targetNote = within(target).getByRole('region', { name: 'Day note' });
  fireEvent.dragOver(targetNote, { dataTransfer });
  expect(targetNote).toHaveAttribute('data-drop-indicator', 'target');
  fireEvent.dragEnd(noteHandle, { dataTransfer });
  expect(targetNote).not.toHaveAttribute('data-drop-indicator');
  data.clear();
  fireEvent.dragStart(noteHandle, { dataTransfer });
  fireEvent.dragOver(targetNote, { dataTransfer });
  fireEvent.drop(targetNote, { dataTransfer });
  await waitFor(() => expect(mocks.swapMealPlanNotes).toHaveBeenCalledWith(start, next, 2, 3));
  expect(targetNote).not.toHaveAttribute('data-drop-indicator');
});

test('highlights recipe occurrences and empty meals but not occupied meal backgrounds', async () => {
  const start = getWeekStart(getAucklandToday(), 'saturday');
  const next = addCalendarDays(start, 1);
  const occurrence = {
    id: '019a0000-0000-7000-8000-000000000011',
    recipeId,
    name: 'tomato soup',
    isArchived: false,
    isAvailable: true,
    mealType: 'dinner' as const,
    position: 0,
  };
  storedDays.set(start, { ...emptyDay(start), version: 1, occurrences: [occurrence] });
  storedDays.set(next, {
    ...emptyDay(next),
    version: 2,
    occurrences: [{ ...occurrence, id: '019a0000-0000-7000-8000-000000000012' }],
  });
  renderMealPlanner();
  const source = await screen.findByRole('article', { name: new RegExp(start) });
  const target = screen.getByRole('article', { name: new RegExp(next) });
  const sourceItem = within(source).getByText('Tomato Soup').closest('li')!;
  const sourceHandle = within(sourceItem).getByRole('button', { name: 'Drag Tomato Soup recipe' });
  const targetItem = within(target).getByText('Tomato Soup').closest('li')!;
  const emptyLunch = within(target).getByRole('region', { name: 'Lunch' });
  const occupiedDinner = within(target).getByRole('region', { name: 'Dinner' });
  const data = new Map<string, string>();
  const dataTransfer = {
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? '',
    setDragImage: vi.fn(),
    effectAllowed: 'all',
    dropEffect: 'none',
  };

  fireEvent.dragStart(sourceHandle, { dataTransfer });
  expect(dataTransfer.setDragImage).toHaveBeenCalledWith(sourceItem, expect.any(Number), expect.any(Number));
  fireEvent.dragOver(sourceItem, { dataTransfer });
  expect(sourceItem).not.toHaveAttribute('data-drop-indicator');
  fireEvent.dragOver(targetItem, { dataTransfer });
  expect(targetItem).toHaveAttribute('data-drop-indicator', 'target');
  fireEvent.dragOver(within(occupiedDinner).getByRole('heading', { name: 'Dinner' }), { dataTransfer });
  expect(targetItem).not.toHaveAttribute('data-drop-indicator');
  expect(occupiedDinner).not.toHaveAttribute('data-drop-indicator');
  fireEvent.dragOver(emptyLunch, { dataTransfer });
  expect(emptyLunch).toHaveAttribute('data-drop-indicator', 'target');
  fireEvent.drop(emptyLunch, { dataTransfer });
  await waitFor(() => expect(mocks.moveMealPlanRecipe)
    .toHaveBeenCalledWith(occurrence.id, next, 'lunch', 1, 2));
  expect(emptyLunch).not.toHaveAttribute('data-drop-indicator');
});

test('adds repeated recipe occurrences independently and restores them on reload', async () => {
  const page = renderMealPlanner();
  const start = getWeekStart(getAucklandToday(), 'saturday');
  const saturday = await screen.findByRole('article', { name: new RegExp(start) });

  for (let index = 0; index < 2; index += 1) {
    fireEvent.click(within(saturday).getByRole('button', {
      name: index === 0 ? 'Add dinner recipe' : 'Add another recipe',
    }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tomato Soup' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  }

  expect(storedDays.get(start)?.occurrences).toHaveLength(2);
  expect(new Set(storedDays.get(start)?.occurrences.map((item) => item.id)).size).toBe(2);
  expect(mocks.addMealPlanRecipe).toHaveBeenNthCalledWith(2, start, recipeId, 'dinner', 1);
  page.unmount();
  renderMealPlanner();
  expect(await screen.findAllByText('Tomato Soup')).toHaveLength(2);
});

test('adds a lunch occurrence separately from dinner', async () => {
  renderMealPlanner();
  const start = getWeekStart(getAucklandToday(), 'saturday');
  const saturday = await screen.findByRole('article', { name: new RegExp(start) });

  fireEvent.click(within(saturday).getByRole('button', { name: 'Add lunch recipe' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Tomato Soup' }));

  await waitFor(() => expect(storedDays.get(start)?.occurrences).toHaveLength(1));
  const occurrence = storedDays.get(start)!.occurrences[0];
  expect(occurrence.mealType).toBe('lunch');
  expect(mocks.addMealPlanRecipe).toHaveBeenCalledWith(start, recipeId, 'lunch', null);
  expect(within(saturday).getByRole('heading', { name: 'Lunch' })).toBeVisible();
  expect(within(saturday).getByRole('heading', { name: 'Dinner' })).toBeVisible();
});

test('loads active recipes in 25-item pages without requiring a search', async () => {
  vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
  const firstPage = Array.from({ length: 25 }, (_, index) => ({
    id: `019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
    name: `recipe ${index + 1}`,
    imageUrl: index === 0 ? `/api/recipes/${recipeId}/image` : null,
  }));
  mocks.getRecipeList.mockImplementation(async ({ page }: { page: number }) => ({
    items: page === 1 ? firstPage : [{
      id: '019a0000-0000-7000-8000-000000000026',
      name: 'recipe 26',
      imageUrl: null,
    }],
    totalCount: 26,
    page,
    pageSize: 25,
  }));
  renderMealPlanner();
  const saturday = await screen.findByRole('article', {
    name: new RegExp(getWeekStart(getAucklandToday(), 'saturday')),
  });
  fireEvent.click(within(saturday).getByRole('button', { name: 'Add dinner recipe' }));

  expect(await screen.findByRole('button', { name: 'Recipe 25' })).toBeVisible();
  expect(screen.getByRole('dialog', { name: 'Add a recipe' })).toBeVisible();
  expect(screen.getByRole('searchbox', { name: 'Search active recipes' })).toHaveValue('');
  expect(screen.getByRole('combobox', { name: 'Tags' })).toHaveValue('');
  expect(mocks.getRecipeList).toHaveBeenCalledWith(
    { search: '', tag: '', page: 1, pageSize: 25 },
    expect.any(AbortSignal),
  );
  expect(screen.getByRole('button', { name: 'Recipe 1' }).querySelector('img'))
    .toHaveAttribute('src', `blob:/api/recipes/${recipeId}/image`);
  expect(screen.queryByRole('button', { name: /Load more recipes/i })).not.toBeInTheDocument();
  const observer = MockIntersectionObserver.instances.find((instance) => instance.root instanceof HTMLDialogElement);
  expect(observer).toBeDefined();
  act(() => observer?.trigger());

  expect(await screen.findByRole('button', { name: 'Recipe 26' })).toBeVisible();
  expect(mocks.getRecipeList).toHaveBeenLastCalledWith(
    { search: '', tag: '', page: 2, pageSize: 25 },
    expect.any(AbortSignal),
  );
  expect(screen.getByRole('status')).toHaveTextContent('Showing all 26 active recipes.');
});

test('filters all recipe pages by one selected tag', async () => {
  renderMealPlanner();
  const saturday = await screen.findByRole('article', {
    name: new RegExp(getWeekStart(getAucklandToday(), 'saturday')),
  });
  fireEvent.click(within(saturday).getByRole('button', { name: 'Add dinner recipe' }));

  const tagFilter = await screen.findByRole('combobox', { name: 'Tags' });
  fireEvent.change(tagFilter, { target: { value: 'vegetarian' } });

  await waitFor(() => expect(mocks.getRecipeList).toHaveBeenLastCalledWith(
    { search: '', tag: 'vegetarian', page: 1, pageSize: 25 },
    expect.any(AbortSignal),
  ));
});

test('preserves long note text after a failed save and allows retry', async () => {
  mocks.updateMealPlanNote.mockRejectedValueOnce(new Error('Write rejected.'));
  renderMealPlanner();
  const start = getWeekStart(getAucklandToday(), 'saturday');
  const saturday = await screen.findByRole('article', { name: new RegExp(start) });
  fireEvent.click(within(saturday).getByRole('button', { name: 'Add note' }));
  const longNote = 'Keep this note. '.repeat(180);
  const textbox = screen.getByRole('textbox', { name: 'Note' });
  fireEvent.change(textbox, { target: { value: longNote } });
  expect(textbox).not.toHaveAttribute('maxlength');

  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Write rejected.');
  expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue(longNote);

  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Note' })).not.toBeInTheDocument());
  const noteSection = within(saturday).getByRole('region', { name: 'Day note' });
  expect(within(noteSection).getByText(longNote.trim()).textContent).toBe(longNote);

  fireEvent.click(within(saturday).getByRole('button', { name: 'Edit note' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'Edited note' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await waitFor(() => expect(within(noteSection).getByText('Edited note')).toBeInTheDocument());
  fireEvent.click(within(noteSection).getByRole('button', { name: 'Remove note' }));
  await waitFor(() => expect(within(noteSection).getByText('No note')).toBeInTheDocument());
});

test('keeps archived and unavailable occurrences visible and removable', async () => {
  const date = getWeekStart(getAucklandToday(), 'saturday');
  storedDays.set(date, {
    ...emptyDay(date),
    id: '019a0000-0000-7000-8000-000000000010',
    version: 2,
    occurrences: [
      {
        id: '019a0000-0000-7000-8000-000000000011',
        recipeId,
        name: 'tomato soup',
        isArchived: true,
        isAvailable: true,
        mealType: 'dinner',
        position: 0,
      },
      {
        id: '019a0000-0000-7000-8000-000000000012',
        recipeId: '019a0000-0000-7000-8000-000000000013',
        name: 'missing stew',
        isArchived: false,
        isAvailable: false,
        mealType: 'dinner',
        position: 1,
      },
    ],
  });
  renderMealPlanner();
  await screen.findByText('Archived');
  expect(screen.getByText('Unavailable')).toBeVisible();
  expect(screen.getByText('Restore this recipe before adding it to the Grocery List.')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Add to Grocery List' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Tomato Soup from the planner' }));
  await waitFor(() => expect(mocks.removeMealPlanRecipe).toHaveBeenCalledWith(date, expect.any(String), 2));
});

test('cancel leaves the week unchanged and confirmed clear removes linked contributions', async () => {
  renderMealPlanner();
  fireEvent.click(await screen.findByRole('button', { name: 'Clear week' }));
  const dialog = await screen.findByRole('dialog', { name: 'Clear selected week?' });
  expect(within(dialog).getByText(/Tomato Soup \(2 contributions\)/)).toBeVisible();
  expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Cancel' }));

  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  expect(mocks.clearMealPlannerWeek).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Clear week' }));
  const reopened = await screen.findByRole('dialog', { name: 'Clear selected week?' });
  fireEvent.click(within(reopened).getByRole('button', { name: 'Clear week and remove contributions' }));
  await waitFor(() => expect(mocks.clearMealPlannerWeek).toHaveBeenCalledOnce());
  expect(mocks.clearMealPlannerWeek).toHaveBeenCalledWith(
    expect.objectContaining({ groceryListVersion: 4 }),
    true,
  );
});

test('clears planner content while leaving attributed grocery contributions in place', async () => {
  renderMealPlanner();
  fireEvent.click(await screen.findByRole('button', { name: 'Clear week' }));
  const dialog = await screen.findByRole('dialog', { name: 'Clear selected week?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Clear week only' }));

  await waitFor(() => expect(mocks.clearMealPlannerWeek).toHaveBeenCalledOnce());
  expect(mocks.clearMealPlannerWeek).toHaveBeenCalledWith(expect.anything(), false);
});
