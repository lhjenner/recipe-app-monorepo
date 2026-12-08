import { useState } from 'react';
import IconButton from '../../../shared/components/IconButton';
import { Trash2 } from '../../../shared/components/icons';
import type { DiaryEntryWrite, DiaryMeal } from '../services/diaryApi';
import { hasSameRecordedSource, validateDraftEntry } from '../models/savedMealDraft';
import DraftEntryEditor from './DraftEntryEditor';
import type { LookupValue } from '../../ingredients/services/ingredientsApi';

export interface DraftMealEntry {
  id: string;
  entry: DiaryEntryWrite;
  amountLabel: string | null;
  issue?: string;
}

interface DiaryMealEntriesProps {
  entries: DraftMealEntry[];
  disabled: boolean;
  onRemove: (id: string) => void;
  onUpdate: (id: string, entry: DiaryEntryWrite, label: string | null) => void;
  ingredients: LookupValue[];
  recipes: LookupValue[];
  onEditingChange: (editing: boolean) => void;
  recordedMeal?: DiaryMeal;
}

export default function DiaryMealEntries({
  entries, disabled, onRemove, onUpdate, ingredients, recipes, onEditingChange, recordedMeal,
}: DiaryMealEntriesProps) {
  const [editing, setEditing] = useState<string | null>(null);
  function edit(id: string | null) {
    setEditing(id);
    onEditingChange(id !== null);
  }
  function remove(id: string) {
    if (editing === id) edit(null);
    onRemove(id);
  }
  return (
    <ul className="food-diary-entry-list food-diary-draft-entries" aria-label="Meal entries">
      {entries.map(({ id, entry, amountLabel, issue }) => (
        <li key={id}>
          <div className="food-diary-draft-entry">
          <div className="food-diary-entry-desktop">
            <span>{entry.displayDescription}</span>
            <span>{amountLabel}</span>
            <button className="btn btn-secondary" type="button" disabled={disabled || (editing !== null && editing !== id)}
              aria-label={`Edit ${entry.displayDescription}`} onClick={() => edit(id)}>Edit</button>
            <button className="btn btn-danger-secondary" type="button" disabled={disabled}
              onClick={() => remove(id)}>Remove</button>
          </div>
          <details className="food-diary-entry-mobile" open>
            <summary>{entry.displayDescription}</summary>
            <div className="food-diary-entry-details">
              <span>{amountLabel}</span>
              <button className="btn btn-secondary" type="button" disabled={disabled || (editing !== null && editing !== id)}
                aria-label={`Edit ${entry.displayDescription}`} onClick={() => edit(id)}>Edit</button>
              <IconButton label={`Remove ${entry.displayDescription}`} tooltip="Remove"
                icon={<Trash2 aria-hidden="true" />} variant="btn-danger-secondary btn-mobile-icon"
                disabled={disabled} onClick={() => remove(id)} />
            </div>
          </details>
          {issue && <p role="alert">{entry.displayDescription}: {issue}</p>}
          {validateDraftEntry(entry) && <p role="alert">{entry.displayDescription}: {validateDraftEntry(entry)}</p>}
          {editing === id && <DraftEntryEditor entry={entry} ingredients={ingredients} recipes={recipes}
            allowRecordedSource={hasSameRecordedSource(id, entry, recordedMeal)}
            onCancel={() => edit(null)}
            onSave={(updated, label) => { onUpdate(id, updated, label); edit(null); }} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
