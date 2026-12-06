import { useState } from 'react';
import LookupTypeahead from '../../ingredients/components/LookupTypeahead';
import { toTitleCase } from '../../../shared/utils/titleCase';
import IconButton from '../../../shared/components/IconButton';
import { Trash2 } from '../../../shared/components/icons';
import ModalContainer from '../../../shared/components/ModalContainer';
import { useDiaryFoodChoices } from '../hooks/useDiaryFoodChoices';
import {
  createDiaryMeal,
  DiaryApiError,
  type DiaryEntryWrite,
} from '../services/diaryApi';

interface DiaryMealComposerProps {
  profileId: string;
  date: string;
  onSaved: () => void;
  onClose: () => void;
}

function DiaryMealComposer({ profileId, date, onSaved, onClose }: DiaryMealComposerProps) {
  const { ingredients, recipes, error: foodChoicesError } = useDiaryFoodChoices();
  const [kind, setKind] = useState<'ingredient' | 'recipe' | 'freeText'>('ingredient');
  const [sourceId, setSourceId] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [basis, setBasis] = useState<'grams' | 'servings'>('grams');
  const [manualUnit, setManualUnit] = useState<'kcal' | 'kJ'>('kcal');
  const [manualValue, setManualValue] = useState('');
  const [time, setTime] = useState(() => new Intl.DateTimeFormat('en-NZ', {
    timeZone: 'Pacific/Auckland',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date()));
  const [entries, setEntries] = useState<DiaryEntryWrite[]>([]);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  function addEntry() {
    setError('');
    const name = kind === 'freeText'
      ? toTitleCase(description)
      : toTitleCase(sourceName);
    if (!name.trim()) {
      setError('Enter a description or choose a source.');
      return;
    }
    if (kind !== 'freeText' && !amount.trim()) {
      setError('Enter an amount.');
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
    if (kind !== 'freeText') setAmount('');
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
      initialFocusSelector="#add-meal-heading" locked={isSaving} onClose={onClose}>
      <div className="food-diary-section">
      <h2 id="add-meal-heading" tabIndex={-1} autoFocus>Add Meal</h2>
      {(error || foodChoicesError) && <p role="alert">{error || foodChoicesError}</p>}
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
        <div className="food-diary-form-row food-diary-amount-row">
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
            <input id="entry-amount" type="number" min="0.001" step="0.001" placeholder="1"
              value={amount} onChange={(event) => setAmount(event.target.value)} />
          </div>
        </div>
      )}
      <div className="food-diary-manual-energy" role="group" aria-label="Manual energy fields">
        <p id="manual-energy-heading" className="food-diary-manual-energy-heading">Manual energy (optional)</p>
        <div className="food-diary-form-row food-diary-manual-energy-row">
          <div className="food-diary-field">
            <label htmlFor="manual-unit">Manual energy unit</label>
            <select id="manual-unit" className="dropdown" value={manualUnit}
              onChange={(event) => setManualUnit(event.target.value as 'kcal' | 'kJ')}>
              <option value="kcal">calories</option>
              <option value="kJ">kJ</option>
            </select>
          </div>
          <div className="food-diary-field food-diary-manual-energy-value">
            <label htmlFor="manual-energy">Manual energy (optional)</label>
            <input id="manual-energy" type="number" min="0" step="0.001"
              value={manualValue} onChange={(event) => setManualValue(event.target.value)} />
          </div>
          <button className="btn btn-secondary" type="button" onClick={addEntry}>Add item</button>
        </div>
      </div>
      {entries.length > 0 && (
        <ul className="food-diary-entry-list" aria-label="Meal entries">
          {entries.map((entry, index) => (
            <li key={`${entry.displayDescription}-${index}`}>
              <span>{entry.displayDescription}</span>
              <button className="btn btn-danger-secondary food-diary-entry-remove-text" type="button"
                onClick={() => setEntries((current) => current.filter((_, itemIndex) => itemIndex !== index))}>
                Remove
              </button>
              <IconButton label={`Remove ${entry.displayDescription}`} tooltip="Remove"
                icon={<Trash2 aria-hidden="true" />} variant="btn-danger-secondary btn-mobile-icon"
                disabled={isSaving}
                onClick={() => setEntries((current) => current.filter((_, itemIndex) => itemIndex !== index))} />
            </li>
          ))}
        </ul>
      )}
      </fieldset>
      <div className="food-diary-meal-actions">
        <button className="btn btn-primary" type="button" onClick={() => void saveMeal()}
          disabled={isSaving || entries.length === 0}>{isSaving ? 'Saving…' : 'Save meal'}</button>
        <button className="btn btn-danger-secondary" type="button" onClick={onClose}
          disabled={isSaving}>Cancel</button>
      </div>
      </div>
    </ModalContainer>
  );
}

export default DiaryMealComposer;
