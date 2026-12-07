import { useState } from 'react';
import { Pencil, Trash2 } from '../../../shared/components/icons';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { deleteDiaryMeal, DiaryApiError, type DiaryMeal } from '../services/diaryApi';
import { summarizeEnergy } from '../models/energySummary';

export default function RecordedMeals({ meals, onChanged, onEdit }: {
  meals: DiaryMeal[];
  onChanged: () => void;
  onEdit: (meal: DiaryMeal) => void;
}) {
  const [error, setError] = useState('');
  const { confirm, confirmDialog } = useConfirmDialog();

  async function remove(id: string) {
    if (!await confirm({
      title: 'Delete this meal?', message: 'This removes the meal and all of its entries.',
      confirmLabel: 'Delete meal', tone: 'danger',
    })) return;
    setError('');
    try { await deleteDiaryMeal(id); onChanged(); }
    catch (caught) {
      setError(caught instanceof DiaryApiError ? caught.message : 'Could not delete the meal.');
    }
  }

  return <>
    {error && <p role="alert">{error}</p>}
    <section className="food-diary-section" aria-label="Recorded meals">
      {meals.map((meal) => {
        const { entries, total, incomplete } = summarizeEnergy(meal.entries);
        return <article className="food-diary-meal" key={meal.id}>
        <div className="food-diary-meal-heading">
          <h2>Meal {meal.mealNumber}{' '}
            <time className="food-diary-meal-time" dateTime={meal.localTime}>{meal.localTime.slice(0, 5)}</time>
          </h2>
          <div className="food-diary-meal-actions">
            <button className="btn btn-secondary btn-responsive-icon" type="button"
              aria-label="Edit meal" title="Edit meal" onClick={() => onEdit(meal)}>
              <Pencil aria-hidden="true" />
              <span className="icon-button-label">Edit meal</span>
            </button>
            <button className="btn btn-danger-secondary btn-responsive-icon" type="button"
              aria-label="Delete meal" title="Delete meal" onClick={() => void remove(meal.id)}>
              <Trash2 aria-hidden="true" />
              <span className="icon-button-label">Delete meal</span>
            </button>
          </div>
        </div>
        <ul className="food-diary-entry-list">
          {entries.map(({ entry, kcal }) => <li key={entry.id}>
              <span>{toTitleCase(entry.displayDescription)}</span>
              {(kcal !== null || entry.completeness !== 'Unknown') && <span>{kcal === null
                ? 'Known subtotal, incomplete' : `${kcal.toFixed(0)} calories`}</span>}
              {entry.completeness !== 'Complete' && <span>{entry.completeness}</span>}
            </li>)}
        </ul>
        <p className="food-diary-meal-total">{total === null
          ? 'Total: Energy unknown'
          : incomplete
            ? `Known subtotal: ${total.toFixed(0)} calories (incomplete)`
            : `Total: ${total.toFixed(0)} calories`}</p>
      </article>;
      })}
    </section>
    {confirmDialog}
  </>;
}
