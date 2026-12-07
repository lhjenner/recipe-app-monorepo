import { useState } from 'react';
import { z } from 'zod';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { deleteDiaryMeal, DiaryApiError, type DiaryMeal } from '../services/diaryApi';

const energySchema = z.object({ kcal: z.number().nonnegative() });

function readCalories(energySnapshotJson: string | null): number | null {
  if (energySnapshotJson === null) return null;
  try {
    const snapshot = energySchema.safeParse(JSON.parse(energySnapshotJson));
    return snapshot.success ? snapshot.data.kcal : null;
  } catch (caught) {
    if (caught instanceof SyntaxError) return null;
    throw caught;
  }
}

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
      {meals.map((meal) => {
        const entries = meal.entries.map((entry) => ({ entry, kcal: readCalories(entry.energySnapshotJson) }));
        const hasKnownEnergy = entries.some(({ kcal }) => kcal !== null);
        const incomplete = entries.some(({ entry, kcal }) => kcal === null || entry.completeness !== 'Complete');
        const total = entries.reduce((sum, { kcal }) => sum + (kcal ?? 0), 0);
        return <article className="food-diary-meal" key={meal.id}>
        <div className="food-diary-meal-heading">
          <h2>Meal {meal.mealNumber}{' '}
            <time className="food-diary-meal-time" dateTime={meal.localTime}>{meal.localTime.slice(0, 5)}</time>
          </h2>
          <button className="btn btn-danger-secondary" type="button" onClick={() => void remove(meal.id)}>
            Delete meal
          </button>
        </div>
        <ul className="food-diary-entry-list">
          {entries.map(({ entry, kcal }) => <li key={entry.id}>
              <span>{toTitleCase(entry.displayDescription)}</span>
              <span>{kcal === null
                ? entry.completeness === 'Unknown' ? 'Energy unknown' : 'Known subtotal, incomplete'
                : `${kcal.toFixed(0)} calories`}</span>
              {entry.completeness !== 'Complete' && <span>{entry.completeness}</span>}
            </li>)}
        </ul>
        <p className="food-diary-meal-total">{!hasKnownEnergy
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
