import { useEffect, useState } from 'react';
import type { RecipeWriteStep } from '../services/recipesApi';

export type RecipeDrag =
  | { kind: 'step'; stepPosition: number }
  | { kind: 'item'; stepPosition: number; itemPosition: number };

export type RecipeDropTarget =
  | { kind: 'step'; stepPosition: number }
  | { kind: 'item'; stepPosition: number; itemPosition: number; edge: 'before' | 'after' }
  | { kind: 'append'; stepPosition: number };

export type RecipeDropComplete =
  | { kind: 'step'; stepPosition: number }
  | { kind: 'item'; stepPosition: number; itemPosition: number };

export function getRecipeDropTarget(
  element: Element | null,
  clientY: number,
  drag: RecipeDrag,
  steps: RecipeWriteStep[],
): RecipeDropTarget | null {
  const dropElement = element?.closest<HTMLElement>('[data-recipe-drop-step]');
  if (!dropElement) return null;

  const stepPosition = Number(dropElement.dataset.recipeDropStep);
  const step = steps.find((entry) => entry.position === stepPosition);
  if (!step) return null;

  if (drag.kind === 'step') {
    return drag.stepPosition === stepPosition ? null : { kind: 'step', stepPosition };
  }

  const itemPosition = dropElement.dataset.recipeDropItem;
  if (itemPosition === undefined) {
    return dropElement.dataset.recipeDropEmpty !== undefined && step.items.length === 0
      ? { kind: 'append', stepPosition }
      : null;
  }

  const position = Number(itemPosition);
  if (!step.items.some((item) => item.position === position)) return null;
  const bounds = dropElement.getBoundingClientRect();
  const edge = clientY < bounds.top + bounds.height / 2 ? 'before' : 'after';
  const insertionPosition = position + (edge === 'after' ? 1 : 0);
  if (drag.stepPosition === stepPosition
    && (insertionPosition === drag.itemPosition || insertionPosition === drag.itemPosition + 1)) return null;
  return { kind: 'item', stepPosition, itemPosition: position, edge };
}

export function useRecipeDropFeedback() {
  const [target, setTarget] = useState<RecipeDropTarget | null>(null);
  const [completed, setCompleted] = useState<RecipeDropComplete | null>(null);

  useEffect(() => {
    if (!completed) return;
    const timer = window.setTimeout(() => setCompleted(null), 1400);
    return () => window.clearTimeout(timer);
  }, [completed]);

  function updateTarget(next: RecipeDropTarget | null) {
    setTarget((current) => JSON.stringify(current) === JSON.stringify(next) ? current : next);
  }

  return { target, completed, updateTarget, setCompleted };
}
