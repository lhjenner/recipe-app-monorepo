import type { Dispatch, SetStateAction } from 'react';
import {
  addMealPlanRecipe,
  getMealPlannerRange,
  MealPlannerApiError,
  removeMealPlanRecipe,
  updateMealPlanNote,
  type MealPlanDay,
  type MealPlannerRange,
} from '../services/mealPlannerApi';
import { getSevenDates } from '../models/mealPlannerDates';

export function useMealPlannerDayActions(
  selectedStart: string | null,
  setRange: Dispatch<SetStateAction<MealPlannerRange | null>>,
  setPageError: Dispatch<SetStateAction<string>>,
) {
  function replaceDay(updatedDay: MealPlanDay) {
    setRange((current) => current?.from === selectedStart
      ? { ...current, days: current.days.map((day) => day.date === updatedDay.date ? updatedDay : day) }
      : current);
  }

  async function refreshSelectedRange() {
    if (!selectedStart) return;
    const dates = getSevenDates(selectedStart);
    setRange(await getMealPlannerRange(dates[0], dates[6]));
  }

  async function saveDayMutation(request: Promise<MealPlanDay>) {
    try {
      replaceDay(await request);
    } catch (requestError: unknown) {
      if (requestError instanceof MealPlannerApiError && requestError.status === 409) {
        try {
          await refreshSelectedRange();
        } catch (refreshError: unknown) {
          setPageError(refreshError instanceof Error
            ? refreshError.message
            : 'Could not refresh the changed planner week.');
        }
      }
      throw requestError;
    }
  }

  return {
    addRecipe: (date: string, recipeId: string, version: number | null) =>
      saveDayMutation(addMealPlanRecipe(date, recipeId, version)),
    removeRecipe: (date: string, occurrenceId: string, version: number | null) =>
      saveDayMutation(removeMealPlanRecipe(date, occurrenceId, version)),
    saveNote: (date: string, note: string | null, version: number | null) =>
      saveDayMutation(updateMealPlanNote(date, note, version)),
  };
}
