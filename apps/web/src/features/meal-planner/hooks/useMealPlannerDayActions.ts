import type { Dispatch, SetStateAction } from 'react';
import {
  addMealPlanRecipe,
  getMealPlannerRange,
  MealPlannerApiError,
  moveMealPlanRecipe,
  removeMealPlanRecipe,
  swapMealPlanDays,
  swapMealPlanNotes,
  swapMealPlanRecipes,
  updateMealPlanNote,
  type MealPlanDay,
  type MealPlanMealType,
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

  async function saveRangeMutation(request: Promise<MealPlannerRange>) {
    try {
      const updated = await request;
      setRange((current) => current && updated.from <= current.to && updated.to >= current.from
        ? {
            ...current,
            days: current.days.map((day) => updated.days.find((candidate) => candidate.date === day.date) ?? day),
          }
        : current);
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
    addRecipe: (date: string, recipeId: string, mealType: MealPlanMealType, version: number | null) =>
      saveDayMutation(addMealPlanRecipe(date, recipeId, mealType, version)),
    removeRecipe: (date: string, occurrenceId: string, version: number | null) =>
      saveDayMutation(removeMealPlanRecipe(date, occurrenceId, version)),
    saveNote: (date: string, note: string | null, version: number | null) =>
      saveDayMutation(updateMealPlanNote(date, note, version)),
    moveRecipe: (
      occurrenceId: string,
      targetDate: string,
      targetMealType: MealPlanMealType,
      sourceVersion: number | null,
      targetVersion: number | null,
    ) => saveRangeMutation(moveMealPlanRecipe(
      occurrenceId,
      targetDate,
      targetMealType,
      sourceVersion,
      targetVersion,
    )),
    swapRecipes: (
      sourceOccurrenceId: string,
      targetOccurrenceId: string,
      sourceVersion: number | null,
      targetVersion: number | null,
    ) => saveRangeMutation(swapMealPlanRecipes(
      sourceOccurrenceId,
      targetOccurrenceId,
      sourceVersion,
      targetVersion,
    )),
    swapDays: (
      sourceDate: string,
      targetDate: string,
      sourceVersion: number | null,
      targetVersion: number | null,
    ) => saveRangeMutation(swapMealPlanDays(
      sourceDate,
      targetDate,
      sourceVersion,
      targetVersion,
    )),
    swapNotes: (
      sourceDate: string,
      targetDate: string,
      sourceVersion: number | null,
      targetVersion: number | null,
    ) => saveRangeMutation(swapMealPlanNotes(
      sourceDate,
      targetDate,
      sourceVersion,
      targetVersion,
    )),
  };
}
