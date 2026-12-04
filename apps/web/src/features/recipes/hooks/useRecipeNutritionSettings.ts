import { useEffect, useState, type FormEvent } from 'react';
import {
  createFormDraft,
  errorText,
  makeRequest,
  type FormDraft,
  type LineDraft,
  type LoadResult,
  type SaveError,
} from '../models/recipeNutritionSettingsModel';
import {
  getRecipeNutritionSettings,
  updateRecipeNutritionSettings,
} from '../services/recipeNutritionApi';
import { RecipeApiError } from '../services/recipesApi';

export function useRecipeNutritionSettings(recipeId: string) {
  const [loadResult, setLoadResult] = useState<LoadResult | null>(null);
  const [previewServings, setPreviewServings] = useState('1');
  const [formDraft, setFormDraft] = useState<FormDraft | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const requestKey = `${recipeId}:${loadAttempt}`;

  useEffect(() => {
    const controller = new AbortController();
    void getRecipeNutritionSettings(recipeId, controller.signal).then(
      (settings) => {
        if (!controller.signal.aborted) {
          setLoadResult({ requestKey, settings });
        }
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) {
          setLoadResult({ requestKey, error: errorText(cause) });
        }
      },
    );
    return () => controller.abort();
  }, [recipeId, requestKey]);

  const currentLoad = loadResult?.requestKey === requestKey ? loadResult : null;
  const settings = currentLoad?.settings ?? null;
  const currentSaveError = saveError?.requestKey === requestKey ? saveError : null;
  const currentDraft = formDraft?.requestKey === requestKey
    ? formDraft
    : settings
      ? createFormDraft(settings, requestKey)
      : null;
  const yieldDraft = currentDraft?.yieldValue ?? '';
  const lineDrafts = currentDraft?.lineValues ?? {};

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings) {
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const request = makeRequest(settings, yieldDraft, lineDrafts, previewServings);
      const updatedSettings = await updateRecipeNutritionSettings(recipeId, request);
      setLoadResult({ requestKey, settings: updatedSettings });
      setFormDraft(createFormDraft(updatedSettings, requestKey));
    } catch (cause: unknown) {
      setSaveError({
        requestKey,
        message: errorText(cause),
        fieldErrors: cause instanceof RecipeApiError ? cause.fieldErrors : {},
      });
    } finally {
      setIsSaving(false);
    }
  }

  return {
    settings,
    isLoading: currentLoad === null,
    loadError: currentLoad?.error ?? null,
    saveError: currentSaveError?.message ?? null,
    fieldErrors: currentSaveError?.fieldErrors ?? {},
    isSaving,
    yieldDraft,
    lineDrafts,
    previewServings,
    setPreviewServings,
    setYieldDraft: (value: string) => setFormDraft({
      requestKey,
      yieldValue: value,
      lineValues: lineDrafts,
    }),
    setLineDraft: (id: string, value: LineDraft) => setFormDraft({
      requestKey,
      yieldValue: yieldDraft,
      lineValues: { ...lineDrafts, [id]: value },
    }),
    reload: () => setLoadAttempt((attempt) => attempt + 1),
    save,
  };
}
