export interface RecipeIngredientReturnTarget {
  returnTo: string;
  stepPosition: number;
  itemPosition: number;
  itemId: string | null;
}

export interface RecipeIngredientReturnResult {
  status: 'created' | 'cancelled' | 'failure';
  target: RecipeIngredientReturnTarget;
  ingredientId?: string;
  ingredientName?: string;
  message?: string;
}

export function getRecipeIngredientReturnTarget(state: unknown): RecipeIngredientReturnTarget | null {
  if (typeof state !== 'object' || state === null || !('recipeIngredientReturn' in state)) {
    return null;
  }
  const value = (state as { recipeIngredientReturn?: unknown }).recipeIngredientReturn;
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const target = value as Partial<RecipeIngredientReturnTarget>;
  if (
    typeof target.returnTo !== 'string'
    || !target.returnTo.startsWith('/recipes/')
    || !Number.isInteger(target.stepPosition)
    || !Number.isInteger(target.itemPosition)
  ) {
    return null;
  }
  return {
    returnTo: target.returnTo,
    stepPosition: target.stepPosition!,
    itemPosition: target.itemPosition!,
    itemId: typeof target.itemId === 'string' ? target.itemId : null,
  };
}

export function getRecipeIngredientReturnResult(state: unknown): RecipeIngredientReturnResult | null {
  if (typeof state !== 'object' || state === null || !('recipeIngredientReturnResult' in state)) {
    return null;
  }
  const value = (state as { recipeIngredientReturnResult?: unknown }).recipeIngredientReturnResult;
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const result = value as Partial<RecipeIngredientReturnResult>;
  if (
    (result.status !== 'created' && result.status !== 'cancelled' && result.status !== 'failure')
    || !result.target
  ) {
    return null;
  }
  const target = getRecipeIngredientReturnTarget({
    recipeIngredientReturn: result.target,
  });
  if (!target) {
    return null;
  }
  return {
    status: result.status,
    target,
    ingredientId: typeof result.ingredientId === 'string' ? result.ingredientId : undefined,
    ingredientName: typeof result.ingredientName === 'string' ? result.ingredientName : undefined,
    message: typeof result.message === 'string' ? result.message : undefined,
  };
}
