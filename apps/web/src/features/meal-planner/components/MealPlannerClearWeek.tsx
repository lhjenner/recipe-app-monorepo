import { useState, type ReactNode } from 'react';
import ConfirmDialog from '../../../shared/components/ConfirmDialog';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { addCalendarDays, formatCalendarDate } from '../models/mealPlannerDates';
import {
  clearMealPlannerWeek,
  getMealPlannerClearPreview,
  MealPlannerApiError,
  type MealPlannerClearPreview,
  type MealPlannerRange,
} from '../services/mealPlannerApi';

interface Props {
  start: string;
  onRangeChanged: (range: MealPlannerRange) => void;
}

export default function MealPlannerClearWeek({ start, onRangeChanged }: Props) {
  const [preview, setPreview] = useState<MealPlannerClearPreview | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [error, setError] = useState('');
  const end = addCalendarDays(start, 6);

  async function requestClear() {
    if (isPreviewing || isClearing) return;
    setError('');
    setIsPreviewing(true);
    try {
      const current = await getMealPlannerClearPreview(start, end);
      onRangeChanged(current.plan);
      setPreview(current);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Could not prepare the selected-week clear.');
    } finally {
      setIsPreviewing(false);
    }
  }

  async function clear(removeGroceryContributions: boolean) {
    if (!preview || isClearing) return;
    setIsClearing(true);
    setError('');
    try {
      onRangeChanged(await clearMealPlannerWeek(preview, removeGroceryContributions));
      setPreview(null);
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'Could not clear the selected week.';
      setError(message);
      if (caught instanceof MealPlannerApiError && caught.status === 409) {
        try {
          const refreshed = await getMealPlannerClearPreview(preview.start, preview.end);
          onRangeChanged(refreshed.plan);
          setPreview(refreshed);
        } catch (refreshError: unknown) {
          setError(`${message} ${refreshError instanceof Error
            ? refreshError.message
            : 'Could not refresh the selected week.'}`);
        }
      }
    } finally {
      setIsClearing(false);
    }
  }

  let message: ReactNode = 'Clear all planned recipes and notes from the selected week?';
  if (preview) {
    message = (
      <>
        <span>
          Clear all planned recipes and notes from {formatCalendarDate(preview.start)} to
          {' '}{formatCalendarDate(preview.end)}?
        </span>
        {preview.groceryMatches.length > 0 && (
          <>
            <br />
            <span>Outstanding Grocery List contributions linked to this week:</span>
            <br />
            {preview.groceryMatches.map((match) => (
              <span className="meal-planner-clear-match" key={match.occurrenceId}>
                {toTitleCase(match.recipeName)} ({match.outstandingContributionCount} contributions)
                <br />
              </span>
            ))}
            <span>Choose whether to remove these contributions or leave the Grocery List unchanged.</span>
          </>
        )}
        {error && <><br /><span role="alert">{error}</span></>}
      </>
    );
  }

  return (
    <div className="meal-planner-clear-week-control">
      <button
        type="button"
        className="btn btn-danger-secondary meal-planner-clear-week"
        onClick={() => void requestClear()}
        disabled={isPreviewing || isClearing}
      >
        {isPreviewing ? 'Preparing…' : 'Clear week'}
      </button>
      {error && !preview && <p role="alert" className="meal-planner-error">{error}</p>}
      {isPreviewing && <p role="status">Checking the selected week and Grocery List…</p>}
      <ConfirmDialog
        open={preview !== null}
        title="Clear selected week?"
        message={message}
        confirmLabel={preview?.groceryMatches.length ? 'Clear week only' : 'Clear week'}
        tone="danger"
        disabled={isClearing}
        alternativeAction={preview?.groceryMatches.length
          ? {
            label: 'Clear week and remove contributions',
            onClick: () => void clear(true),
          }
          : undefined}
        onCancel={() => {
          if (!isClearing) {
            setPreview(null);
            setError('');
          }
        }}
        onConfirm={() => void clear(false)}
      />
    </div>
  );
}
