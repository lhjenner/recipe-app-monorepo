import type { RecipeWriteItem, RecipeWriteStep } from './services/recipesApi';

function normalizeSteps(steps: RecipeWriteStep[]): RecipeWriteStep[] {
  return steps.map((step, stepPosition) => ({
    ...step,
    position: stepPosition,
    items: step.items.map((item, itemPosition) => ({ ...item, position: itemPosition })),
  }));
}

export function reorderSteps(
  steps: RecipeWriteStep[],
  sourcePosition: number,
  destinationPosition: number,
): RecipeWriteStep[] {
  if (sourcePosition === destinationPosition
    || sourcePosition < 0
    || destinationPosition < 0
    || sourcePosition >= steps.length
    || destinationPosition >= steps.length) {
    return normalizeSteps(steps);
  }

  const reordered = [...steps];
  const [moved] = reordered.splice(sourcePosition, 1);
  reordered.splice(destinationPosition, 0, moved);
  return normalizeSteps(reordered);
}

export function moveItem(
  steps: RecipeWriteStep[],
  sourceStepPosition: number,
  sourceItemPosition: number,
  destinationStepPosition: number,
  destinationItemPosition: number,
): RecipeWriteStep[] {
  const sourceStep = steps.find((step) => step.position === sourceStepPosition);
  const destinationStep = steps.find((step) => step.position === destinationStepPosition);
  if (!sourceStep || !destinationStep) return normalizeSteps(steps);

  const sourceItems = sourceStep.items;
  const sourceIndex = sourceItems.findIndex((item) => item.position === sourceItemPosition);
  if (sourceIndex < 0) return normalizeSteps(steps);
  if (sourceStepPosition === destinationStepPosition
    && sourceItemPosition === destinationItemPosition) {
    return normalizeSteps(steps);
  }

  const movedItem = sourceItems[sourceIndex];
  const next = steps.map((step) => ({
    ...step,
    items: [...step.items],
  }));
  const mutableSource = next.find((step) => step.position === sourceStepPosition)!;
  mutableSource.items.splice(sourceIndex, 1);

  const mutableDestination = next.find((step) => step.position === destinationStepPosition)!;
  let insertIndex = destinationItemPosition;
  if (sourceStepPosition === destinationStepPosition
    && sourceItemPosition < destinationItemPosition) {
    insertIndex -= 1;
  }
  insertIndex = Math.max(0, Math.min(insertIndex, mutableDestination.items.length));
  mutableDestination.items.splice(insertIndex, 0, movedItem);
  return normalizeSteps(next);
}

export function moveItemToStep(
  steps: RecipeWriteStep[],
  sourceStepPosition: number,
  sourceItemPosition: number,
  destinationStepPosition: number,
): RecipeWriteStep[] {
  const destination = steps.find((step) => step.position === destinationStepPosition);
  return moveItem(
    steps,
    sourceStepPosition,
    sourceItemPosition,
    destinationStepPosition,
    destination?.items.length ?? 0,
  );
}

export function isBlankItem(item: RecipeWriteItem): boolean {
  return !(
    item.text.trim()
    || item.quantityText?.trim()
    || item.unitText?.trim()
    || item.notesText?.trim()
    || (item.kind === 'ingredient' && item.ingredientId)
  );
}
