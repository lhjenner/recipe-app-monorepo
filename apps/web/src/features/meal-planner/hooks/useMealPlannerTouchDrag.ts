import { useEffect, useRef, type PointerEvent } from 'react';
import { useDragContainerPreview } from '../../../shared/hooks/useDragContainerPreview';
import type { MealPlanDay } from '../services/mealPlannerApi';
import type { useMealPlannerDayActions } from './useMealPlannerDayActions';
import type { useMealPlannerDropFeedback } from './useMealPlannerDropFeedback';

type Gesture = {
  pointerId: number;
  date: string;
  version: number | null;
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
  container: HTMLElement;
  previewSource: HTMLElement | null;
} & ({ kind: 'recipe'; occurrenceId: string } | { kind: 'note' });

export function useMealPlannerTouchDrag(
  days: readonly MealPlanDay[],
  actions: ReturnType<typeof useMealPlannerDayActions>,
  feedback: ReturnType<typeof useMealPlannerDropFeedback>,
  setError: (message: string) => void,
) {
  const gesture = useRef<Gesture | null>(null);
  const frame = useRef<number | null>(null);
  const preview = useDragContainerPreview();

  function finish() {
    gesture.current = null;
    preview.finish();
    if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    frame.current = null;
    feedback.finish();
  }

  useEffect(() => () => {
    if (frame.current !== null) window.cancelAnimationFrame(frame.current);
  }, []);

  function start(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'touch' || !event.isPrimary || event.button !== 0) return;
    const handle = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-planner-drag="recipe"], [data-planner-drag="note"]')
      : null;
    const recipe = handle?.closest<HTMLElement>('[data-meal-drop-recipe]') ?? null;
    const occurrenceId = recipe?.dataset.mealDropRecipe;
    const item = handle?.dataset.plannerDrag === 'recipe' && occurrenceId
      ? { kind: 'recipe' as const, occurrenceId }
      : handle?.dataset.plannerDrag === 'note' ? { kind: 'note' as const } : null;
    const date = handle?.closest<HTMLElement>('[data-meal-drop-day]')?.dataset.mealDropDay;
    const day = days.find((item) => item.date === date);
    if (!handle || !item || !date || !day) return;

    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    gesture.current = {
      pointerId: event.pointerId,
      ...item,
      date,
      version: day.version,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      container: event.currentTarget,
      previewSource: item.kind === 'recipe' ? recipe : null,
    };
    feedback.startPointer({ ...item, date });
    let previousTime: number | null = null;
    function scroll(time: number) {
      const active = gesture.current;
      if (!active) return;
      const elapsed = previousTime === null ? 0 : Math.min(time - previousTime, 32);
      previousTime = time;
      const speed = active.y < 80 ? -Math.min(1, (80 - active.y) / 65)
        : active.y > window.innerHeight - 80 ? Math.min(1, (active.y - window.innerHeight + 80) / 65) : 0;
      if (active.moved && speed) {
        window.scrollBy({ top: speed * elapsed * 0.6, behavior: 'instant' });
        feedback.updateTarget(document.elementFromPoint(active.x, active.y), active.container);
      }
      frame.current = window.requestAnimationFrame(scroll);
    }
    frame.current = window.requestAnimationFrame(scroll);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    active.x = event.clientX;
    active.y = event.clientY;
    const moved = Math.hypot(active.x - active.startX, active.y - active.startY) > 5;
    if (!active.moved && moved && active.previewSource) {
      preview.start(active.previewSource, active.startX, active.startY);
    }
    active.moved ||= moved;
    if (active.moved) {
      preview.move(active.x, active.y);
      feedback.updateTarget(document.elementFromPoint(active.x, active.y), active.container);
    }
  }

  function end(event: PointerEvent<HTMLElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    const target = active.moved
      ? feedback.updateTarget(document.elementFromPoint(event.clientX, event.clientY), active.container)
      : null;
    const targetDate = target?.closest<HTMLElement>('[data-meal-drop-day]')?.dataset.mealDropDay;
    const targetDay = days.find((item) => item.date === targetDate);
    const targetOccurrence = target?.dataset.mealDropRecipe;
    const targetMeal = target?.dataset.mealDropMeal;
    finish();
    if (!target) return;
    if (!targetDay) {
      setError('The selected planner week changed. Please try again.');
      return;
    }
    const request = active.kind === 'note'
      ? actions.swapNotes(active.date, targetDay.date, active.version, targetDay.version)
      : targetOccurrence
        ? actions.swapRecipes(active.occurrenceId, targetOccurrence, active.version, targetDay.version)
        : targetMeal === 'lunch' || targetMeal === 'dinner'
          ? actions.moveRecipe(active.occurrenceId, targetDay.date, targetMeal,
            active.version, targetDay.version)
          : null;
    if (request) {
      void request.catch((error: unknown) => setError(error instanceof Error
        ? error.message
        : `Could not move this ${active.kind}. Please try again.`));
    }
  }

  function cancel(event: PointerEvent<HTMLElement>) {
    if (gesture.current?.pointerId === event.pointerId) finish();
  }

  return { start, move, end, cancel };
}
