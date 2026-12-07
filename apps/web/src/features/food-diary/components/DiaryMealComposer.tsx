import { useEffect, useRef, useState } from 'react';
import ModalContainer from '../../../shared/components/ModalContainer';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { useDiaryFoodChoices } from '../hooks/useDiaryFoodChoices';
import { copySavedMealItems, validateDraftEntry } from '../models/savedMealDraft';
import { createDiaryMeal, createSavedMeal, updateSavedMeal, type SavedMeal } from '../services/diaryApi';
import DiaryEntryForm from './DiaryEntryForm';
import DiaryMealEntries, { type DraftMealEntry } from './DiaryMealEntries';

interface DiaryMealComposerProps {
  profileId: string;
  date: string;
  onSaved: () => void;
  onClose: () => void;
  templateMode?: boolean;
  template?: SavedMeal;
  onTemplateSaved?: () => void;
}

export default function DiaryMealComposer({
  profileId, date, onSaved, onClose, templateMode = false, template, onTemplateSaved,
}: DiaryMealComposerProps) {
  const { ingredients, recipes, error: foodChoicesError, loading: choicesLoading } = useDiaryFoodChoices();
  const [time, setTime] = useState(() => new Intl.DateTimeFormat('en-NZ', {
    timeZone: 'Pacific/Auckland', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date()));
  const [entries, setEntries] = useState<DraftMealEntry[]>(() => template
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

  function issues() {
    if (choicesLoading && entries.some(({ entry }) => entry.kind !== 'freeText')) {
      return 'Wait for food choices to finish loading.';
    }
    for (const item of entries) {
      const sourceMissing = item.entry.kind === 'ingredient'
        ? !ingredients.some((source) => source.id === item.entry.ingredientId)
        : item.entry.kind === 'recipe' && !recipes.some((source) => source.id === item.entry.recipeId);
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
    const issue = issues();
    if (issue || foodChoicesError) { setError(issue || foodChoicesError); return; }
    setError(''); setIsSaving(true);
    try {
      const items = entries.map(({ entry }) => entry);
      if (asTemplate) {
        const title = toTitleCase(name.trim());
        if (template) await updateSavedMeal(template.id, title, items, template.version);
        else await createSavedMeal(title, items);
        setName(title);
        onTemplateSaved?.();
        if (templateMode) onClose(); else setNaming(false);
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

  const heading = templateMode ? template ? 'Edit Meal' : 'Create Meal' : 'Add Meal';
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
          issue: item.issue || (!choicesLoading && !foodChoicesError && (
            item.entry.kind === 'ingredient' ? !ingredients.some((source) => source.id === item.entry.ingredientId)
              : item.entry.kind === 'recipe' && !recipes.some((source) => source.id === item.entry.recipeId)
          ) ? 'Source is unavailable or archived; edit or remove this item, or cancel.' : ''),
        }))} disabled={isSaving} ingredients={ingredients} recipes={recipes} onEditingChange={setEditingEntry}
          onRemove={(id) => setEntries((current) => current.filter((item) => item.id !== id))}
          onUpdate={(id, entry, amountLabel) => setEntries((current) =>
            current.map((item) => item.id === id ? { ...item, entry, amountLabel, issue: '' } : item))} />}
      </fieldset>
      <div className="food-diary-meal-actions">
        {!templateMode && <button className="btn btn-primary" type="button" onClick={() => void save(false)}
          disabled={isSaving || entries.length === 0}>{isSaving ? 'Saving…' : 'Add to diary'}</button>}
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
