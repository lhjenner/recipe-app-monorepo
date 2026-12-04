import type {
  RecipeNutritionSettings,
  UpdateRecipeNutritionSettingsRequest,
} from '../services/recipeNutritionApi';

export type InclusionChoice = 'source' | 'include' | 'exclude';

export interface LineDraft {
  quantityText: string;
  unitText: string;
  grams: string;
  inclusion: InclusionChoice;
  reason: string;
}

export interface LoadResult {
  requestKey: string;
  settings?: RecipeNutritionSettings;
  error?: string;
}

export interface SaveError {
  requestKey: string;
  message: string;
  fieldErrors: Record<string, string[]>;
}

export interface FormDraft {
  requestKey: string;
  yieldValue: string;
  lineValues: Record<string, LineDraft>;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Unable to load nutrition settings.';
}

export function createLineDrafts(settings: RecipeNutritionSettings): Record<string, LineDraft> {
  return Object.fromEntries(settings.lines.map((line) => [line.recipeStepItemId, line.hasStaleResolution
    ? {
      quantityText: '',
      unitText: '',
      grams: '',
      inclusion: 'source' as const,
      reason: '',
    }
    : {
      quantityText: line.resolutionQuantityText ?? '',
      unitText: line.resolutionUnitText ?? '',
      grams: line.resolutionGrams?.toString() ?? '',
      inclusion: line.isIncluded === true
        ? 'include' as const
        : line.isIncluded === false
          ? 'exclude' as const
          : 'source' as const,
      reason: line.reason ?? '',
    }]));
}

export function createFormDraft(settings: RecipeNutritionSettings, requestKey: string): FormDraft {
  return {
    requestKey,
    yieldValue: settings.hasStaleYield ? '' : settings.yieldServings?.toString() ?? '',
    lineValues: createLineDrafts(settings),
  };
}

export function formatEnergy(value: number | null): string {
  return value === null
    ? 'Unknown'
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
}

export function makeRequest(
  settings: RecipeNutritionSettings,
  yieldValue: string,
  lineDrafts: Record<string, LineDraft>,
  previewServings: string,
): UpdateRecipeNutritionSettingsRequest {
  const parsedYield = yieldValue.trim() === '' ? null : Number(yieldValue);
  const parsedPreview = previewServings.trim() === '' ? null : Number(previewServings);

  if ((parsedYield !== null
      && (!Number.isFinite(parsedYield)
        || parsedYield <= 0
        || parsedYield > 100_000
        || (yieldValue.split('.')[1]?.length ?? 0) > 3))
    || (parsedPreview !== null
      && (!Number.isFinite(parsedPreview)
        || parsedPreview <= 0
        || parsedPreview > 100_000
        || (previewServings.split('.')[1]?.length ?? 0) > 3))) {
    throw new Error('Enter valid positive serving amounts.');
  }

  const lines = settings.lines.map((line) => {
    const draft = lineDrafts[line.recipeStepItemId]!;
    const grams = draft.grams.trim() === '' ? null : Number(draft.grams);
    if (grams !== null
      && (!Number.isFinite(grams)
        || grams <= 0
        || grams > 100_000
        || (draft.grams.split('.')[1]?.length ?? 0) > 3)) {
      throw new Error(`Enter valid positive grams for ${line.ingredientName}.`);
    }
    return {
      recipeStepItemId: line.recipeStepItemId,
      quantityText: draft.quantityText.trim() || null,
      unitText: draft.unitText.trim() || null,
      grams,
      isIncluded: draft.inclusion === 'source'
        ? null
        : draft.inclusion === 'include',
      reason: draft.reason.trim() || null,
    };
  });

  return {
    recipeVersion: settings.recipeVersion,
    sourceFingerprint: settings.sourceFingerprint,
    settingsVersion: settings.settingsVersion,
    yieldServings: settings.usesRecipeServings ? null : parsedYield,
    lines,
  };
}
