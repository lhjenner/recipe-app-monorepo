import { formatEnergy } from '../models/recipeNutritionSettingsModel';
import type { RecipeNutritionSettings } from '../services/recipeNutritionApi';

export default function RecipeNutritionPreview({
  settings, servings, onServingsChange,
}: {
  settings: RecipeNutritionSettings;
  servings: string;
  onServingsChange: (value: string) => void;
}) {
  const parsedServings = Number(servings);
  const canPreview = settings.lineCompleteness !== 'unknown'
    && settings.energyPerServingKcal !== null
    && settings.energyPerServingKj !== null;
  const validServings = Number.isFinite(parsedServings) && parsedServings > 0;
  const previewEnergy = canPreview && validServings
    ? settings.energyPerServingKcal! * parsedServings
    : null;
  const previewEnergyKj = canPreview && validServings
    ? settings.energyPerServingKj! * parsedServings
    : null;

  return (
    <div className="recipe-nutrition-summary" aria-live="polite">
      {canPreview ? (
        <>
          <label className="recipe-nutrition-field">
            <span>Preview consumed servings</span>
            <input
              type="number"
              min="0.001"
              max="100000"
              step="0.001"
              value={servings}
              onChange={(event) => onServingsChange(event.target.value)}
            />
          </label>
          <p>
            {settings.completeness === 'partial' ? 'Partial subtotal' : 'Preview energy'}:
            {' '}{formatEnergy(previewEnergy)} kcal · {formatEnergy(previewEnergyKj)} kJ
          </p>
        </>
      ) : <p>Per-serving energy is unavailable.</p>}
    </div>
  );
}
