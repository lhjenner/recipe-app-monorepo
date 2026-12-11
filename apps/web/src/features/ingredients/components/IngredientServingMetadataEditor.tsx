import type { Dispatch, SetStateAction } from 'react';
import type { IngredientEditorState } from '../models/ingredientFormModel';
import { toTitleCase } from '../../../shared/utils/titleCase';

interface IngredientServingMetadataEditorProps {
  value: IngredientEditorState;
  errorFor: (field: string) => string | undefined;
  onChange: Dispatch<SetStateAction<IngredientEditorState>>;
}

export default function IngredientServingMetadataEditor({
  value,
  errorFor,
  onChange,
}: IngredientServingMetadataEditorProps) {
  return (
    <fieldset aria-label="Serving and conversion metadata">
      <details>
        <summary>Serving and conversion metadata</summary>
        <div className="ingredient-accordion-content">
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
              <span>Recommended serving label</span>
              <input
                value={value.recommendedServingLabel}
                maxLength={200}
                onChange={(event) => {
                  const recommendedServingLabel = event.currentTarget.value;
                  onChange((current) => ({ ...current, recommendedServingLabel }));
                }}
                onBlur={() => {
                  const label = toTitleCase(value.recommendedServingLabel);
                  if (label !== value.recommendedServingLabel) {
                    onChange((current) => ({ ...current, recommendedServingLabel: label }));
                  }
                }}
              />
            </label>
            <label className="ingredient-form-field">
              <span>Count per serving</span>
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
                <option value="egg">Egg</option>
                <option value="banana">Banana</option>
                <option value="onion">Onion</option>
                <option value="avocado">Avocado</option>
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
          <label className="ingredient-checkbox">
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
      </details>
    </fieldset>
  );
}
