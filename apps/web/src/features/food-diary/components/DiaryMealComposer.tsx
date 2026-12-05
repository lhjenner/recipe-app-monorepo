import { useEffect, useState } from 'react';
import LookupTypeahead from '../../ingredients/components/LookupTypeahead';
import { getIngredientList, type LookupValue } from '../../ingredients/services/ingredientsApi';
import { getRecipeList } from '../../recipes/services/recipesApi';
import { toTitleCase } from '../../../shared/utils/titleCase';
import ModalContainer from '../../../shared/components/ModalContainer';
import {
  createDiaryMeal,
  DiaryApiError,
  type DiaryEntryWrite,
} from '../services/diaryApi';

interface DiaryMealComposerProps {
  profileId: string;
  profileName: string;
  date: string;
  onSaved: () => void;
  onClose: () => void;
}

function DiaryMealComposer({ profileId, profileName, date, onSaved, onClose }: DiaryMealComposerProps) {
  const [ingredients, setIngredients] = useState<LookupValue[]>([]);
  const [recipes, setRecipes] = useState<LookupValue[]>([]);
  const [kind, setKind] = useState<'ingredient' | 'recipe' | 'freeText'>('ingredient');
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('1');
  const [basis, setBasis] = useState<'grams' | 'servings'>('grams');
  const [manualUnit, setManualUnit] = useState<'kcal' | 'kJ'>('kcal');
  const [manualValue, setManualValue] = useState('');
  const [time, setTime] = useState('12:00');
  const [entries, setEntries] = useState<DiaryEntryWrite[]>([]);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      getIngredientList({ search: '', page: 1, pageSize: 200, archived: false }, controller.signal),
      getRecipeList({ search: '', page: 1, pageSize: 200 }, controller.signal),
    ]).then(([ingredientList, recipeList]) => {
      setIngredients(ingredientList.items.map((item) => ({ id: item.id, name: item.name })));
      setRecipes(recipeList.items.map((item) => ({ id: item.id, name: item.name })));
    }).catch((caught: unknown) => {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error ? caught.message : 'Could not load food choices.');
      }
    });
    return () => controller.abort();
  }, []);

  function addEntry() {
    setError('');
    const name = kind === 'freeText'
      ? toTitleCase(description)
      : toTitleCase(sourceName);
    if (!name.trim()) {
      setError('Enter a description or choose a source.');
      return;
    }

    let requestedAmountJson: string;
    if (kind === 'ingredient') {
      if (!sourceId) {
        setError('Choose an Ingredient.');
        return;
      }
      requestedAmountJson = JSON.stringify(
        basis === 'grams'
          ? { basis: 'grams', grams: Number(amount), ...(manualValue.trim() ? manualEnergy() : {}) }
          : { basis: 'servings', servings: amount, ...(manualValue.trim() ? manualEnergy() : {}) },
      );
    } else if (kind === 'recipe') {
      if (!sourceId) {
        setError('Choose a Recipe.');
        return;
      }
      requestedAmountJson = JSON.stringify({
        servings: Number(amount),
        ...(manualValue.trim() ? manualEnergy() : {}),
      });
    } else {
      requestedAmountJson = JSON.stringify(manualValue.trim() ? manualEnergy() : {});
    }

    setEntries((current) => [...current, {
      kind,
      ingredientId: kind === 'ingredient' ? sourceId : null,
      recipeId: kind === 'recipe' ? sourceId : null,
      displayDescription: name,
      requestedAmountJson,
    }]);
    setDescription('');
    setSourceId(null);
    setSourceName('');
    setManualValue('');
  }

  function manualEnergy(): Record<string, number> {
    return manualUnit === 'kJ'
      ? { manualKj: Number(manualValue) }
      : { manualKcal: Number(manualValue) };
  }

  async function saveMeal() {
    if (entries.length === 0) {
      setError('Add at least one entry.');
      return;
    }
    setError('');
    setIsSaving(true);
    try {
      await createDiaryMeal(profileId, date, time, entries, crypto.randomUUID());
      onSaved();
      onClose();
    } catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not save the meal.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ModalContainer labelledBy="add-meal-heading" className="food-diary-meal-dialog"
      initialFocusSelector="#meal-time" locked={isSaving} onClose={onClose}>
      <div className="food-diary-section">
      <h2 id="add-meal-heading">Add Meal</h2>
      <p>{toTitleCase(profileName)} - {date}</p>
      {error && <p role="alert">{error}</p>}
      <fieldset className="food-diary-meal-fields" aria-label="Meal details" disabled={isSaving}>
      <div className="food-diary-form-row">
        <div className="food-diary-field">
          <label htmlFor="meal-time">Time</label>
          <input id="meal-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
        </div>
        <div className="food-diary-field">
          <label htmlFor="entry-kind">Food type</label>
          <select id="entry-kind" className="dropdown" value={kind}
            onChange={(event) => {
              setKind(event.target.value as 'ingredient' | 'recipe' | 'freeText');
              setSourceId(null);
              setSourceName('');
            }}>
            <option value="ingredient">Ingredient</option>
            <option value="recipe">Recipe</option>
            <option value="freeText">Free text</option>
          </select>
        </div>
      </div>
      {kind !== 'freeText' ? (
        <LookupTypeahead
          label={kind === 'ingredient' ? 'Ingredient' : 'Recipe'}
          accessibleLabel={kind === 'ingredient' ? 'Ingredient' : 'Recipe'}
          options={kind === 'ingredient' ? ingredients : recipes}
          value={sourceName}
          selectedId={sourceId}
          onChange={(id, name) => {
            setSourceId(id);
            setSourceName(name);
          }}
        />
      ) : (
        <div className="food-diary-field">
          <label htmlFor="free-text-description">Description</label>
          <input id="free-text-description" value={description} maxLength={200}
            onBlur={() => setDescription(toTitleCase(description))}
            onChange={(event) => setDescription(event.target.value)} />
        </div>
      )}
      {kind !== 'freeText' && (
        <div className="food-diary-form-row">
          {kind === 'ingredient' && (
            <div className="food-diary-field">
              <label htmlFor="ingredient-basis">Amount basis</label>
              <select id="ingredient-basis" className="dropdown" value={basis}
                onChange={(event) => setBasis(event.target.value as 'grams' | 'servings')}>
                <option value="grams">Grams</option>
                <option value="servings">Servings</option>
              </select>
            </div>
          )}
          <div className="food-diary-field">
            <label htmlFor="entry-amount">{kind === 'recipe' ? 'Recipe servings' : 'Amount'}</label>
            <input id="entry-amount" type="number" min="0.001" step="0.001"
              value={amount} onChange={(event) => setAmount(event.target.value)} />
          </div>
        </div>
      )}
      <div className="food-diary-form-row">
        <div className="food-diary-field">
          <label htmlFor="manual-unit">Manual energy unit</label>
          <select id="manual-unit" className="dropdown" value={manualUnit}
            onChange={(event) => setManualUnit(event.target.value as 'kcal' | 'kJ')}>
            <option value="kcal">kcal</option>
            <option value="kJ">kJ</option>
          </select>
        </div>
        <div className="food-diary-field">
          <label htmlFor="manual-energy">Manual energy (optional)</label>
          <input id="manual-energy" type="number" min="0" step="0.001"
            value={manualValue} onChange={(event) => setManualValue(event.target.value)} />
        </div>
        <button className="btn btn-secondary" type="button" onClick={addEntry}>Add item</button>
      </div>
      {entries.length > 0 && (
        <ul className="food-diary-entry-list" aria-label="Meal entries">
          {entries.map((entry, index) => (
            <li key={`${entry.displayDescription}-${index}`}>
              <span>{entry.displayDescription}</span>
              <button className="btn btn-secondary" type="button"
                onClick={() => setEntries((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      </fieldset>
      <div className="food-diary-meal-actions">
        <button className="btn btn-secondary" type="button" onClick={onClose}
          disabled={isSaving}>Cancel</button>
        <button className="btn btn-primary" type="button" onClick={() => void saveMeal()}
          disabled={isSaving || entries.length === 0}>{isSaving ? 'Saving…' : 'Save meal'}</button>
      </div>
      </div>
    </ModalContainer>
  );
}

export default DiaryMealComposer;
