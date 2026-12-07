import { useEffect, useRef, useState } from 'react';
import LookupTypeahead from '../../ingredients/components/LookupTypeahead';
import type { LookupValue } from '../../ingredients/services/ingredientsApi';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { validateDraftEntry, copySavedMealItems } from '../models/savedMealDraft';
import { listSavedMeals, type DiaryEntryWrite, type SavedMeal } from '../services/diaryApi';
import type { DraftMealEntry } from './DiaryMealEntries';

interface Props {
  ingredients: LookupValue[];
  recipes: LookupValue[];
  templateMode: boolean;
  choicesLoading: boolean;
  time: string;
  onTimeChange: (value: string) => void;
  onAdd: (entries: DraftMealEntry[]) => void;
  onError: (message: string) => void;
}

export default function DiaryEntryForm({
  ingredients, recipes, templateMode, choicesLoading, time, onTimeChange, onAdd, onError,
}: Props) {
  const [kind, setKind] = useState<'ingredient' | 'recipe' | 'freeText' | 'savedMeal'>('ingredient');
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [basis, setBasis] = useState<'grams' | 'servings'>('grams');
  const [manualUnit, setManualUnit] = useState<'kcal' | 'kJ'>('kcal');
  const [manualValue, setManualValue] = useState('');
  const [savedMeals, setSavedMeals] = useState<SavedMeal[]>([]);
  const savedMealsRequest = useRef<AbortController | null>(null);

  useEffect(() => () => savedMealsRequest.current?.abort(), []);

  function changeKind(value: typeof kind) {
    savedMealsRequest.current?.abort();
    setKind(value);
    setSourceId(null);
    setSourceName('');
    if (value === 'savedMeal') {
      const controller = new AbortController();
      savedMealsRequest.current = controller;
      setSavedMeals([]);
      void listSavedMeals(controller.signal).then((meals) => {
        if (!controller.signal.aborted) setSavedMeals(meals);
      }).catch((caught: unknown) => {
        if (!controller.signal.aborted) onError(caught instanceof Error ? caught.message : 'Could not load saved meals.');
      });
    }
  }

  function addEntry() {
    onError('');
    if (kind === 'savedMeal') {
      if (choicesLoading) { onError('Wait for food choices to finish loading.'); return; }
      const selected = savedMeals.find((meal) => meal.id === sourceId);
      if (!selected) { onError('Choose a saved meal.'); return; }
      if (selected.items.length < 2) { onError('This saved meal has fewer than two items; edit or cancel.'); return; }
      onAdd(copySavedMealItems(selected.items, ingredients, recipes));
      setSourceId(null); setSourceName('');
      return;
    }
    const name = toTitleCase(kind === 'freeText' ? description : sourceName);
    if (!name.trim()) { onError('Enter a description or choose a source.'); return; }
    if (kind !== 'freeText' && !amount.trim()) { onError('Enter an amount.'); return; }
    if (kind !== 'freeText' && !sourceId) { onError(`Choose ${kind === 'ingredient' ? 'an Ingredient' : 'a Recipe'}.`); return; }
    const energy = manualValue.trim() ? { [manualUnit === 'kJ' ? 'manualKj' : 'manualKcal']: Number(manualValue) } : {};
    const requested = kind === 'freeText' ? energy : kind === 'recipe'
      ? { servings: Number(amount), ...energy } : basis === 'grams'
        ? { basis, grams: Number(amount), ...energy } : { basis, servings: amount, ...energy };
    const entry: DiaryEntryWrite = {
      kind, ingredientId: kind === 'ingredient' ? sourceId : null,
      recipeId: kind === 'recipe' ? sourceId : null, displayDescription: name,
      requestedAmountJson: JSON.stringify(requested),
    };
    const issue = validateDraftEntry(entry);
    if (issue) { onError(issue); return; }
    const amountLabel = kind === 'freeText' ? null : kind === 'ingredient' && basis === 'grams'
      ? `${amount} g` : `${amount} ${Number(amount) === 1 ? 'serving' : 'servings'}`;
    onAdd([{ id: crypto.randomUUID(), entry, amountLabel }]);
    setDescription(''); setSourceId(null); setSourceName(''); setAmount(''); setManualValue('');
  }

  return <>
    <div className="food-diary-form-row">
    {!templateMode && <div className="food-diary-field">
      <label htmlFor="meal-time">Time</label>
      <input id="meal-time" type="time" value={time} onChange={(event) => onTimeChange(event.target.value)} />
    </div>}
    <div className="food-diary-field">
      <label htmlFor="entry-kind">Food type</label>
      <select id="entry-kind" className="dropdown" value={kind}
        onChange={(event) => changeKind(event.target.value as typeof kind)}>
        <option value="ingredient">Ingredient</option><option value="recipe">Recipe</option>
        <option value="freeText">Free text</option>
        {!templateMode && <option value="savedMeal">Saved meal</option>}
      </select>
    </div>
    </div>
    {kind !== 'freeText' ? <LookupTypeahead
      label={kind === 'ingredient' ? 'Ingredient' : kind === 'recipe' ? 'Recipe' : 'Saved meal'}
      accessibleLabel={kind === 'ingredient' ? 'Ingredient' : kind === 'recipe' ? 'Recipe' : 'Saved meal'}
      options={kind === 'ingredient' ? ingredients : kind === 'recipe' ? recipes : savedMeals}
      value={sourceName} selectedId={sourceId}
      onChange={(id, name) => { setSourceId(id); setSourceName(name); }} />
      : <div className="food-diary-field"><label htmlFor="free-text-description">Description</label>
        <input id="free-text-description" value={description} maxLength={200}
          onBlur={() => setDescription(toTitleCase(description))}
          onChange={(event) => setDescription(event.target.value)} /></div>}
    {kind === 'savedMeal' ? <button className="btn btn-secondary" type="button" onClick={addEntry}>Add item</button> :
      <div className="food-diary-quantity-row">
        {kind !== 'freeText' && <div className="food-diary-form-row food-diary-amount-row">
          <div className="food-diary-field">
            <label htmlFor="entry-amount">{kind === 'recipe' ? 'Recipe servings' : 'Amount'}</label>
            <input id="entry-amount" type="number" min="0.001" step="0.001" placeholder="1"
              value={amount} onChange={(event) => setAmount(event.target.value)} />
          </div>
          {kind === 'ingredient' && <div className="food-diary-field">
            <label htmlFor="ingredient-basis">Amount basis</label>
            <select id="ingredient-basis" className="dropdown" value={basis}
              onChange={(event) => setBasis(event.target.value as 'grams' | 'servings')}>
              <option value="grams">Grams</option><option value="servings">Servings</option>
            </select>
          </div>}
        </div>}
        <div className="food-diary-manual-energy" role="group" aria-label="Manual energy fields">
          <p id="manual-energy-heading" className="food-diary-manual-energy-heading">Manual energy (optional)</p>
          <div className="food-diary-form-row food-diary-manual-energy-row">
            <div className="food-diary-field food-diary-manual-energy-value">
              <input id="manual-energy" type="number" min="0" step="0.001" aria-labelledby="manual-energy-heading"
                value={manualValue} onChange={(event) => setManualValue(event.target.value)} />
            </div>
            <div className="food-diary-field food-diary-manual-energy-unit">
              <select id="manual-unit" className="dropdown" value={manualUnit} aria-label="Manual energy unit"
                onChange={(event) => setManualUnit(event.target.value as 'kcal' | 'kJ')}>
                <option value="kcal">calories</option><option value="kJ">kJ</option>
              </select>
            </div>
            <button className="btn btn-secondary" type="button" onClick={addEntry}>Add item</button>
          </div>
        </div>
      </div>}
  </>;
}
