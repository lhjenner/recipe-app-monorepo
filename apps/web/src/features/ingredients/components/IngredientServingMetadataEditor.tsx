import type { Dispatch, SetStateAction } from 'react';
import type { IngredientEditorState } from '../models/ingredientFormModel';
import { toTitleCase } from '../../../shared/utils/titleCase';

interface IngredientServingMetadataEditorProps {
  value: IngredientEditorState;
  errorFor: (field: string) => string | undefined;
  onChange: Dispatch<SetStateAction<IngredientEditorState>>;
  embedded?: boolean;
}

export default function IngredientServingMetadataEditor({
  value,
  errorFor,
  onChange,
  embedded = false,
}: IngredientServingMetadataEditorProps) {
  const existingFoodUnit = ['egg', 'onion', 'banana', 'avocado'].find((unit) => unit === value.countUnit);
  const content = (
    <div className={embedded ? 'ingredient-serving-content' : 'ingredient-accordion-content'}>
      <div className="ingredient-serving-grid">
        <label className="ingredient-form-field">
          <span>Recommended serving weight (g)</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.001"
            min="0"
            aria-invalid={Boolean(errorFor('Serving.RecommendedServingGrams'))}
            value={value.recommendedServingGrams}
            onChange={(event) => {
              const recommendedServingGrams = event.currentTarget.value;
              onChange((current) => ({ ...current, recommendedServingGrams }));
            }}
          />
          {errorFor('Serving.RecommendedServingGrams') && (
            <span className="ingredient-field-error">{errorFor('Serving.RecommendedServingGrams')}</span>
          )}
        </label>
        <label className="ingredient-form-field">
          <span>Pieces per serve</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.001"
            min="0"
            aria-invalid={Boolean(errorFor('Serving.CountPerServing'))}
            value={value.countPerServing}
            onChange={(event) => {
              const countPerServing = event.currentTarget.value;
              onChange((current) => ({ ...current, countPerServing }));
            }}
          />
          {errorFor('Serving.CountPerServing') && (
            <span className="ingredient-field-error">{errorFor('Serving.CountPerServing')}</span>
          )}
        </label>
        <label className="ingredient-form-field">
          <span>Count unit</span>
          <select
            value={value.countUnit}
            onChange={(event) => {
              const countUnit = event.currentTarget.value;
              onChange((current) => ({ ...current, countUnit }));
            }}
          >
            <option value="">Not set</option>
            <option value="piece">Piece</option>
            <option value="item">Item</option>
            <option value="whole">Whole</option>
            <option value="slice">Slice</option>
            <option value="bar">Bar</option>
            <option value="tin">Tin</option>
            <option value="can">Can</option>
            <option value="bunch">Bunch</option>
            <option value="clove">Clove</option>
            {existingFoodUnit && <option value={existingFoodUnit}>{toTitleCase(existingFoodUnit)} (existing)</option>}
          </select>
        </label>
        <label className="ingredient-form-field">
          <span>Density (g/ml)</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.001"
            min="0"
            aria-invalid={Boolean(errorFor('Serving.GramsPerMl'))}
            value={value.gramsPerMl}
            onChange={(event) => {
              const gramsPerMl = event.currentTarget.value;
              onChange((current) => ({ ...current, gramsPerMl }));
            }}
          />
          {errorFor('Serving.GramsPerMl') && (
            <span className="ingredient-field-error">{errorFor('Serving.GramsPerMl')}</span>
          )}
        </label>
        <label className="ingredient-form-field">
          <span>Serving or conversion source</span>
          <input
            value={value.servingSource}
            maxLength={1000}
            onChange={(event) => {
              const servingSource = event.currentTarget.value;
              onChange((current) => ({ ...current, servingSource }));
            }}
          />
        </label>
      </div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={value.isAveragePortion}
          onChange={(event) => {
            const isAveragePortion = event.currentTarget.checked;
            onChange((current) => ({ ...current, isAveragePortion }));
          }}
        />
        <span>Average portion estimate</span>
      </label>
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <fieldset aria-label="Serving and conversion metadata">
      <details>
        <summary>Serving and conversion metadata</summary>
        {content}
      </details>
    </fieldset>
  );
}
