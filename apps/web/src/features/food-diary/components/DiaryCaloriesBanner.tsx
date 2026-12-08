import { useId, useState } from 'react';
import { TriangleAlert } from '../../../shared/components/icons';
import { summarizeEnergy } from '../models/energySummary';
import type { DiaryMeal } from '../services/diaryApi';

export default function DiaryCaloriesBanner({ meals }: { meals: DiaryMeal[] }) {
  const messageId = useId();
  const [warningOpen, setWarningOpen] = useState(false);
  const { total: knownTotal, incomplete } = summarizeEnergy(meals.flatMap((meal) => meal.entries));
  const total = meals.length === 0 ? 0 : knownTotal;
  return (
    <div className="information-banner food-diary-calories" role="status" aria-label="Total calories consumed">
      <p>Total calories: <strong>{total === null ? 'Unknown' : total.toFixed(0)}</strong></p>
      {incomplete && <>
        <button
          className="btn food-diary-calories-warning"
          type="button"
          aria-label="Missing calorie information"
          aria-expanded={warningOpen}
          aria-controls={warningOpen ? messageId : undefined}
          title="Some calorie information is missing; this total may be incomplete."
          onClick={() => setWarningOpen((open) => !open)}
        ><TriangleAlert size={20} aria-hidden="true" /></button>
        {warningOpen && <p id={messageId} className="food-diary-calories-message">
          Some calorie information is missing; this total may be incomplete.
        </p>}
      </>}
    </div>
  );
}
