import ModalContainer from '../../../shared/components/ModalContainer';
import { toTitleCase } from '../../../shared/utils/titleCase';
import type { useRecipeNutritionSettings } from '../hooks/useRecipeNutritionSettings';
import type { RecipeNutritionSettings } from '../services/recipeNutritionApi';
import RecipeNutritionLineEditor from './RecipeNutritionLineEditor';
import RecipeNutritionPreview from './RecipeNutritionPreview';

interface RecipeNutritionSettingsModalProps {
  nutrition: ReturnType<typeof useRecipeNutritionSettings>;
  settings: RecipeNutritionSettings;
  missingLines: RecipeNutritionSettings['lines'];
  onClose: () => void;
}

export default function RecipeNutritionSettingsModal({
  nutrition, settings, missingLines, onClose,
}: RecipeNutritionSettingsModalProps) {
  return (
    <ModalContainer
      labelledBy="recipe-nutrition-dialog-heading"
      className="recipe-nutrition-dialog"
      initialFocusSelector=".recipe-nutrition-close"
      locked={nutrition.isSaving}
      onClose={onClose}
    >
      <header className="recipe-nutrition-dialog-header">
        <h2 id="recipe-nutrition-dialog-heading">Recipe nutrition details</h2>
        <button
          className="btn btn-secondary recipe-nutrition-close"
          type="button"
          disabled={nutrition.isSaving}
          onClick={onClose}
        >
          Close nutrition details
        </button>
      </header>
      {settings.hasStaleYield ? (
        <p className="recipe-nutrition-warning">
          The confirmed yield is stale because the imported serving text changed.
          Review the numeric yield and save to confirm it for this source.
        </p>
      ) : settings.yieldServings === null && (
        <p>A confirmed yield is required before per-serving energy can be calculated.</p>
      )}
      {missingLines.length > 0 ? (
        <>
          <h3>Missing Ingredient information</h3>
          <ul className="recipe-nutrition-missing" aria-label="Ingredients needing nutrition information">
            {missingLines.map((line) => (
              <li key={line.recipeStepItemId}>
                <strong>{toTitleCase(line.ingredientName)}</strong>
                <p>Source amount: {line.sourceQuantityText ?? '—'} {line.sourceUnitText ?? ''}</p>
                {line.hasStaleResolution && (
                  <p>The saved resolution is stale because this source line changed.</p>
                )}
                {line.unresolvedReason && <p>{line.unresolvedReason}</p>}
              </li>
            ))}
          </ul>
          <p>Unresolved Ingredient lines are excluded from the per-serving subtotal.</p>
        </>
      ) : <p>No missing Ingredient information.</p>}

      <details className="recipe-nutrition-editor">
        <summary>Edit nutrition settings</summary>
        <form className="recipe-nutrition-form" onSubmit={(event) => void nutrition.save(event)}>
          <fieldset disabled={nutrition.isSaving}>
            <legend>Recipe servings</legend>
            <p>Imported serving text (unchanged): {settings.servingsText || 'Not provided'}</p>
            {settings.usesRecipeServings ? (
              <p>Using the recipe's existing serving count automatically: {settings.yieldServings}.</p>
            ) : (
              <label className="recipe-nutrition-field">
                <span>Yield in servings</span>
                <input
                  type="number"
                  min="0.001"
                  max="100000"
                  step="0.001"
                  value={nutrition.yieldDraft}
                  onChange={(event) => nutrition.setYieldDraft(event.target.value)}
                />
              </label>
            )}
          </fieldset>
          <fieldset disabled={nutrition.isSaving}>
            <legend>Ingredient-line resolutions</legend>
            <p>Source recipe text is preserved. Blank or unsupported units are not assumed to be items.</p>
            {settings.lines.length === 0
              ? <p>This recipe has no Ingredient lines.</p>
              : settings.lines.map((line) => (
                <RecipeNutritionLineEditor
                  key={line.recipeStepItemId}
                  line={line}
                  draft={nutrition.lineDrafts[line.recipeStepItemId]!}
                  onChange={(draft) => nutrition.setLineDraft(line.recipeStepItemId, draft)}
                />
              ))}
          </fieldset>
          {nutrition.saveError && (
            <p className="recipe-nutrition-error" role="alert">{nutrition.saveError}</p>
          )}
          {Object.keys(nutrition.fieldErrors).length > 0 && (
            <ul className="recipe-nutrition-field-errors" aria-label="Nutrition settings validation errors">
              {Object.entries(nutrition.fieldErrors).flatMap(([field, messages]) =>
                messages.map((message) => <li key={`${field}:${message}`}>{message}</li>))}
            </ul>
          )}
          <RecipeNutritionPreview
            settings={settings}
            servings={nutrition.previewServings}
            onServingsChange={nutrition.setPreviewServings}
          />
          <div className="recipe-nutrition-actions">
            <button className="btn btn-primary" type="submit" disabled={nutrition.isSaving}>
              {nutrition.isSaving ? 'Saving…' : 'Save nutrition settings'}
            </button>
          </div>
        </form>
      </details>
    </ModalContainer>
  );
}
