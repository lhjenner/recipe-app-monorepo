import { useEffect, useRef, type DragEvent } from 'react';

type DragSource = {
  kind: 'day' | 'note' | 'recipe';
  date: string;
  occurrenceId?: string;
};

export function useMealPlannerDropFeedback() {
  const source = useRef<DragSource | null>(null);
  const highlighted = useRef<HTMLElement | null>(null);

  function clearHighlight() {
    highlighted.current?.removeAttribute('data-drop-indicator');
    highlighted.current = null;
  }

  useEffect(() => clearHighlight, []);

  function start(event: DragEvent<HTMLElement>) {
    clearHighlight();
    const element = event.target instanceof Element
      ? event.target.closest<HTMLElement>('[data-planner-drag]')
      : null;
    const card = element?.closest<HTMLElement>('[data-meal-drop-day]');
    const kind = element?.dataset.plannerDrag;
    const date = card?.dataset.mealDropDay;
    source.current = date && (kind === 'day' || kind === 'note' || kind === 'recipe')
      ? { kind, date, occurrenceId: element?.dataset.mealDropRecipe }
      : null;
  }

  function over(event: DragEvent<HTMLElement>) {
    const active = source.current;
    const element = event.target instanceof Element ? event.target : null;
    const card = element?.closest<HTMLElement>('[data-meal-drop-day]');
    let target: HTMLElement | null = null;
    if (active && card && event.currentTarget.contains(card)) {
      if (active.kind === 'day' && card.dataset.mealDropDay !== active.date) {
        target = card;
      } else if (active.kind === 'note' && card.dataset.mealDropDay !== active.date) {
        target = element?.closest<HTMLElement>('[data-meal-drop-note]') ?? null;
      } else if (active.kind === 'recipe') {
        const recipe = element?.closest<HTMLElement>('[data-meal-drop-recipe]');
        if (recipe && recipe.dataset.mealDropRecipe !== active.occurrenceId) {
          target = recipe;
        } else if (!recipe) {
          target = element?.closest<HTMLElement>('[data-meal-drop-empty]') ?? null;
        }
      }
    }

    if (highlighted.current !== target) {
      clearHighlight();
      target?.setAttribute('data-drop-indicator', 'target');
      highlighted.current = target;
    }
    if (target) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    } else if (active) {
      event.stopPropagation();
    }
  }

  function leave(event: DragEvent<HTMLElement>) {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
      clearHighlight();
    }
  }

  function finish() {
    source.current = null;
    clearHighlight();
  }

  return { start, over, leave, finish, clearHighlight };
}
