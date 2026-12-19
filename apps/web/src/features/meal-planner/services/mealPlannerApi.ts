import { z } from 'zod';
import { apiFetch } from '../../../shared/services/apiClient.js';

const weekdaySchema = z.enum(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']);

const occurrenceSchema = z.object({
  id: z.uuid(),
  recipeId: z.uuid(),
  name: z.string(),
  isArchived: z.boolean(),
  isAvailable: z.boolean(),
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

const preferenceSchema = z.object({
  weekStart: weekdaySchema,
  version: z.number().int().nonnegative(),
});

export type MealPlanDay = z.infer<typeof daySchema>;
export type MealPlannerRange = z.infer<typeof rangeSchema>;
export type MealPlannerPreference = z.infer<typeof preferenceSchema>;

async function readJson<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(path, { method: init.method ?? 'GET', ...init });
  if (!response.ok) {
    throw new Error(response.status === 409
      ? 'The planner changed in another session. Refresh and try again.'
      : 'The meal planner request failed. Please try again.');
  }
  const parsed = schema.safeParse(await response.json() as unknown);
  if (!parsed.success) {
    throw new Error('The server returned an invalid meal planner response.');
  }
  return parsed.data;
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

