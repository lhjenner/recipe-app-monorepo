import IconButton from '../../../shared/components/IconButton';
import { Trash2 } from '../../../shared/components/icons';
import type { DiaryEntryWrite } from '../services/diaryApi';

export interface DraftMealEntry {
  id: string;
  entry: DiaryEntryWrite;
  amountLabel: string | null;
}

interface DiaryMealEntriesProps {
  entries: DraftMealEntry[];
  disabled: boolean;
  onRemove: (id: string) => void;
}

export default function DiaryMealEntries({ entries, disabled, onRemove }: DiaryMealEntriesProps) {
  return (
    <ul className="food-diary-entry-list food-diary-draft-entries" aria-label="Meal entries">
      {entries.map(({ id, entry, amountLabel }) => (
        <li key={id}>
          <div className="food-diary-entry-desktop">
            <span>{entry.displayDescription}</span>
            <span>{amountLabel}</span>
            <button className="btn btn-danger-secondary" type="button" disabled={disabled}
              onClick={() => onRemove(id)}>Remove</button>
          </div>
          <details className="food-diary-entry-mobile" open>
            <summary>{entry.displayDescription}</summary>
            <div className="food-diary-entry-details">
              <span>{amountLabel}</span>
              <IconButton label={`Remove ${entry.displayDescription}`} tooltip="Remove"
                icon={<Trash2 aria-hidden="true" />} variant="btn-danger-secondary btn-mobile-icon"
                disabled={disabled} onClick={() => onRemove(id)} />
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
