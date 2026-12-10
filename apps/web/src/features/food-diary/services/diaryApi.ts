import { z } from 'zod';
import { apiFetch } from '../../../shared/services/apiClient.js';

const profileSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  archivedAtUtc: z.iso.datetime({ offset: true }).nullable(),
  version: z.number().int().nonnegative(),
});

const profileListSchema = z.object({
  profiles: z.array(profileSchema),
});

const entrySchema = z.object({
  id: z.uuid(),
  kind: z.enum(['ingredient', 'recipe', 'freeText']),
  ingredientId: z.uuid().nullable(),
  recipeId: z.uuid().nullable(),
  displayDescription: z.string(),
  requestedAmountJson: z.string(),
  energySnapshotJson: z.string().nullable(),
  completeness: z.string(),
  calculationSnapshotJson: z.string(),
  version: z.number().int().nonnegative(),
});

const mealSchema = z.object({
  id: z.uuid(),
  diaryDate: z.iso.date(),
  localTime: z.string(),
  mealNumber: z.number().int().positive(),
  version: z.number().int().nonnegative(),
  entries: z.array(entrySchema),
});

const weightAverageSchema = z.object({
  averageKg: z.number().positive().nullable(),
  availableDays: z.number().int().min(0).max(7),
  estimatedDays: z.number().int().min(0).max(7),
}).refine((average) =>
  average.estimatedDays <= average.availableDays
  && (average.availableDays === 0) === (average.averageKg === null));

const daySchema = z.object({
  profileId: z.uuid(),
  date: z.iso.date(),
  weightKg: z.number().nullable(),
  weightVersion: z.number().int().nonnegative().nullable(),
  weightAverage: weightAverageSchema,
  previousWeightAverage: weightAverageSchema,
  meals: z.array(mealSchema),
});

const graphPointSchema = z.object({
  date: z.iso.date(),
  weightKg: z.number().positive().nullable(),
  isEstimated: z.boolean(),
  averageKg: z.number().positive().nullable(),
  averageDays: z.number().int().min(0).max(7),
  estimatedDays: z.number().int().min(0).max(7),
  energyKcal: z.number().nonnegative().nullable(),
  energyKj: z.number().nonnegative().nullable(),
  completeness: z.enum(['Complete', 'Partial', 'Unknown']).nullable(),
  hasEntries: z.boolean(),
});

const graphSchema = z.object({
  profileId: z.uuid(),
  mode: z.enum(['weight', 'energy']),
  from: z.iso.date(),
  to: z.iso.date(),
  points: z.array(graphPointSchema),
});

export type DiaryProfile = z.infer<typeof profileSchema>;
export type DiaryDay = z.infer<typeof daySchema>;
export type DiaryMeal = z.infer<typeof mealSchema>;
export type DiaryEntry = z.infer<typeof entrySchema>;
export type DiaryGraphMode = z.infer<typeof graphSchema>['mode'];
export type DiaryGraph = z.infer<typeof graphSchema>;

const savedMealItemSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['ingredient', 'recipe', 'freeText']),
  ingredientId: z.uuid().nullable(),
  recipeId: z.uuid().nullable(),
  displayDescription: z.string(),
  requestedAmountJson: z.string(),
  position: z.number().int().nonnegative(),
});

const savedMealSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  version: z.number().int().nonnegative(),
  items: z.array(savedMealItemSchema),
});

export type SavedMeal = z.infer<typeof savedMealSchema>;
export type SavedMealItem = z.infer<typeof savedMealItemSchema>;

export interface DiaryEntryWrite {
  kind: DiaryEntry['kind'];
  ingredientId: string | null;
  recipeId: string | null;
  displayDescription: string;
  requestedAmountJson: string;
  version?: number;
}

export interface DiaryMealEntryUpdate {
  id: string | null;
  entry: DiaryEntryWrite;
}

export interface SavedMealItemWrite {
  kind: DiaryEntry['kind'];
  ingredientId: string | null;
  recipeId: string | null;
  displayDescription: string;
  requestedAmountJson: string;
}

export class DiaryApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, status: number, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = 'DiaryApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function readProblem(response: Response, fallback: string): Promise<DiaryApiError> {
  const problem = await response.json().catch(() => null);
  const errors = problem && typeof problem === 'object'
    ? (problem as { errors?: Record<string, string[]> }).errors ?? {}
    : {};
  const detail = problem && typeof problem === 'object'
    ? (problem as { title?: string; detail?: string }).detail
      ?? Object.values(errors).flat()[0]
      ?? (problem as { title?: string }).title
    : null;
  return new DiaryApiError(detail ?? fallback, response.status, errors);
}

async function send(path: string, method: string, body?: object, signal?: AbortSignal): Promise<Response> {
  try {
    return await apiFetch(path, {
      method,
      signal,
      ...(body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    signal?.throwIfAborted();
    throw new DiaryApiError('The food diary service is unavailable.', 0);
  }
}

export async function listDiaryProfiles(includeArchived = false): Promise<DiaryProfile[]> {
  const response = await send(`/api/diary-profiles?includeArchived=${includeArchived}`, 'GET');
  if (!response.ok) throw await readProblem(response, 'Could not load diary profiles.');
  const result = profileListSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The profile response was invalid.', 502);
  return result.data.profiles;
}

export async function createDiaryProfile(displayName: string): Promise<DiaryProfile> {
  const response = await send('/api/diary-profiles', 'POST', { displayName });
  if (!response.ok) throw await readProblem(response, 'Could not create the profile.');
  const result = profileSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The profile response was invalid.', 502);
  return result.data;
}

export async function renameDiaryProfile(
  id: string,
  displayName: string,
  version: number,
): Promise<DiaryProfile> {
  const response = await send(`/api/diary-profiles/${id}`, 'PUT', { displayName, version });
  if (!response.ok) throw await readProblem(response, 'Could not rename the profile.');
  const result = profileSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The profile response was invalid.', 502);
  return result.data;
}

export async function setDiaryProfileArchived(id: string, archived: boolean): Promise<void> {
  const response = await send(
    `/api/diary-profiles/${id}/${archived ? 'archive' : 'restore'}`,
    'POST',
  );
  if (!response.ok) throw await readProblem(response, 'Could not update the profile.');
}

export async function getDiaryDay(profileId: string, date: string): Promise<DiaryDay> {
  const response = await send(`/api/diary-profiles/${profileId}/days/${date}`, 'GET');
  if (!response.ok) throw await readProblem(response, 'Could not load the diary day.');
  const result = daySchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The diary response was invalid.', 502);
  return result.data;
}

export async function getDiaryGraph(
  profileId: string,
  mode: DiaryGraphMode,
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<DiaryGraph> {
  const query = new URLSearchParams({ mode, from, to });
  const response = await send(
    `/api/diary-profiles/${profileId}/graphs?${query.toString()}`,
    'GET',
    undefined,
    signal,
  );
  if (!response.ok) throw await readProblem(response, 'Could not load the graph.');
  const result = graphSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The graph response was invalid.', 502);
  return result.data;
}

export async function setDiaryWeight(
  profileId: string,
  date: string,
  weightKg: number,
  version: number | null,
): Promise<void> {
  const response = await send(
    `/api/diary-profiles/${profileId}/weights/${date}`,
    'PUT',
    { weightKg, version },
  );
  if (!response.ok) throw await readProblem(response, 'Could not save the weight.');
}

export async function deleteDiaryWeight(
  profileId: string,
  date: string,
  version: number,
): Promise<void> {
  const response = await send(
    `/api/diary-profiles/${profileId}/weights/${date}?version=${version}`,
    'DELETE',
  );
  if (!response.ok) throw await readProblem(response, 'Could not delete the weight.');
}

export async function createDiaryMeal(
  profileId: string,
  diaryDate: string,
  localTime: string,
  entries: DiaryEntryWrite[],
  commandId?: string,
): Promise<DiaryMeal> {
  const response = await send(`/api/diary-profiles/${profileId}/meals`, 'POST', {
    commandId,
    diaryDate,
    localTime,
    entries,
  });
  if (!response.ok) throw await readProblem(response, 'Could not save the meal.');
  const result = mealSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The meal response was invalid.', 502);
  return result.data;
}

export async function updateDiaryMeal(
  id: string,
  diaryDate: string,
  localTime: string,
  version: number,
  entries?: DiaryMealEntryUpdate[],
): Promise<DiaryMeal> {
  const response = await send(`/api/diary-meals/${id}`, 'PUT', {
    diaryDate,
    localTime,
    version,
    ...(entries === undefined ? {} : { entries }),
  });
  if (!response.ok) throw await readProblem(response, 'Could not update the meal.');
  const result = mealSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The meal response was invalid.', 502);
  return result.data;
}

export async function deleteDiaryMeal(id: string): Promise<void> {
  const response = await send(`/api/diary-meals/${id}`, 'DELETE');
  if (!response.ok) throw await readProblem(response, 'Could not delete the meal.');
}

export async function addDiaryEntry(mealId: string, entry: DiaryEntryWrite): Promise<DiaryEntry> {
  const response = await send(`/api/diary-meals/${mealId}/entries`, 'POST', entry);
  if (!response.ok) throw await readProblem(response, 'Could not add the entry.');
  const result = entrySchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The entry response was invalid.', 502);
  return result.data;
}

export async function updateDiaryEntry(
  id: string,
  entry: DiaryEntryWrite,
): Promise<DiaryEntry> {
  const response = await send(`/api/diary-entries/${id}`, 'PUT', entry);
  if (!response.ok) throw await readProblem(response, 'Could not update the entry.');
  const result = entrySchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The entry response was invalid.', 502);
  return result.data;
}

export async function deleteDiaryEntry(id: string): Promise<void> {
  const response = await send(`/api/diary-entries/${id}`, 'DELETE');
  if (!response.ok) throw await readProblem(response, 'Could not delete the entry.');
}

export async function listSavedMeals(signal?: AbortSignal): Promise<SavedMeal[]> {
  const response = await send('/api/diary-saved-meals', 'GET', undefined, signal);
  if (!response.ok) throw await readProblem(response, 'Could not load saved meals.');
  const result = z.array(savedMealSchema).safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The saved-meal response was invalid.', 502);
  return result.data;
}

export async function createSavedMeal(
  name: string,
  items: SavedMealItemWrite[],
): Promise<SavedMeal> {
  const response = await send('/api/diary-saved-meals', 'POST', { name, items });
  if (!response.ok) throw await readProblem(response, 'Could not save the meal template.');
  const result = savedMealSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The saved-meal response was invalid.', 502);
  return result.data;
}

export async function updateSavedMeal(
  id: string,
  name: string,
  items: SavedMealItemWrite[],
  version: number,
): Promise<SavedMeal> {
  const response = await send(`/api/diary-saved-meals/${id}`, 'PUT', { name, items, version });
  if (!response.ok) throw await readProblem(response, 'Could not update the meal template.');
  const result = savedMealSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The saved-meal response was invalid.', 502);
  return result.data;
}

export async function deleteSavedMeal(id: string, version: number): Promise<void> {
  const response = await send(`/api/diary-saved-meals/${id}?version=${version}`, 'DELETE');
  if (!response.ok) throw await readProblem(response, 'Could not delete the meal template.');
}
