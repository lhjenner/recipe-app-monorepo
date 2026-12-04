import { toTitleCase } from '../../../shared/utils/titleCase';
import { formatEnergy, type LineDraft } from '../models/recipeNutritionSettingsModel';
import type { RecipeNutritionSettings } from '../services/recipeNutritionApi';

export default function RecipeNutritionLineEditor({
  line,
  draft,
  onChange,
}: {
  line: RecipeNutritionSettings['lines'][number];
  draft: LineDraft;
  onChange: (draft: LineDraft) => void;
}) {
  return (
    <fieldset className="recipe-nutrition-line">
      <legend>{toTitleCase(line.ingredientName)}</legend>
      <p className="recipe-nutrition-source">
        Source amount: {line.sourceQuantityText ?? '—'} {line.sourceUnitText ?? ''}
      </p>
      {line.hasStaleResolution && (
        <p className="recipe-nutrition-warning" role="status">
          The saved resolution is stale because this source line changed.
        </p>
      )}
      <div className="recipe-nutrition-grid">
        <label className="recipe-nutrition-field">
          <span>Resolved quantity</span>
          <input
            aria-label={`Resolved quantity for ${line.ingredientName}`}
            value={draft.quantityText}
            onChange={(event) => onChange({ ...draft, quantityText: event.target.value })}
          />
        </label>
        <label className="recipe-nutrition-field">
          <span>Unit</span>
          <input
            aria-label={`Resolved unit for ${line.ingredientName}`}
            value={draft.unitText}
            onChange={(event) => onChange({ ...draft, unitText: event.target.value })}
          />
        </label>
        <label className="recipe-nutrition-field">
          <span>Or explicit grams</span>
          <input
            aria-label={`Resolved grams for ${line.ingredientName}`}
            type="number"
            min="0.001"
            max="100000"
            step="0.001"
            value={draft.grams}
            onChange={(event) => onChange({ ...draft, grams: event.target.value })}
          />
        </label>
        <label className="recipe-nutrition-field">
          <span>Nutrition treatment</span>
          <select
            aria-label={`Nutrition treatment for ${line.ingredientName}`}
            value={draft.inclusion}
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'source' || value === 'include' || value === 'exclude') {
                onChange({ ...draft, inclusion: value });
              }
            }}
          >
            <option value="source">Use source line</option>
            <option value="include">Explicitly include</option>
            <option value="exclude">Explicitly exclude</option>
          </select>
        </label>
        <label className="recipe-nutrition-field recipe-nutrition-reason">
          <span>Reason for explicit treatment</span>
          <input
            aria-label={`Resolution reason for ${line.ingredientName}`}
            maxLength={500}
            value={draft.reason}
            onChange={(event) => onChange({ ...draft, reason: event.target.value })}
          />
        </label>
      </div>
      {line.unresolvedReason ? (
        <p className="recipe-nutrition-unresolved">{line.unresolvedReason}</p>
      ) : line.isIncluded === false ? (
        <p className="recipe-nutrition-result">Explicitly excluded: {line.reason}</p>
      ) : (
        <p className="recipe-nutrition-result">
          {line.grams ?? '—'} g · {formatEnergy(line.energyKcal)} kcal
        </p>
      )}
    </fieldset>
  );
}
