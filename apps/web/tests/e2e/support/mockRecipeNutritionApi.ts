interface NutritionLine {
  recipeStepItemId: string;
  ingredientId: string;
  ingredientName: string;
  sourceQuantityText: string | null;
  sourceUnitText: string | null;
  resolutionQuantityText: string | null;
  resolutionUnitText: string | null;
  resolutionGrams: number | null;
  isIncluded: boolean | null;
  reason: string | null;
  sourceFingerprint: string;
  hasStaleResolution: boolean;
  grams: number | null;
  energyKcal: number | null;
  energyKj: number | null;
  unresolvedReason: string | null;
}

export interface NutritionSettings {
  recipeId: string;
  sourceFingerprint: string;
  recipeVersion: number;
  settingsVersion: number;
  servingsText: string | null;
  yieldServings: number | null;
  hasStaleYield: boolean;
  usesRecipeServings: boolean;
  totalEnergyKcal: number | null;
  totalEnergyKj: number | null;
  energyPerServingKcal: number | null;
  energyPerServingKj: number | null;
  completeness: 'complete' | 'partial' | 'unknown';
  lineCompleteness: 'complete' | 'partial' | 'unknown';
  lines: NutritionLine[];
}

export interface NutritionUpdate {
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

export function completeSettings(
  yieldServings: number | null,
  settingsVersion: number,
  recipeId: string,
): NutritionSettings {
  return {
    recipeId,
    sourceFingerprint: 'a'.repeat(64),
    recipeVersion: 7,
    settingsVersion,
    servingsText: '4-6',
    yieldServings,
    hasStaleYield: false,
    usesRecipeServings: false,
    totalEnergyKcal: 1200,
    totalEnergyKj: 5020.8,
    energyPerServingKcal: yieldServings === null ? null : 300,
    energyPerServingKj: yieldServings === null ? null : 1255.2,
    completeness: yieldServings === null ? 'unknown' : 'complete',
    lineCompleteness: 'complete',
    lines: [{
      recipeStepItemId: '019a0000-0000-7000-8000-000000000011',
      ingredientId: '019a0000-0000-7000-8000-000000000013',
      ingredientName: 'brown rice',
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
}
