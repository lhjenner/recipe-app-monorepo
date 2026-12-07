import { useState } from 'react';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { deleteDiaryMeal, DiaryApiError, type DiaryMeal } from '../services/diaryApi';

export default function RecordedMeals({ meals, onChanged }: { meals: DiaryMeal[]; onChanged: () => void }) {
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
      {meals.map((meal) => <article className="food-diary-meal" key={meal.id}>
        <div className="food-diary-meal-heading">
          <h2>{meal.mealNumber}. {meal.localTime}</h2>
          <button className="btn btn-danger-secondary" type="button" onClick={() => void remove(meal.id)}>
            Delete meal
          </button>
        </div>
        <ul className="food-diary-entry-list">
          {meal.entries.map((entry) => {
            let kcal: number | null = null;
            if (entry.energySnapshotJson) {
              try {
                const snapshot = JSON.parse(entry.energySnapshotJson) as { kcal?: number };
                kcal = typeof snapshot.kcal === 'number' ? snapshot.kcal : null;
              } catch { kcal = null; }
            }
            return <li key={entry.id}>
              <span>{toTitleCase(entry.displayDescription)}</span>
              <span>{kcal === null
                ? entry.completeness === 'Unknown' ? 'Energy unknown' : 'Known subtotal, incomplete'
                : `${kcal.toFixed(1)} calories`}</span>
              {entry.completeness !== 'Complete' && <span>{entry.completeness}</span>}
            </li>;
          })}
        </ul>
      </article>)}
    </section>
    {confirmDialog}
  </>;
}
