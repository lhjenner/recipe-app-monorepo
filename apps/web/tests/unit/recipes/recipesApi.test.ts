import { afterEach, expect, test, vi } from 'vitest';
import {
  createRecipe,
  getRecipe,
  getRecipeAuthoringOptions,
  getRecipeEdit,
  getRecipeImage,
  getRecipeList,
  deleteRecipeImage,
  RecipeApiError,
  setRecipeFavourite,
  uploadRecipeImage,
  updateRecipe,
} from '../../../src/features/recipes/services/recipesApi';
import {
  getRecipeNutritionSettings,
  updateRecipeNutritionSettings,
} from '../../../src/features/recipes/services/recipeNutritionApi';

afterEach(() => {
  vi.unstubAllGlobals();
});

const recipeId = '019a0000-0000-7000-8000-000000000001';
const validDetail = {
  id: recipeId,
  name: 'Tofu bowl',
  sourceText: null,
  sourceUrl: null,
  servingsText: '2-3',
  prepTimeText: null,
  cookTimeText: null,
  dateAddedAtUtc: null,
  isFavourite: false,
  version: 7,
  tags: [{ position: 0, text: 'quick' }],
  steps: [{
    position: 0,
    items: [{
      position: 0,
      kind: 'ingredient',
      text: 'tofu snapshot',
      ingredientName: 'Firm tofu',
      quantityText: '1/2',
      unitText: 'block',
      notesText: null,
    }],
    instructions: 'Mix.\nServe.',
  }],
  image: {
    url: `/api/recipes/${recipeId}/image`,
    width: 640,
    height: 480,
    sha256: 'a'.repeat(64),
  },
};
const nutritionSettings = {
  recipeId,
  sourceFingerprint: 'a'.repeat(64),
  recipeVersion: 4,
  settingsVersion: 2,
  servingsText: '4-6',
  yieldServings: 4,
  hasStaleYield: false,
  usesRecipeServings: false,
  totalEnergyKcal: 1200,
  totalEnergyKj: 5020.8,
  energyPerServingKcal: 300,
  energyPerServingKj: 1255.2,
  completeness: 'complete',
  lineCompleteness: 'complete',
  lines: [{
    recipeStepItemId: '019a0000-0000-7000-8000-000000000011',
    ingredientId: '019a0000-0000-7000-8000-000000000013',
    ingredientName: 'Rice',
    sourceQuantityText: '100',
    sourceUnitText: 'g',
    resolutionQuantityText: null,
    resolutionUnitText: null,
    resolutionGrams: null,
    isIncluded: null,
    reason: null,
    sourceFingerprint: 'b'.repeat(64),
    hasStaleResolution: false,
    grams: 100,
    energyKcal: 1200,
    energyKj: 5020.8,
    unresolvedReason: null,
  }],
};

test('requests and validates a paged Recipe list', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    items: [{
      id: recipeId,
      name: 'Tofu bowl',
      sourceText: 'Family',
      tags: [{ position: 0, text: 'Quick' }],
      isFavourite: false,
      dateAddedAtUtc: null,
      imageUrl: `/api/recipes/${recipeId}/image`,
      version: 7,
    }],
    totalCount: 1,
    page: 2,
    pageSize: 25,
  }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();

  const list = await getRecipeList(
    { search: ' tofu ', tag: ' quick ', page: 2, pageSize: 25 },
    controller.signal,
  );

  expect(fetchMock).toHaveBeenCalledWith(
    '/api/recipes?page=2&pageSize=25&search=tofu&tag=quick',
    expect.objectContaining({ credentials: 'same-origin', signal: controller.signal }),
  );
  expect(list.items[0]?.id).toBe(recipeId);
  expect(list.page).toBe(2);
});

const validSummary = {
  id: recipeId,
  name: 'Tofu bowl',
  sourceText: null,
  tags: [],
  isFavourite: false,
  dateAddedAtUtc: null,
  imageUrl: null,
  version: 7,
};

test.each([
  [{ ...validSummary, id: 'legacy-id' }],
  [{ ...validSummary, name: 7 }],
  [{ ...validSummary, imageUrl: 'https://example.test/image.png' }],
  [{ ...validSummary, isFavourite: undefined }],
  [{ ...validSummary, version: undefined }],
])('rejects invalid Recipe list response data', async (item) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    items: [item],
    totalCount: 1,
    page: 1,
    pageSize: 25,
  }), { status: 200 })));

  await expect(getRecipeList({ search: '', page: 1, pageSize: 25 }))
    .rejects.toBeInstanceOf(RecipeApiError);
});

test('updates favourite state with a concurrency version', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
    id: recipeId,
    isFavourite: true,
    version: 8,
  }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);

  const result = await setRecipeFavourite(recipeId, true, 7);

  expect(fetchMock).toHaveBeenCalledWith(
    `/api/recipes/${recipeId}/favourite`,
    expect.objectContaining({
      method: 'PUT',
      credentials: 'same-origin',
      body: JSON.stringify({ isFavourite: true, version: 7 }),
    }),
  );
  expect(result).toEqual({ id: recipeId, isFavourite: true, version: 8 });
});

test.each([
  { ...validDetail, isFavourite: undefined },
  { ...validDetail, version: undefined },
])('rejects detail responses missing favourite concurrency data', async (detail) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(detail), { status: 200 })));
  await expect(getRecipe(recipeId)).rejects.toBeInstanceOf(RecipeApiError);
});

test('validates ordered detail data and rejects non-GUID lookup keys before fetching', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(validDetail), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);

  const detail = await getRecipe(recipeId);

  expect(fetchMock).toHaveBeenCalledWith(
    `/api/recipes/${recipeId}`,
    expect.objectContaining({ credentials: 'same-origin' }),
  );
  expect(detail.steps[0]?.items[0]?.kind).toBe('ingredient');
  expect(detail.image?.url).toBe(`/api/recipes/${recipeId}/image`);

  await expect(getRecipe('legacy-recipe-id')).rejects.toBeInstanceOf(RecipeApiError);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('loads edit data and authoring options through typed endpoints', async () => {
  const edit = {
    id: recipeId,
    name: 'Tofu bowl',
    sourceText: null,
    sourceUrl: null,
    servingsText: '2',
    prepTimeText: null,
    cookTimeText: null,
    dateAddedAtUtc: '2026-10-25T00:00:00Z',
    version: 7,
    tags: [{ position: 0, text: 'quick' }],
    steps: [{
      id: '019a0000-0000-7000-8000-000000000021',
      position: 0,
      instructions: 'Mix.',
      items: [],
    }],
  };
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify(edit), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ tags: ['quick'], units: ['g'], sources: ['Family Cookbook'] }), { status: 200 })));

  await expect(getRecipeEdit(recipeId)).resolves.toMatchObject({ version: 7, name: 'Tofu bowl' });
  await expect(getRecipeAuthoringOptions()).resolves.toMatchObject({
    tags: ['quick'], units: ['g'], sources: ['Family Cookbook'],
  });
});

test('creates and updates recipes with the aggregate write payload', async () => {
  const saved = {
    id: recipeId,
    name: 'Tofu Bowl',
    sourceText: null,
    sourceUrl: null,
    servingsText: null,
    prepTimeText: null,
    cookTimeText: null,
    dateAddedAtUtc: '2026-10-25T00:00:00Z',
    version: 8,
    tags: [],
    steps: [],
  };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify(saved), { status: 201 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(saved), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  const request = {
    name: 'Tofu Bowl',
    sourceText: null,
    sourceUrl: null,
    servingsText: null,
    prepTimeText: null,
    cookTimeText: null,
    tags: [],
    steps: [],
  };

  await createRecipe(request);
  await updateRecipe(recipeId, { ...request, version: 7 });

  expect(fetchMock).toHaveBeenNthCalledWith(1, '/api/recipes', expect.objectContaining({
    method: 'POST',
  }));
  expect(fetchMock).toHaveBeenNthCalledWith(2, `/api/recipes/${recipeId}`, expect.objectContaining({
    method: 'PUT',
  }));
  expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toMatchObject({ version: 7 });
});

test.each(['ingredient', 'heading', 'note'])('accepts the API camelCase item kind %s', async (kind) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    ...validDetail,
    steps: [{
      ...validDetail.steps[0],
      items: [{ ...validDetail.steps[0]!.items[0], kind }],
    }],
  }), { status: 200 })));

  const detail = await getRecipe(recipeId);

  expect(detail.steps[0]?.items[0]?.kind).toBe(kind);
});

test('rejects invalid detail discriminators and non-application image URLs', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({
      ...validDetail,
      steps: [{ ...validDetail.steps[0], items: [{ ...validDetail.steps[0]!.items[0], kind: 'Unknown' }] }],
    }), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      ...validDetail,
      image: { ...validDetail.image, url: 'https://example.test/image.png' },
    }), { status: 200 })));

  await expect(getRecipe(recipeId)).rejects.toBeInstanceOf(RecipeApiError);
  await expect(getRecipe(recipeId)).rejects.toBeInstanceOf(RecipeApiError);
});

test('surfaces Problem Details and propagates an aborted request', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({
      status: 503,
      title: 'Image storage unavailable',
    }), { status: 503, headers: { 'Content-Type': 'application/problem+json' } }))
    .mockRejectedValueOnce(new DOMException('Aborted', 'AbortError')));

  await expect(getRecipe(recipeId)).rejects.toMatchObject({
    name: 'RecipeApiError',
    status: 503,
    message: 'Image storage unavailable',
  });

  const controller = new AbortController();
  controller.abort();
  await expect(getRecipeList({ search: '', page: 1, pageSize: 25 }, controller.signal))
    .rejects.toMatchObject({ name: 'AbortError' });
});

test('preserves paging validation errors from Problem Details', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
    status: 400,
    title: 'Invalid recipe query',
    errors: { Page: ['Page must not exceed the last page of results.'] },
  }), { status: 400, headers: { 'Content-Type': 'application/problem+json' } })));

  await expect(getRecipeList({ search: '', page: 99, pageSize: 25 }))
    .rejects.toMatchObject({
      status: 400,
      fieldErrors: { Page: ['Page must not exceed the last page of results.'] },
    });
});

test('reads and validates owner-scoped Recipe nutrition settings', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(
    JSON.stringify(nutritionSettings),
    { status: 200 },
  ));
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();

  const result = await getRecipeNutritionSettings(recipeId, controller.signal);

  expect(fetchMock).toHaveBeenCalledWith(
    `/api/recipes/${recipeId}/nutrition-settings`,
    expect.objectContaining({ credentials: 'same-origin', signal: controller.signal }),
  );
  expect(result.energyPerServingKcal).toBe(300);
  expect(result.lines[0]?.sourceFingerprint).toBe('b'.repeat(64));
});

test('updates Recipe nutrition settings with version tokens and field errors', async () => {
  const request = {
    recipeVersion: 4,
    sourceFingerprint: 'a'.repeat(64),
    settingsVersion: 2,
    yieldServings: 4,
    lines: [{
      recipeStepItemId: '019a0000-0000-7000-8000-000000000011',
      quantityText: null,
      unitText: null,
      grams: 25,
      isIncluded: true,
      reason: 'Confirmed portion.',
    }],
  };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify(nutritionSettings), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      status: 400,
      title: 'Invalid nutrition settings',
      errors: { 'Lines[0].Reason': ['A reason is required.'] },
    }), { status: 400, headers: { 'Content-Type': 'application/problem+json' } }));
  vi.stubGlobal('fetch', fetchMock);

  await expect(updateRecipeNutritionSettings(recipeId, request))
    .resolves.toMatchObject({ energyPerServingKcal: 300 });
  expect(fetchMock).toHaveBeenCalledWith(
    `/api/recipes/${recipeId}/nutrition-settings`,
    expect.objectContaining({
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    }),
  );
  await expect(updateRecipeNutritionSettings(recipeId, request))
    .rejects.toMatchObject({
      name: 'RecipeApiError',
      status: 400,
      fieldErrors: { 'Lines[0].Reason': ['A reason is required.'] },
    });
});

test('uploads and removes a recipe photo with the concurrency version', async () => {
  const writeResponse = {
    id: recipeId,
    url: `/api/recipes/${recipeId}/image`,
    width: 640,
    height: 480,
    sha256: 'a'.repeat(64),
    version: 8,
  };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify(writeResponse), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      ...writeResponse,
      width: 0,
      height: 0,
      sha256: '',
    }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);

  await expect(uploadRecipeImage(recipeId, 7, new Blob(['photo'], { type: 'image/jpeg' })))
    .resolves.toMatchObject({ version: 8, width: 640 });
  await expect(deleteRecipeImage(recipeId, 8))
    .resolves.toMatchObject({ version: 8, width: 0 });

  expect(fetchMock).toHaveBeenNthCalledWith(
    1,
    `/api/recipes/${recipeId}/image`,
    expect.objectContaining({ method: 'PUT', credentials: 'same-origin', body: expect.any(FormData) }),
  );
  expect(fetchMock).toHaveBeenNthCalledWith(
    2,
    `/api/recipes/${recipeId}/image`,
    expect.objectContaining({
      method: 'DELETE',
      credentials: 'same-origin',
      body: JSON.stringify({ version: 8 }),
    }),
  );
});

test('loads only a same-origin private image endpoint and returns its binary response', async () => {
  const image = new Uint8Array([137, 80, 78, 71]);
  const fetchMock = vi.fn().mockResolvedValue(new Response(image, {
    status: 200,
    headers: { 'Content-Type': 'image/png' },
  }));
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();

  const result = await getRecipeImage(`/api/recipes/${recipeId}/image`, controller.signal);

  expect(fetchMock).toHaveBeenCalledWith(
    `/api/recipes/${recipeId}/image`,
    expect.objectContaining({ credentials: 'same-origin', signal: controller.signal }),
  );
  expect(result.type).toBe('image/png');
  expect(result.size).toBeGreaterThan(0);
  await expect(getRecipeImage('https://example.test/image.png')).rejects.toBeInstanceOf(RecipeApiError);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

test('rejects non-image and unavailable image responses', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(new Response('not image', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    }))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      status: 503,
      title: 'Storage unavailable',
    }), { status: 503, headers: { 'Content-Type': 'application/problem+json' } })));

  await expect(getRecipeImage(`/api/recipes/${recipeId}/image`))
    .rejects.toBeInstanceOf(RecipeApiError);
  await expect(getRecipeImage(`/api/recipes/${recipeId}/image`))
    .rejects.toMatchObject({ status: 503, message: 'Storage unavailable' });
});
