import { z } from 'zod';
import { apiFetch } from '../../../shared/services/apiClient.js';

const weekdaySchema = z.enum(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']);
const mealTypeSchema = z.enum(['lunch', 'dinner']);

const occurrenceSchema = z.object({
  id: z.uuid(),
  recipeId: z.uuid(),
  name: z.string(),
  isArchived: z.boolean(),
  isAvailable: z.boolean(),
  mealType: mealTypeSchema,
  position: z.number().int(),
});

const daySchema = z.object({
  id: z.uuid().nullable(),
  date: z.iso.date(),
  note: z.string().nullable(),
  version: z.number().int().nonnegative().nullable(),
  occurrences: z.array(occurrenceSchema),
});

const rangeSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  days: z.array(daySchema),
});

const clearPreviewSchema = z.object({
  start: z.iso.date(),
  end: z.iso.date(),
  plan: rangeSchema,
  groceryListVersion: z.number().int().nonnegative().nullable(),
  groceryMatches: z.array(z.object({
    occurrenceId: z.uuid(),
    recipeId: z.uuid(),
    recipeName: z.string(),
    outstandingContributionCount: z.number().int().nonnegative(),
  })),
});

const preferenceSchema = z.object({
  weekStart: weekdaySchema,
  version: z.number().int().nonnegative(),
});

export type MealPlanDay = z.infer<typeof daySchema>;
export type MealPlanMealType = z.infer<typeof mealTypeSchema>;
export type MealPlannerRange = z.infer<typeof rangeSchema>;
export type MealPlannerClearPreview = z.infer<typeof clearPreviewSchema>;
export type MealPlannerPreference = z.infer<typeof preferenceSchema>;

export class MealPlannerApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'MealPlannerApiError';
    this.status = status;
  }
}

async function readJson<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, { method: init.method ?? 'GET', ...init });
  if (!response.ok) {
    throw new MealPlannerApiError(response.status === 409
      ? 'The planner changed in another session. Refresh and try again.'
      : 'The meal planner request failed. Please try again.', response.status);
  }
  const parsed = schema.safeParse(await response.json() as unknown);
  if (!parsed.success) {
    throw new MealPlannerApiError('The server returned an invalid meal planner response.', response.status);
  }
  return parsed.data;
}

function writeJson<T>(path: string, method: 'POST' | 'PUT' | 'DELETE', body: unknown, schema: z.ZodType<T>) {
  return readJson(path, schema, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function getMealPlannerPreference(): Promise<MealPlannerPreference> {
  return readJson('/api/meal-planner/preference', preferenceSchema);
}

export function updateMealPlannerPreference(weekStart: z.infer<typeof weekdaySchema>, version: number) {
  return readJson('/api/meal-planner/preference', preferenceSchema, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ weekStart, version }),
  });
}

export function getMealPlannerRange(from: string, to: string): Promise<MealPlannerRange> {
  return readJson(`/api/meal-planner?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, rangeSchema);
}

export function addMealPlanRecipe(
  date: string,
  recipeId: string,
  mealType: MealPlanMealType,
  expectedVersion: number | null,
) {
  return writeJson(`/api/meal-planner/days/${encodeURIComponent(date)}/recipes`, 'POST', {
    recipeId,
    mealType,
    expectedVersion,
  }, daySchema);
}

export function removeMealPlanRecipe(
  date: string,
  occurrenceId: string,
  expectedVersion: number | null,
) {
  return writeJson(`/api/meal-planner/days/${encodeURIComponent(date)}/recipes`, 'DELETE', {
    occurrenceId,
    expectedVersion,
  }, daySchema);
}

export function updateMealPlanNote(date: string, note: string | null, expectedVersion: number | null) {
  return writeJson(`/api/meal-planner/days/${encodeURIComponent(date)}/note`, 'PUT', {
    note,
    expectedVersion,
  }, daySchema);
}

export function moveMealPlanRecipe(
  occurrenceId: string,
  targetDate: string,
  targetMealType: MealPlanMealType,
  sourceVersion: number | null,
  targetVersion: number | null,
) {
  return writeJson('/api/meal-planner/moves/recipes', 'POST', {
    occurrenceId,
    targetDate,
    targetMealType,
    sourceVersion,
    targetVersion,
  }, rangeSchema);
}

export function swapMealPlanRecipes(
  sourceOccurrenceId: string,
  targetOccurrenceId: string,
  sourceVersion: number | null,
  targetVersion: number | null,
) {
  return writeJson('/api/meal-planner/swaps/recipes', 'POST', {
    sourceOccurrenceId,
    targetOccurrenceId,
    sourceVersion,
    targetVersion,
  }, rangeSchema);
}

export function swapMealPlanDays(
  sourceDate: string,
  targetDate: string,
  sourceVersion: number | null,
  targetVersion: number | null,
) {
  return writeJson('/api/meal-planner/swaps/days', 'POST', {
    sourceDate,
    targetDate,
    sourceVersion,
    targetVersion,
  }, rangeSchema);
}

export function swapMealPlanNotes(
  sourceDate: string,
  targetDate: string,
  sourceVersion: number | null,
  targetVersion: number | null,
) {
  return writeJson('/api/meal-planner/swaps/notes', 'POST', {
    sourceDate,
    targetDate,
    sourceVersion,
    targetVersion,
  }, rangeSchema);
}

export function getMealPlannerClearPreview(start: string, end: string): Promise<MealPlannerClearPreview> {
  const query = new URLSearchParams({ start, end });
  return readJson(`/api/meal-planner/clear-preview?${query}`, clearPreviewSchema);
}

export function clearMealPlannerWeek(
  preview: MealPlannerClearPreview,
  removeGroceryContributions: boolean,
) {
  return writeJson('/api/meal-planner/clear', 'POST', {
    start: preview.start,
    end: preview.end,
    expectedDays: preview.plan.days.map(({ date, version }) => ({ date, version })),
    removeGroceryContributions,
    expectedGroceryListVersion: removeGroceryContributions ? preview.groceryListVersion : null,
  }, rangeSchema);
}

