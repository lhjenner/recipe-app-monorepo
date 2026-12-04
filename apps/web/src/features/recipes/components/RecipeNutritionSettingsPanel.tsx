import { useEffect, useState, type FormEvent } from 'react';
import RecipeNutritionLineEditor from './RecipeNutritionLineEditor';
import {
  createFormDraft,
  errorText,
  formatEnergy,
  makeRequest,
  type FormDraft,
  type LoadResult,
  type SaveError,
} from '../models/recipeNutritionSettingsModel';
import {
  getRecipeNutritionSettings,
  updateRecipeNutritionSettings,
} from '../services/recipeNutritionApi';
import { RecipeApiError } from '../services/recipesApi';

export default function RecipeNutritionSettingsPanel({ recipeId }: { recipeId: string }) {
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
  const isLoading = currentLoad === null;
  const currentSaveError = saveError?.requestKey === requestKey ? saveError : null;
  const error = currentSaveError?.message ?? currentLoad?.error ?? null;
  const fieldErrors = currentSaveError?.fieldErrors ?? {};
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

  const parsedPreviewServings = Number(previewServings);
  const previewEnergy = settings?.energyPerServingKcal !== null
    && settings?.energyPerServingKcal !== undefined
    && Number.isFinite(parsedPreviewServings)
    && parsedPreviewServings > 0
    ? settings.energyPerServingKcal * parsedPreviewServings
    : null;
  const previewEnergyKj = settings?.energyPerServingKj !== null
    && settings?.energyPerServingKj !== undefined
    && Number.isFinite(parsedPreviewServings)
    && parsedPreviewServings > 0
    ? settings.energyPerServingKj * parsedPreviewServings
    : null;
  const isComplete = settings?.lineCompleteness === 'complete';

  return (
    <section className="recipe-nutrition-settings" aria-labelledby="recipe-nutrition-heading">
      <h2 id="recipe-nutrition-heading">Recipe nutrition settings</h2>
      {isLoading && <p role="status">Loading nutrition settings…</p>}
      {error && (
        <div className="recipe-nutrition-error" role="alert">
          <p>{error}</p>
          {!settings && !isLoading && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              Retry nutrition settings
            </button>
          )}
        </div>
      )}
      {settings && (
        <form className="recipe-nutrition-form" onSubmit={(event) => void save(event)}>
          <fieldset>
            <legend>Confirmed recipe yield</legend>
            <p>
              Imported serving text (unchanged): {settings.servingsText || 'Not provided'}
            </p>
            {settings.hasStaleYield && (
              <p className="recipe-nutrition-warning" role="status">
                The confirmed yield is stale because the imported serving text changed.
                Review the numeric yield and save to confirm it for this source.
              </p>
            )}
            <label className="recipe-nutrition-field">
              <span>Yield in servings</span>
              <input
                type="number"
                min="0.001"
                max="100000"
                step="0.001"
                value={yieldDraft}
                onChange={(event) => setFormDraft({
                  requestKey,
                  yieldValue: event.target.value,
                  lineValues: lineDrafts,
                })}
              />
            </label>
          </fieldset>

          <fieldset>
            <legend>Ingredient-line resolutions</legend>
            <p>Source recipe text is preserved. Blank or unsupported units are not assumed to be items.</p>
            {settings.lines.length === 0
              ? <p>This recipe has no Ingredient lines.</p>
              : settings.lines.map((line) => (
                <RecipeNutritionLineEditor
                  key={line.recipeStepItemId}
                  line={line}
                  draft={lineDrafts[line.recipeStepItemId]!}
                  onChange={(draft) => setFormDraft({
                    requestKey,
                    yieldValue: yieldDraft,
                    lineValues: { ...lineDrafts, [line.recipeStepItemId]: draft },
                  })}
                />
              ))}
          </fieldset>

          {Object.keys(fieldErrors).length > 0 && (
            <ul className="recipe-nutrition-field-errors" aria-label="Nutrition settings validation errors">
              {Object.entries(fieldErrors).flatMap(([field, messages]) =>
                messages.map((message) => <li key={`${field}:${message}`}>{message}</li>))}
            </ul>
          )}

          <div className="recipe-nutrition-summary" aria-live="polite">
            <h3>{isComplete ? 'Recipe energy' : 'Known energy subtotal'}</h3>
            <p>{formatEnergy(settings.totalEnergyKcal)} kcal · {formatEnergy(settings.totalEnergyKj)} kJ</p>
            {settings.energyPerServingKcal === null ? (
              <p>A confirmed yield is required before per-serving energy can be calculated.</p>
            ) : (
              <>
                <p>
                  {settings.completeness === 'partial' ? 'Partial per-serving subtotal' : 'Per serving'}:
                  {' '}{formatEnergy(settings.energyPerServingKcal)} kcal ·
                  {' '}{formatEnergy(settings.energyPerServingKj)} kJ
                </p>
                <label className="recipe-nutrition-field">
                  <span>Preview consumed servings</span>
                  <input
                    type="number"
                    min="0.001"
                    max="100000"
                    step="0.001"
                    value={previewServings}
                    onChange={(event) => setPreviewServings(event.target.value)}
                  />
                </label>
                <p>
                  {settings.completeness === 'partial' ? 'Partial subtotal' : 'Preview energy'}:
                  {' '}{formatEnergy(previewEnergy)} kcal · {formatEnergy(previewEnergyKj)} kJ
                </p>
              </>
            )}
            {settings.lines.some((line) => line.unresolvedReason !== null) && (
              <p>Unresolved Ingredient lines are excluded from this known subtotal.</p>
            )}
          </div>

          <div className="recipe-nutrition-actions">
            <button className="btn btn-primary" type="submit" disabled={isSaving}>
              {isSaving ? 'Saving…' : 'Save nutrition settings'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
