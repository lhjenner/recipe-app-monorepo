import { ChevronRight } from '../../../shared/components/icons';
import { toTitleCase } from '../../../shared/utils/titleCase';
import type { MealPlanDay } from '../services/mealPlannerApi';

interface Props {
  day: MealPlanDay;
  weekdayLabel: string;
  isToday: boolean;
  expanded: boolean;
  onToggle: () => void;
  controlName: string;
}

export default function MealPlannerDayCard({
  day, weekdayLabel, isToday, expanded, onToggle, controlName,
}: Props) {
  return (
    <article
      className={`meal-planner-card${isToday ? ' is-today' : ''}`}
      aria-label={`${weekdayLabel}, ${day.date}${isToday ? ', today' : ''}`}>
      <div className="meal-planner-card-header">
        <div>
          <span className="meal-planner-weekday">{weekdayLabel}</span>
          <time dateTime={day.date}>{day.date.slice(8, 10)}/{day.date.slice(5, 7)}</time>
        </div>
        <button
          type="button"
          className="meal-planner-chevron"
          aria-label={`${expanded ? 'Collapse' : 'Expand'} ${controlName}`}
          aria-expanded={expanded}
          onClick={onToggle}>
          <ChevronRight aria-hidden="true" className={expanded ? 'is-expanded' : ''} />
        </button>
      </div>
      {day.note && <span className="meal-planner-note-indicator" aria-label="Has note">Note</span>}
      {expanded && (
        <div className="meal-planner-card-content">
          <h3>Dinner</h3>
          {day.occurrences.length === 0
            ? <p className="meal-planner-empty">No dinner planned</p>
            : <ul>
                {day.occurrences.map((occurrence) => (
                  <li key={occurrence.id}>
                    {toTitleCase(occurrence.name)}
                    {occurrence.isArchived && <span className="meal-planner-archive">Archived</span>}
                    {!occurrence.isAvailable && <span className="meal-planner-unavailable">Unavailable</span>}
                  </li>
                ))}
              </ul>}
          {day.note && <section aria-label="Day note"><h3>Note</h3><p>{day.note}</p></section>}
        </div>
      )}
    </article>
  );
}
