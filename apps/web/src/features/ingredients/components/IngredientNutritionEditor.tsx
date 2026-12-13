import { useId, type Dispatch, type SetStateAction } from 'react';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import { nutritionFields, type IngredientEditorState } from '../models/ingredientFormModel';
import IngredientServingMetadataEditor from './IngredientServingMetadataEditor';

interface IngredientNutritionEditorProps {
  value: IngredientEditorState;
  errorFor: (field: string) => string | undefined;
  onChange: Dispatch<SetStateAction<IngredientEditorState>>;
}

export default function IngredientNutritionEditor({ value, errorFor, onChange }: IngredientNutritionEditorProps) {
  const isMobile = useIsMobile();
  const sectionId = useId();
  const nutritionFieldsContent = (
    <>
      <div className="ingredient-nutrition-grid">
        {nutritionFields.map(([field, label]) => (
          <label className="ingredient-form-field" key={field}>
            <span>{label}</span>
            <input
              type="number"
              inputMode="decimal"
              step="any"
              value={value.nutrition[field]}
              onChange={(event) => {
                const next = event.currentTarget.value;
                onChange((current) => ({ ...current, nutrition: { ...current.nutrition, [field]: next } }));
              }}
            />
            {errorFor(`Nutrition.${field}`) && (
              <span className="ingredient-field-error">{errorFor(`Nutrition.${field}`)}</span>
            )}
          </label>
        ))}
      </div>
      <label className="ingredient-form-field">
        <span>Nutrition source (optional)</span>
        <input
          value={value.nutritionSource}
          onChange={(event) => {
            const nutritionSource = event.currentTarget.value;
            onChange((current) => ({ ...current, nutritionSource }));
          }}
        />
      </label>
    </>
  );

  if (isMobile) {
    return (
      <>
        <fieldset key="mobile-nutrition" aria-label="Nutrition per 100 g">
          <details>
            <summary>Nutrition per 100 g</summary>
            <div className="ingredient-accordion-content">{nutritionFieldsContent}</div>
          </details>
        </fieldset>
        <IngredientServingMetadataEditor value={value} errorFor={errorFor} onChange={onChange} />
      </>
    );
  }

  return (
    <fieldset key="desktop-nutrition" aria-label="Nutrition">
      <details>
        <summary>Nutrition</summary>
        <div className="ingredient-accordion-content ingredient-nutrition-sections">
          <section className="ingredient-nutrition-section" aria-labelledby={`${sectionId}-per-100g`}>
            <h3 id={`${sectionId}-per-100g`}>Per 100 g</h3>
            {nutritionFieldsContent}
          </section>
          <section className="ingredient-nutrition-section" aria-labelledby={`${sectionId}-serving`}>
            <h3 id={`${sectionId}-serving`}>Serving and conversion</h3>
            <IngredientServingMetadataEditor value={value} errorFor={errorFor} onChange={onChange} embedded />
          </section>
        </div>
      </details>
    </fieldset>
  );
}
