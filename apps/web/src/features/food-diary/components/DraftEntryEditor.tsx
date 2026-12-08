import { useId, useState } from 'react';
import LookupTypeahead from '../../ingredients/components/LookupTypeahead';
import type { LookupValue } from '../../ingredients/services/ingredientsApi';
import type { DiaryEntryWrite } from '../services/diaryApi';
import { amountLabel, ingredientAmount, validateDraftEntry, type IngredientAmountBasis } from '../models/savedMealDraft';
import { toTitleCase } from '../../../shared/utils/titleCase';

interface Props {
  entry: DiaryEntryWrite;
  onSave: (entry: DiaryEntryWrite, label: string | null) => void;
  onCancel: () => void;
  ingredients: LookupValue[];
  recipes: LookupValue[];
  allowRecordedSource?: boolean;
}

export default function DraftEntryEditor({ entry, onSave, onCancel, ingredients, recipes, allowRecordedSource = false }: Props) {
  const prefix = useId();
  let parsed: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(entry.requestedAmountJson);
    if (value && typeof value === 'object' && !Array.isArray(value)) parsed = value as Record<string, unknown>;
  } catch { /* Invalid data is repaired through the fields below. */ }
  const [basis, setBasis] = useState<IngredientAmountBasis>(
    parsed.basis === 'units' ? 'units' : parsed.basis === 'servings' ? 'servings' : 'grams');
  const [amount, setAmount] = useState(String(parsed.basis === 'grams' ? parsed.grams ?? ''
    : parsed.basis === 'units' ? parsed.units ?? '' : parsed.servings ?? ''));
  const [unit, setUnit] = useState(parsed.manualKj !== undefined ? 'kJ' : 'kcal');
  const [manual, setManual] = useState(String(parsed.manualKj ?? parsed.manualKcal ?? ''));
  const [error, setError] = useState('');
  const [sourceId, setSourceId] = useState(entry.kind === 'ingredient' ? entry.ingredientId : entry.recipeId);
  const [sourceName, setSourceName] = useState(entry.displayDescription);

  function save() {
    if (entry.kind === 'freeText' && !sourceName.trim()) {
      setError('Enter a description.');
      return;
    }
    const energy = manual.trim() ? { [unit === 'kJ' ? 'manualKj' : 'manualKcal']: Number(manual) } : {};
    const requested = entry.kind === 'freeText' ? energy : entry.kind === 'recipe'
      ? { servings: Number(amount), ...energy }
      : { ...ingredientAmount(basis, amount), ...energy };
    const options = entry.kind === 'ingredient' ? ingredients : recipes;
    const originalSourceId = entry.kind === 'ingredient' ? entry.ingredientId : entry.recipeId;
    if (entry.kind !== 'freeText' && !options.some((source) => source.id === sourceId)
      && !(allowRecordedSource && sourceId === originalSourceId)) {
      setError('Choose an available replacement source.');
      return;
    }
    const updated = {
      ...entry,
      ingredientId: entry.kind === 'ingredient' ? sourceId : null,
      recipeId: entry.kind === 'recipe' ? sourceId : null,
      displayDescription: entry.kind === 'freeText' ? toTitleCase(sourceName.trim()) : sourceName,
      requestedAmountJson: JSON.stringify(requested),
    };
    const issue = validateDraftEntry(updated);
    if (issue) { setError(issue); return; }
    onSave(updated, amountLabel(updated));
  }

  return (
    <div className="food-diary-draft-editor">
      {error && <p role="alert">{error}</p>}
      {entry.kind === 'freeText' && <div className="food-diary-field">
        <label htmlFor={`${prefix}-description`}>Description for {entry.displayDescription}</label>
        <input id={`${prefix}-description`} value={sourceName} maxLength={200}
          onBlur={() => setSourceName(toTitleCase(sourceName))}
          onChange={(event) => setSourceName(event.target.value)} />
      </div>}
      {entry.kind !== 'freeText' && <LookupTypeahead
        label={`Replacement ${entry.kind === 'ingredient' ? 'Ingredient' : 'Recipe'}`}
        accessibleLabel={`Replacement ${entry.kind === 'ingredient' ? 'Ingredient' : 'Recipe'}`}
        options={entry.kind === 'ingredient' ? ingredients : recipes}
        value={sourceName} selectedId={sourceId}
        onChange={(id, name) => { setSourceId(id); setSourceName(name); }} />}
      {entry.kind !== 'freeText' && (
        <div className="food-diary-form-row">
          <div className="food-diary-field">
            <label htmlFor={`${prefix}-amount`}>Amount for {entry.displayDescription}</label>
            <input id={`${prefix}-amount`} value={amount}
              onChange={(event) => setAmount(event.target.value)} />
          </div>
          {entry.kind === 'ingredient' && <div className="food-diary-field">
            <label htmlFor={`${prefix}-basis`}>Amount basis</label>
            <select id={`${prefix}-basis`} className="dropdown" value={basis}
              onChange={(event) => setBasis(event.target.value as IngredientAmountBasis)}>
              <option value="grams">Grams</option><option value="servings">Servings</option>
              <option value="units">Units</option>
            </select>
          </div>}
        </div>
      )}
      <div className="food-diary-form-row">
        <div className="food-diary-field">
          <label htmlFor={`${prefix}-energy`}>Manual energy for {entry.displayDescription}</label>
          <input id={`${prefix}-energy`} type="number" min="0" value={manual}
            onChange={(event) => setManual(event.target.value)} />
        </div>
        <div className="food-diary-field">
          <label htmlFor={`${prefix}-unit`}>Energy unit</label>
          <select id={`${prefix}-unit`} className="dropdown" value={unit}
            onChange={(event) => setUnit(event.target.value)}>
            <option value="kcal">calories</option><option value="kJ">kJ</option>
          </select>
        </div>
      </div>
      {entry.kind !== 'freeText' && manual.trim() && <p>
        Manual energy is a total, not energy per unit. Changing the amount does not scale it; Save item confirms this total.
      </p>}
      <div className="food-diary-meal-actions">
        <button type="button" className="btn btn-primary" onClick={save}>Save item</button>
        <button type="button" className="btn btn-danger-secondary" onClick={onCancel}>Cancel edit</button>
      </div>
    </div>
  );
}
