import { z } from 'zod';
import { apiFetch } from '../../../shared/services/apiClient';

const recipeIdSchema = z.uuid();

export function isRecipeId(value: string): boolean {
  return recipeIdSchema.safeParse(value).success;
}

const recipeSummarySchema = z.object({
  id: recipeIdSchema,
  name: z.string(),
  sourceText: z.string().nullable(),
  tags: z.array(z.object({
    position: z.number().int().nonnegative(),
    text: z.string(),
  })),
  isFavourite: z.boolean(),
  isArchived: z.boolean().optional(),
  dateAddedAtUtc: z.string().nullable(),
  imageUrl: z.string().nullable(),
  version: z.number().int().nonnegative(),
}).superRefine((recipe, context) => {
  if (recipe.imageUrl && recipe.imageUrl !== `/api/recipes/${recipe.id}/image`) {
    context.addIssue({
      code: 'custom',
      path: ['imageUrl'],
      message: 'Recipe image URL must be its authenticated application endpoint.',
    });
  }
});

const recipeListSchema = z.object({
  items: z.array(recipeSummarySchema),
  totalCount: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

const recipeFilterOptionsSchema = z.object({
  sources: z.array(z.string()),
  tags: z.array(z.string()),
  hasNoSource: z.boolean(),
});

const recipeStepItemKindSchema = z.enum(['ingredient', 'heading', 'note']);

const recipeDetailSchema = z.object({
  id: recipeIdSchema,
  name: z.string(),
  sourceText: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  servingsText: z.string().nullable(),
  prepTimeText: z.string().nullable(),
  cookTimeText: z.string().nullable(),
  dateAddedAtUtc: z.iso.datetime({ offset: true }).nullable(),
  isFavourite: z.boolean(),
  isArchived: z.boolean().optional(),
  version: z.number().int().nonnegative(),
  tags: z.array(z.object({
    position: z.number().int().nonnegative(),
    text: z.string(),
  })),
  steps: z.array(z.object({
    position: z.number().int().nonnegative(),
    items: z.array(z.object({
      position: z.number().int().nonnegative(),
      kind: recipeStepItemKindSchema,
      text: z.string(),
      ingredientName: z.string().nullable(),
      ingredientId: z.uuid().nullable().optional(),
      quantityText: z.string().nullable(),
      unitText: z.string().nullable(),
      notesText: z.string().nullable(),
    })),
    instructions: z.string(),
  })),
  image: z.object({
    url: z.string(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/i),
  }).nullable(),
}).superRefine((recipe, context) => {
  if (recipe.image && recipe.image.url !== `/api/recipes/${recipe.id}/image`) {
    context.addIssue({
      code: 'custom',
      path: ['image', 'url'],
      message: 'Recipe image URL must be its authenticated application endpoint.',
    });
  }
});

const recipeEditSchema = z.object({
  id: recipeIdSchema,
  name: z.string(),
  sourceText: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  servingsText: z.string().nullable(),
  prepTimeText: z.string().nullable(),
  cookTimeText: z.string().nullable(),
  dateAddedAtUtc: z.iso.datetime({ offset: true }).nullable(),
  isArchived: z.boolean().optional(),
  hasImage: z.boolean().optional(),
  imageCleanupPending: z.boolean().optional(),
  version: z.number().int().nonnegative(),
  tags: z.array(z.object({
    position: z.number().int().nonnegative(),
    text: z.string(),
  })),
  steps: z.array(z.object({
    id: z.uuid(),
    position: z.number().int().nonnegative(),
    instructions: z.string(),
    items: z.array(z.object({
      id: z.uuid(),
      position: z.number().int().nonnegative(),
      kind: recipeStepItemKindSchema,
      ingredientId: z.uuid().nullable(),
      text: z.string(),
      quantityText: z.string().nullable(),
      unitText: z.string().nullable(),
      notesText: z.string().nullable(),
    })),
  })),
});

const recipeAuthoringOptionsSchema = z.object({
  tags: z.array(z.string()),
  units: z.array(z.string()),
  sources: z.array(z.string()),
});

const problemDetailsSchema = z.object({
  title: z.string().optional(),
  detail: z.string().optional(),
  status: z.number().optional(),
  errors: z.record(z.string(), z.array(z.string())).optional(),
});

export type RecipeList = z.infer<typeof recipeListSchema>;
export type RecipeFilterOptions = z.infer<typeof recipeFilterOptionsSchema>;
export type RecipeSummary = RecipeList['items'][number];
export type RecipeStepItemKind = z.infer<typeof recipeStepItemKindSchema>;
export type RecipeDetail = z.infer<typeof recipeDetailSchema>;
export type RecipeEdit = z.infer<typeof recipeEditSchema>;
export type RecipeAuthoringOptions = z.infer<typeof recipeAuthoringOptionsSchema>;
export type RecipeImageMetadata = NonNullable<RecipeDetail['image']>;
export class RecipeApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, status: number, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = 'RecipeApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

export function invalidResponse(status: number): RecipeApiError {
  return new RecipeApiError('The server returned an invalid recipe response.', status);
}

export async function responseProblem(
  response: Response,
): Promise<z.infer<typeof problemDetailsSchema> | undefined> {
  const payload: unknown = await response.json().catch(() => undefined);
  const parsed = problemDetailsSchema.safeParse(payload);
  return parsed.success ? parsed.data : undefined;
}

export async function getJson<T>(
  path: string,
  schema: z.ZodType<T>,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(path, { method: 'GET', signal, requiresSession: true });
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw new RecipeApiError('Unable to reach the recipe service. Please try again.', 0);
  }

  if (!response.ok) {
    const problem = await responseProblem(response);
    throw new RecipeApiError(
      problem?.detail ?? problem?.title ?? 'The recipe request failed. Please try again.',
      response.status,
      problem?.errors,
    );
  }

  const payload: unknown = await response.json().catch(() => undefined);
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw invalidResponse(response.status);
  }
  return parsed.data;
}

export function getRecipeList(
  parameters: {
    search: string;
    tag?: string;
    source?: string;
    tags?: string[];
    favouritesOnly?: boolean;
    sort?: 'name-asc' | 'name-desc' | 'date-added-asc' | 'date-added-desc';
    page: number;
    pageSize: number;
  },
  signal?: AbortSignal,
): Promise<RecipeList> {
  const query = new URLSearchParams({
    page: String(parameters.page),
    pageSize: String(parameters.pageSize),
  });
  if (parameters.search.trim()) {
    query.set('search', parameters.search.trim());
  }
  if (parameters.tag?.trim()) {
    query.set('tag', parameters.tag.trim());
  }
  if (parameters.source !== undefined) {
    query.set('source', parameters.source);
  }
  for (const tag of parameters.tags ?? []) {
    if (tag.trim()) {
      query.append('tags', tag.trim());
    }
  }
  if (parameters.favouritesOnly) {
    query.set('favouritesOnly', 'true');
  }
  if (parameters.sort) {
    query.set('sort', parameters.sort);
  }
  return getJson(`/api/recipes?${query}`, recipeListSchema, signal);
}

export function getRecipeFilterOptions(
  signal?: AbortSignal,
): Promise<RecipeFilterOptions> {
  return getJson('/api/recipes/filter-options', recipeFilterOptionsSchema, signal);
}

export function getRecipe(id: string, signal?: AbortSignal): Promise<RecipeDetail> {
  if (!isRecipeId(id)) {
    return Promise.reject(new RecipeApiError('Recipe ID must be a UUID.', 0));
  }
  return getJson(`/api/recipes/${encodeURIComponent(id)}`, recipeDetailSchema, signal);
}

export interface RecipeWriteTag {
  position: number;
  text: string;
}

export interface RecipeWriteItem {
  id: string | null;
  position: number;
  kind: RecipeStepItemKind;
  ingredientId: string | null;
  text: string;
  quantityText: string | null;
  unitText: string | null;
  notesText: string | null;
}

export interface RecipeWriteStep {
  id: string | null;
  position: number;
  instructions: string;
  items: RecipeWriteItem[];
}

export interface RecipeWriteRequest {
  name: string;
  sourceText: string | null;
  sourceUrl: string | null;
  servingsText: string | null;
  prepTimeText: string | null;
  cookTimeText: string | null;
  tags: RecipeWriteTag[];
  steps: RecipeWriteStep[];
  version?: number;
}

export function getRecipeEdit(id: string, signal?: AbortSignal): Promise<RecipeEdit> {
  if (!isRecipeId(id)) {
    return Promise.reject(new RecipeApiError('Recipe ID must be a UUID.', 0));
  }
  return getJson(`/api/recipes/${encodeURIComponent(id)}/edit`, recipeEditSchema, signal);
}

export function getRecipeAuthoringOptions(signal?: AbortSignal): Promise<RecipeAuthoringOptions> {
  return getJson('/api/recipes/authoring-options', recipeAuthoringOptionsSchema, signal);
}

async function writeRecipe<T>(
  path: string,
  method: 'POST' | 'PUT',
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(path, {
      method,
      ...(body instanceof FormData ? {} : { headers: { 'Content-Type': 'application/json' } }),
      body: body instanceof FormData ? body : JSON.stringify(body),
      signal,
      requiresSession: true,
    });
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw new RecipeApiError('Unable to reach the recipe service. Please try again.', 0);
  }

  if (!response.ok) {
    const problem = await responseProblem(response);
    throw new RecipeApiError(
      problem?.detail ?? problem?.title ?? 'The recipe request failed. Please try again.',
      response.status,
      problem?.errors,
    );
  }
  const payload: unknown = await response.json().catch(() => undefined);
  const parsed = recipeEditSchema.safeParse(payload);
  if (!parsed.success) {
    throw invalidResponse(response.status);
  }
  return parsed.data as T;
}

export function createRecipe(request: RecipeWriteRequest, signal?: AbortSignal): Promise<RecipeEdit> {
  const body = {
    name: request.name,
    sourceText: request.sourceText,
    sourceUrl: request.sourceUrl,
    servingsText: request.servingsText,
    prepTimeText: request.prepTimeText,
    cookTimeText: request.cookTimeText,
    tags: request.tags,
    steps: request.steps,
  };
  return writeRecipe<RecipeEdit>('/api/recipes', 'POST', body, signal);
}

export function updateRecipe(
  id: string,
  request: RecipeWriteRequest,
  signal?: AbortSignal,
): Promise<RecipeEdit> {
  if (!isRecipeId(id)) {
    return Promise.reject(new RecipeApiError('Recipe ID must be a UUID.', 0));
  }
  return writeRecipe<RecipeEdit>(
    `/api/recipes/${encodeURIComponent(id)}`,
    'PUT',
    request,
    signal,
  );
}

export function saveRecipeWithPhoto(
  id: string | null,
  request: RecipeWriteRequest,
  photo: Blob | null,
  signal?: AbortSignal,
): Promise<RecipeEdit> {
  if (id !== null && !isRecipeId(id)) {
    return Promise.reject(new RecipeApiError('Recipe ID must be a UUID.', 0));
  }
  const form = new FormData();
  form.set('recipe', JSON.stringify(request));
  form.set('photoAction', photo ? 'replace' : 'remove');
  if (photo) form.set('file', photo, 'recipe-photo.jpg');
  const path = id
    ? `/api/recipes/${encodeURIComponent(id)}/with-photo`
    : '/api/recipes/with-photo';
  return writeRecipe<RecipeEdit>(path, id ? 'PUT' : 'POST', form, signal);
}

const recipeFavouriteSchema = z.object({
  id: recipeIdSchema,
  isFavourite: z.boolean(),
  version: z.number().int().nonnegative(),
});

export type RecipeFavourite = z.infer<typeof recipeFavouriteSchema>;

export async function setRecipeFavourite(
  id: string,
  isFavourite: boolean,
  version: number,
  signal?: AbortSignal,
): Promise<RecipeFavourite> {
  if (!isRecipeId(id)) {
    return Promise.reject(new RecipeApiError('Recipe ID must be a UUID.', 0));
  }

  let response: Response;
  try {
    response = await apiFetch(`/api/recipes/${encodeURIComponent(id)}/favourite`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isFavourite, version }),
      signal,
      requiresSession: true,
    });
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw new RecipeApiError('Unable to reach the recipe service. Please try again.', 0);
  }

  if (!response.ok) {
    const problem = await responseProblem(response);
    throw new RecipeApiError(
      problem?.detail ?? problem?.title ?? 'Unable to update favourite state. Please try again.',
      response.status,
      problem?.errors,
    );
  }
  const result = await getJsonResponse(response, recipeFavouriteSchema);
  if (result.id !== id || result.isFavourite !== isFavourite) {
    throw invalidResponse(response.status);
  }
  return result;
}

const recipeArchiveSchema = z.object({
  id: recipeIdSchema,
  isArchived: z.boolean(),
  isFavourite: z.boolean(),
  version: z.number().int().nonnegative(),
});

export type RecipeArchive = z.infer<typeof recipeArchiveSchema>;

async function setRecipeArchive(
  id: string,
  archived: boolean,
  version: number,
  signal?: AbortSignal,
): Promise<RecipeArchive> {
  if (!isRecipeId(id)) {
    return Promise.reject(new RecipeApiError('Recipe ID must be a UUID.', 0));
  }

  let response: Response;
  try {
    response = await apiFetch(
      `/api/recipes/${encodeURIComponent(id)}${archived ? '/archive' : '/restore'}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version }),
        signal,
        requiresSession: true,
      },
    );
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new RecipeApiError('Unable to reach the recipe service. Please try again.', 0);
  }

  if (!response.ok) {
    const problem = await responseProblem(response);
    throw new RecipeApiError(
      problem?.detail ?? problem?.title ?? 'Unable to change recipe archive state. Please try again.',
      response.status,
      problem?.errors,
    );
  }
  const result = await getJsonResponse(response, recipeArchiveSchema);
  if (result.id !== id || result.isArchived !== archived) {
    throw invalidResponse(response.status);
  }
  return result;
}

export function archiveRecipe(id: string, version: number, signal?: AbortSignal): Promise<RecipeArchive> {
  return setRecipeArchive(id, true, version, signal);
}

export function restoreRecipe(id: string, version: number, signal?: AbortSignal): Promise<RecipeArchive> {
  return setRecipeArchive(id, false, version, signal);
}

export function getArchivedRecipeList(signal?: AbortSignal): Promise<RecipeList> {
  return getJson('/api/recipes/archived', recipeListSchema, signal);
}

async function getJsonResponse<T>(
  response: Response,
  schema: z.ZodType<T>,
): Promise<T> {
  const payload: unknown = await response.json().catch(() => undefined);
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw invalidResponse(response.status);
  }
  return parsed.data;
}

const recipeImagePathSchema = z.string().regex(
  /^\/api\/recipes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/image$/i,
);
const imageContentTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

const recipeImageWriteSchema = z.object({
  id: recipeIdSchema,
  url: z.string(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
  sha256: z.string(),
  version: z.number().int().nonnegative(),
  cleanupPending: z.boolean().optional(),
});

export type RecipeImageWrite = z.infer<typeof recipeImageWriteSchema>;

export async function uploadRecipeImage(
  id: string,
  version: number,
  file: Blob,
  signal?: AbortSignal,
): Promise<RecipeImageWrite> {
  if (!isRecipeId(id)) {
    return Promise.reject(new RecipeApiError('Recipe ID must be a UUID.', 0));
  }
  const form = new FormData();
  form.set('version', String(version));
  form.set('file', file, 'recipe-photo.jpg');
  let response: Response;
  try {
    response = await apiFetch(`/api/recipes/${encodeURIComponent(id)}/image`, {
      method: 'PUT',
      body: form,
      signal,
      requiresSession: true,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new RecipeApiError('Unable to reach the recipe image service. Please try again.', 0);
  }
  if (!response.ok) {
    const problem = await responseProblem(response);
    throw new RecipeApiError(
      problem?.detail ?? problem?.title ?? 'Unable to save the recipe photo. Please try again.',
      response.status,
      problem?.errors,
    );
  }
  const result = await getJsonResponse(response, recipeImageWriteSchema);
  if (result.id !== id || result.url !== `/api/recipes/${id}/image`) {
    throw invalidResponse(response.status);
  }
  return result;
}

export async function deleteRecipeImage(
  id: string,
  version: number,
  signal?: AbortSignal,
): Promise<RecipeImageWrite> {
  if (!isRecipeId(id)) {
    return Promise.reject(new RecipeApiError('Recipe ID must be a UUID.', 0));
  }
  let response: Response;
  try {
    response = await apiFetch(`/api/recipes/${encodeURIComponent(id)}/image`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version }),
      signal,
      requiresSession: true,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new RecipeApiError('Unable to reach the recipe image service. Please try again.', 0);
  }
  if (!response.ok) {
    const problem = await responseProblem(response);
    throw new RecipeApiError(
      problem?.detail ?? problem?.title ?? 'Unable to remove the recipe photo. Please try again.',
      response.status,
      problem?.errors,
    );
  }
  return getJsonResponse(response, recipeImageWriteSchema);
}

export async function getRecipeImage(path: string, signal?: AbortSignal): Promise<Blob> {
  if (!recipeImagePathSchema.safeParse(path).success) {
    throw new RecipeApiError('Recipe image URL must be a same-origin application endpoint.', 0);
  }

  let response: Response;
  try {
    response = await apiFetch(path, { method: 'GET', signal, requiresSession: true });
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    throw new RecipeApiError('Unable to reach the recipe image service. Please try again.', 0);
  }

  if (!response.ok) {
    const problem = await responseProblem(response);
    throw new RecipeApiError(
      problem?.detail ?? problem?.title ?? 'The recipe image request failed. Please try again.',
      response.status,
    );
  }

  const contentType = response.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (!contentType || !imageContentTypes.has(contentType)) {
    throw invalidResponse(response.status);
  }

  const blob = await response.blob();
  if (blob.size === 0) {
    throw invalidResponse(response.status);
  }
  return blob;
}
