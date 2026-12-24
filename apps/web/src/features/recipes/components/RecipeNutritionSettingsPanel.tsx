import { useState } from 'react';
import { TriangleAlert } from '../../../shared/components/icons';
import { formatEnergy } from '../models/recipeNutritionSettingsModel';
import { useRecipeNutritionSettings } from '../hooks/useRecipeNutritionSettings';
import RecipeNutritionSettingsModal from './RecipeNutritionSettingsModal';

export default function RecipeNutritionSettingsPanel({ recipeId }: { recipeId: string }) {
  const nutrition = useRecipeNutritionSettings(recipeId);
  const [isOpen, setIsOpen] = useState(false);
  const { settings } = nutrition;
  const missingLines = settings?.lines.filter((line) =>
    line.unresolvedReason !== null || line.hasStaleResolution) ?? [];
  const isIncomplete = settings !== null && (
    settings.completeness !== 'complete'
    || settings.hasStaleYield
    || missingLines.length > 0
  );
  const hasPerServingEnergy = settings !== null
    && settings.lineCompleteness !== 'unknown'
    && settings.energyPerServingKcal !== null
    && settings.energyPerServingKj !== null;

  return (
    <section className={`recipe-nutrition-settings${isIncomplete ? ' is-incomplete' : ''}`}
      aria-labelledby="recipe-nutrition-heading">
      <details>
        <summary>
          <h2 id="recipe-nutrition-heading">Nutrition per serving</h2>
          {isIncomplete && (
            <TriangleAlert className="recipe-nutrition-summary-warning" size={20}
              role="img" aria-label="Nutrition information is incomplete" />
          )}
        </summary>
        {settings && (
          <>
            <p aria-live="polite">
              Calories per serve:
              {hasPerServingEnergy
                ? <>
                  {' '}{formatEnergy(settings.energyPerServingKcal)} kcal ·
                  {' '}{formatEnergy(settings.energyPerServingKj)} kJ
                </>
                : ' Unavailable'}
            </p>
            <div
              className={isIncomplete ? 'warning-banner' : 'recipe-nutrition-controls'}
              role={isIncomplete ? 'status' : undefined}
            >
              {isIncomplete && (
                <p>
                  Nutrition information is incomplete.
                </p>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                aria-haspopup="dialog"
                onClick={() => setIsOpen(true)}
              >
                {isIncomplete
                  ? 'View missing information'
                  : 'Nutrition settings'}
              </button>
            </div>
          </>
        )}
      </details>
      {nutrition.isLoading && <p role="status">Loading nutrition settings…</p>}
      {nutrition.loadError && (
        <div className="recipe-nutrition-error" role="alert">
          <p>{nutrition.loadError}</p>
          <button type="button" className="btn btn-secondary" onClick={nutrition.reload}>
            Retry nutrition settings
          </button>
        </div>
      )}
      {settings && isOpen && (
        <RecipeNutritionSettingsModal
          nutrition={nutrition}
          settings={settings}
          missingLines={missingLines}
          onClose={() => setIsOpen(false)}
        />
      )}
    </section>
  );
}
