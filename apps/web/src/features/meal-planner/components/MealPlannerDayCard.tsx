import { useState } from 'react';
import type { DragEvent } from 'react';
import { ChevronRight } from '../../../shared/components/icons';
import MealPlanNote from './MealPlanNote';
import MealPlanRecipeItem from './MealPlanRecipeItem';
import MealPlannerRecipePicker from './MealPlannerRecipePicker';
import type { MealPlanDay, MealPlanMealType } from '../services/mealPlannerApi';

interface Props {
  day: MealPlanDay;
  weekdayLabel: string;
  isToday: boolean;
  expanded: boolean;
  onToggle: () => void;
  controlName: string;
  onAddRecipe: (
    date: string,
    recipeId: string,
    mealType: MealPlanMealType,
    version: number | null,
  ) => Promise<void>;
  onRemoveRecipe: (date: string, occurrenceId: string, version: number | null) => Promise<void>;
  onSaveNote: (date: string, note: string | null, version: number | null) => Promise<void>;
  onMoveRecipe: (
    occurrenceId: string,
    targetDate: string,
    targetMealType: MealPlanMealType,
    sourceVersion: number | null,
    targetVersion: number | null,
  ) => Promise<void>;
  onSwapRecipes: (
    sourceOccurrenceId: string,
    targetOccurrenceId: string,
    sourceVersion: number | null,
    targetVersion: number | null,
  ) => Promise<void>;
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
  onMoveRecipe,
  onSwapRecipes,
}: Props) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [pickerMealType, setPickerMealType] = useState<MealPlanMealType>('dinner');

  function openPicker(mealType: MealPlanMealType) {
    setPickerMealType(mealType);
    setIsPickerOpen(true);
  }

  function readDragPayload(event: DragEvent) {
    try {
      return JSON.parse(event.dataTransfer.getData('application/x-meal-planner-occurrence')) as {
        occurrenceId: string;
        sourceDate: string;
        sourceVersion: number | null;
      };
    } catch {
      return null;
    }
  }

  function startRecipeDrag(
    event: DragEvent<HTMLLIElement>,
    occurrenceId: string,
  ) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-meal-planner-occurrence', JSON.stringify({
      occurrenceId,
      sourceDate: day.date,
      sourceVersion: day.version,
    }));
  }

  function dropOnRecipe(
    event: DragEvent<HTMLLIElement>,
    targetOccurrenceId: string,
  ) {
    event.preventDefault();
    event.stopPropagation();
    const payload = readDragPayload(event);
    if (!payload || payload.occurrenceId === targetOccurrenceId) return;
    void onSwapRecipes(
      payload.occurrenceId,
      targetOccurrenceId,
      payload.sourceVersion,
      day.version,
    ).catch(() => undefined);
  }

  function dropOnMeal(
    event: DragEvent,
    targetMealType: MealPlanMealType,
  ) {
    event.preventDefault();
    const payload = readDragPayload(event);
    if (!payload) return;
    void onMoveRecipe(
      payload.occurrenceId,
      day.date,
      targetMealType,
      payload.sourceVersion,
      day.version,
    ).catch(() => undefined);
  }

  function renderMealSection(mealType: MealPlanMealType) {
    const label = mealType === 'lunch' ? 'Lunch' : 'Dinner';
    const occurrences = day.occurrences.filter((occurrence) => occurrence.mealType === mealType);

    return (
      <section
        className="meal-planner-meal-section"
        aria-label={label}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => dropOnMeal(event, mealType)}
      >
        <h3>{label}</h3>
        {occurrences.length === 0 ? (
          <div className="meal-planner-empty-dinner">
            <p className="meal-planner-empty">No {mealType} planned</p>
            <button className="btn btn-secondary" type="button" onClick={() => openPicker(mealType)}>
              Add {mealType} recipe
            </button>
          </div>
        ) : (
          <>
            <ul className="meal-planner-recipe-list">
              {occurrences.map((occurrence) => (
                <MealPlanRecipeItem
                  key={occurrence.id}
                  occurrence={occurrence}
                  date={day.date}
                  version={day.version}
                  onRemove={onRemoveRecipe}
                  onDragStart={(event) => startRecipeDrag(event, occurrence.id)}
                  onDropOnRecipe={(event) => dropOnRecipe(event, occurrence.id)}
                />
              ))}
            </ul>
            <button
              className="btn btn-secondary meal-planner-add-another-recipe"
              type="button"
              onClick={() => openPicker(mealType)}
            >
              Add another recipe
            </button>
          </>
        )}
      </section>
    );
  }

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
          {renderMealSection('lunch')}
          {renderMealSection('dinner')}
          <MealPlanNote date={day.date} note={day.note} version={day.version} onSave={onSaveNote} />
        </div>
      )}
      {isPickerOpen && (
        <MealPlannerRecipePicker
          onSelect={(recipeId) => onAddRecipe(day.date, recipeId, pickerMealType, day.version)}
          onClose={() => setIsPickerOpen(false)}
        />
      )}
    </article>
  );
}
