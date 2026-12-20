import { useState } from 'react';
import { ChevronRight } from '../../../shared/components/icons';
import MealPlanNote from './MealPlanNote';
import MealPlanRecipeItem from './MealPlanRecipeItem';
import MealPlannerRecipePicker from './MealPlannerRecipePicker';
import type { MealPlanDay } from '../services/mealPlannerApi';

interface Props {
  day: MealPlanDay;
  weekdayLabel: string;
  isToday: boolean;
  expanded: boolean;
  onToggle: () => void;
  controlName: string;
  onAddRecipe: (date: string, recipeId: string, version: number | null) => Promise<void>;
  onRemoveRecipe: (date: string, occurrenceId: string, version: number | null) => Promise<void>;
  onSaveNote: (date: string, note: string | null, version: number | null) => Promise<void>;
}

export default function MealPlannerDayCard({
  day,
  weekdayLabel,
  isToday,
  expanded,
  onToggle,
  controlName,
  onAddRecipe,
  onRemoveRecipe,
  onSaveNote,
}: Props) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  return (
    <article
      className={`meal-planner-card${isToday ? ' is-today' : ''}`}
      aria-label={`${weekdayLabel}, ${day.date}${isToday ? ', today' : ''}`}>
      <button
        type="button"
        className="meal-planner-card-header"
        aria-label={`${expanded ? 'Collapse' : 'Expand'} ${controlName}`}
        aria-expanded={expanded}
        onClick={onToggle}>
        <span>
          <span className="meal-planner-weekday">{weekdayLabel}</span>
          <time dateTime={day.date}>{day.date.slice(8, 10)}/{day.date.slice(5, 7)}</time>
        </span>
        <ChevronRight aria-hidden="true" className={`meal-planner-chevron${expanded ? ' is-expanded' : ''}`} />
      </button>
      {day.note && !expanded && (
        <span className="meal-planner-note-indicator" aria-label="Has note">Note</span>
      )}
      {expanded && (
        <div className="meal-planner-card-content">
          <h3>Dinner</h3>
          {day.occurrences.length === 0 ? (
            <div className="meal-planner-empty-dinner">
              <p className="meal-planner-empty">No dinner planned</p>
              <button className="btn btn-secondary" type="button" onClick={() => setIsPickerOpen(true)}>
                Add dinner recipe
              </button>
            </div>
          ) : (
            <>
              <ul className="meal-planner-recipe-list">
                {day.occurrences.map((occurrence) => (
                  <MealPlanRecipeItem
                    key={occurrence.id}
                    occurrence={occurrence}
                    date={day.date}
                    version={day.version}
                    onRemove={onRemoveRecipe}
                  />
                ))}
              </ul>
              <button
                className="btn btn-secondary meal-planner-add-another-recipe"
                type="button"
                onClick={() => setIsPickerOpen(true)}
              >
                Add another recipe
              </button>
            </>
          )}
          <MealPlanNote date={day.date} note={day.note} version={day.version} onSave={onSaveNote} />
        </div>
      )}
      {isPickerOpen && (
        <MealPlannerRecipePicker
          onSelect={(recipeId) => onAddRecipe(day.date, recipeId, day.version)}
          onClose={() => setIsPickerOpen(false)}
        />
      )}
    </article>
  );
}
