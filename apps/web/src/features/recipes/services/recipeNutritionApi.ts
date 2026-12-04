import { z } from 'zod';
import { apiFetch } from '../../../shared/services/apiClient';
import {
  getJson,
  invalidResponse,
  isRecipeId,
  RecipeApiError,
  responseProblem,
} from './recipesApi';

const nutritionLineSchema = z.object({
  recipeStepItemId: z.uuid(),
  ingredientId: z.uuid(),
  ingredientName: z.string(),
  sourceQuantityText: z.string().nullable(),
  sourceUnitText: z.string().nullable(),
  resolutionQuantityText: z.string().nullable(),
  resolutionUnitText: z.string().nullable(),
  resolutionGrams: z.number().positive().nullable(),
  isIncluded: z.boolean().nullable(),
  reason: z.string().nullable(),
  sourceFingerprint: z.string().regex(/^[0-9a-f]{64}$/i),
  hasStaleResolution: z.boolean(),
  grams: z.number().positive().nullable(),
  energyKcal: z.number().nonnegative().nullable(),
  energyKj: z.number().nonnegative().nullable(),
  unresolvedReason: z.string().nullable(),
});

const nutritionSettingsSchema = z.object({
  recipeId: z.uuid(),
  sourceFingerprint: z.string().regex(/^[0-9a-f]{64}$/i),
  recipeVersion: z.number().int().nonnegative(),
  settingsVersion: z.number().int().nonnegative(),
  servingsText: z.string().nullable(),
  yieldServings: z.number().positive().nullable(),
  hasStaleYield: z.boolean(),
  usesRecipeServings: z.boolean(),
  totalEnergyKcal: z.number().nonnegative().nullable(),
  totalEnergyKj: z.number().nonnegative().nullable(),
  energyPerServingKcal: z.number().nonnegative().nullable(),
  energyPerServingKj: z.number().nonnegative().nullable(),
  completeness: z.enum(['complete', 'partial', 'unknown']),
  lineCompleteness: z.enum(['complete', 'partial', 'unknown']),
  lines: z.array(nutritionLineSchema),
});

export type RecipeNutritionSettings = z.infer<typeof nutritionSettingsSchema>;
export interface UpdateRecipeNutritionSettingsRequest {
  recipeVersion: number;
  sourceFingerprint: string;
  settingsVersion: number;
  yieldServings: number | null;
  lines: Array<{
    recipeStepItemId: string;
    quantityText: string | null;
    unitText: string | null;
    grams: number | null;
    isIncluded: boolean | null;
    reason: string | null;
  }>;
}

export function getRecipeNutritionSettings(
  id: string,
  signal?: AbortSignal,
): Promise<RecipeNutritionSettings> {
  if (!isRecipeId(id)) {
    return Promise.reject(new RecipeApiError('Recipe ID must be a UUID.', 0));
  }
  return getJson(
    `/api/recipes/${encodeURIComponent(id)}/nutrition-settings`,
    nutritionSettingsSchema,
    signal,
  );
}

export async function updateRecipeNutritionSettings(
  id: string,
  request: UpdateRecipeNutritionSettingsRequest,
): Promise<RecipeNutritionSettings> {
  if (!isRecipeId(id)) {
    throw new RecipeApiError('Recipe ID must be a UUID.', 0);
  }

  let response: Response;
  try {
    response = await apiFetch(`/api/recipes/${encodeURIComponent(id)}/nutrition-settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      requiresSession: true,
    });
  } catch {
    throw new RecipeApiError('Unable to reach the recipe service. Please try again.', 0);
  }

  if (!response.ok) {
    const problem = await responseProblem(response);
    throw new RecipeApiError(
      problem?.detail ?? problem?.title ?? 'The nutrition settings could not be saved.',
      response.status,
      problem?.errors,
    );
  }

  const payload: unknown = await response.json().catch(() => undefined);
  const parsed = nutritionSettingsSchema.safeParse(payload);
  if (!parsed.success) {
    throw invalidResponse(response.status);
  }
  return parsed.data;
}
