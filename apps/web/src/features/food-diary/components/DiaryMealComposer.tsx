import { useEffect, useRef, useState } from 'react';
import ModalContainer from '../../../shared/components/ModalContainer';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { useDiaryFoodChoices } from '../hooks/useDiaryFoodChoices';
import { copyRecordedMealEntries, copySavedMealItems, hasSameRecordedSource, isUnchangedRecordedEntry, validateDraftEntry } from '../models/savedMealDraft';
import { createDiaryMeal, createSavedMeal, updateDiaryMeal, updateSavedMeal, type DiaryMeal, type SavedMeal } from '../services/diaryApi';
import DiaryEntryForm from './DiaryEntryForm';
import DiaryMealEntries, { type DraftMealEntry } from './DiaryMealEntries';

interface DiaryMealComposerProps {
  profileId: string;
  date: string;
  onSaved: () => void;
  onClose: () => void;
  templateMode?: boolean;
  template?: SavedMeal;
  meal?: DiaryMeal;
  onTemplateSaved?: () => void;
}

export default function DiaryMealComposer({
  profileId, date, onSaved, onClose, templateMode = false, template, meal, onTemplateSaved,
}: DiaryMealComposerProps) {
  const { ingredients, recipes, error: foodChoicesError, loading: choicesLoading } = useDiaryFoodChoices();
  const [time, setTime] = useState(() => meal ? meal.localTime.slice(0, 5) : new Intl.DateTimeFormat('en-NZ', {
    timeZone: 'Pacific/Auckland', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date()));
  const [entries, setEntries] = useState<DraftMealEntry[]>(() => meal ? copyRecordedMealEntries(meal.entries) : template
    ? copySavedMealItems(template.items, [], []).map((item) => ({ ...item, issue: '' })) : []);
  const [name, setName] = useState(template ? toTitleCase(template.name) : '');
  const [naming, setNaming] = useState(templateMode);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [editingEntry, setEditingEntry] = useState(false);
  const command = useRef<{ payload: string; id: string } | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (naming && !templateMode) nameInput.current?.focus();
  }, [naming, templateMode]);

  const isUnchanged = ({ id, entry }: DraftMealEntry) => isUnchangedRecordedEntry(id, entry, meal);
  const hasRecordedSource = ({ id, entry }: DraftMealEntry) => hasSameRecordedSource(id, entry, meal);

  function issues(asTemplate: boolean) {
    if (choicesLoading && entries.some((item) => (asTemplate || !hasRecordedSource(item)) && item.entry.kind !== 'freeText')) {
      return 'Wait for food choices to finish loading.';
    }
    for (const item of entries) {
      if (!asTemplate && isUnchanged(item)) continue;
      const sourceMissing = (asTemplate || !hasRecordedSource(item)) && (item.entry.kind === 'ingredient'
        ? !ingredients.some((source) => source.id === item.entry.ingredientId)
        : item.entry.kind === 'recipe' && !recipes.some((source) => source.id === item.entry.recipeId));
      const issue = item.issue || (sourceMissing ? 'Source is unavailable or archived; edit or remove this item, or cancel.' : '')
        || validateDraftEntry(item.entry);
      if (issue) return `${item.entry.displayDescription}: ${issue}`;
    }
    return '';
  }

  async function save(asTemplate: boolean) {
    if (editingEntry) { setError('Save or cancel the item edit first.'); return; }
    if (entries.length < (asTemplate ? 2 : 1)) {
      setError(asTemplate ? 'Add at least two items to save a meal.' : 'Add at least one entry.');
      return;
    }
    if (asTemplate && !name.trim()) { setError('Enter a meal name.'); return; }
    const issue = issues(asTemplate);
    const lookupRequired = asTemplate || !meal || entries.some((item) => item.entry.kind !== 'freeText' && !hasRecordedSource(item));
    if (issue || (lookupRequired && foodChoicesError)) { setError(issue || foodChoicesError); return; }
    setError(''); setIsSaving(true);
    try {
      const items = entries.map(({ entry }) => entry);
      if (asTemplate) {
        const title = toTitleCase(name.trim());
        const templateItems = items.map(({ kind, ingredientId, recipeId, displayDescription, requestedAmountJson }) => ({
          kind, ingredientId, recipeId, displayDescription, requestedAmountJson,
        }));
        if (template) await updateSavedMeal(template.id, title, templateItems, template.version);
        else await createSavedMeal(title, templateItems);
        setName(title);
        onTemplateSaved?.();
        if (templateMode) onClose(); else setNaming(false);
      } else if (meal) {
        await updateDiaryMeal(meal.id, meal.diaryDate,
          time === meal.localTime.slice(0, 5) ? meal.localTime : time, meal.version,
          entries.map(({ id, entry }) => ({
            id: meal.entries.some((original) => original.id === id) ? id : null, entry,
          })));
        onSaved(); onClose();
      } else {
        const payload = JSON.stringify({ profileId, date, time, items });
        if (command.current?.payload !== payload) command.current = { payload, id: crypto.randomUUID() };
        await createDiaryMeal(profileId, date, time, items, command.current.id);
        onSaved(); onClose();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the meal.');
    } finally { setIsSaving(false); }
  }

  const heading = templateMode ? template ? 'Edit Meal' : 'Create Meal' : meal ? 'Edit Entry' : 'Add Meal';
  return <ModalContainer labelledBy="add-meal-heading" className="food-diary-meal-dialog"
    initialFocusSelector="#add-meal-heading" locked={isSaving} onClose={onClose}>
    <div className="food-diary-section">
      <h2 id="add-meal-heading" tabIndex={-1} autoFocus>{heading}</h2>
      {(error || foodChoicesError) && <p role="alert">{error || foodChoicesError}</p>}
      <fieldset className="food-diary-meal-fields" aria-label="Meal details" disabled={isSaving}>
        {naming && <div className="food-diary-field">
          <label htmlFor="saved-meal-name">Meal name</label>
          <input id="saved-meal-name" ref={nameInput} maxLength={200} value={name}
            onBlur={() => setName(toTitleCase(name))}
            onChange={(event) => setName(event.target.value)} />
        </div>}
        <DiaryEntryForm ingredients={ingredients} recipes={recipes} templateMode={templateMode} choicesLoading={choicesLoading}
          time={time} onTimeChange={setTime}
          onError={setError} onAdd={(items) => setEntries((current) => [...current, ...items])} />
        {!templateMode && <button className="btn btn-secondary food-diary-save-template-mobile" type="button"
          onClick={() => { if (naming) void save(true); else setNaming(true); }}>
          Save As Meal
        </button>}
        {entries.length > 0 && <DiaryMealEntries entries={entries.map((item) => ({
          ...item,
          issue: item.issue || (!hasRecordedSource(item) && !choicesLoading && !foodChoicesError && (
            item.entry.kind === 'ingredient' ? !ingredients.some((source) => source.id === item.entry.ingredientId)
              : item.entry.kind === 'recipe' && !recipes.some((source) => source.id === item.entry.recipeId)
          ) ? 'Source is unavailable or archived; edit or remove this item, or cancel.' : ''),
        }))} disabled={isSaving} ingredients={ingredients} recipes={recipes} recordedMeal={meal} onEditingChange={setEditingEntry}
          onRemove={(id) => setEntries((current) => current.filter((item) => item.id !== id))}
          onUpdate={(id, entry, amountLabel) => setEntries((current) =>
            current.map((item) => item.id === id ? { ...item, entry, amountLabel, issue: '' } : item))} />}
      </fieldset>
      <div className="food-diary-meal-actions">
        {!templateMode && <button className="btn btn-primary" type="button" onClick={() => void save(false)}
          disabled={isSaving || entries.length === 0}>{isSaving ? 'Saving…' : meal ? 'Save changes' : 'Add to diary'}</button>}
        <button className={`btn ${templateMode ? 'btn-primary' : 'btn-secondary food-diary-save-template-desktop'}`}
          type="button" disabled={isSaving}
          onClick={() => { if (naming) void save(true); else setNaming(true); }}>
          {isSaving && templateMode ? 'Saving…' : 'Save As Meal'}
        </button>
        <button className="btn btn-danger-secondary" type="button" onClick={onClose} disabled={isSaving}>Cancel</button>
      </div>
    </div>
  </ModalContainer>;
}
