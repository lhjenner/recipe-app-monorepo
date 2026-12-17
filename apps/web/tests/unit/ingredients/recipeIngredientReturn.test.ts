import { describe, expect, it } from 'vitest';
import {
  getRecipeIngredientReturnResult,
  getRecipeIngredientReturnTarget,
} from '../../../src/shared/utils/recipeIngredientReturn';

describe('recipe ingredient return state', () => {
  it('reads a valid Recipe return target', () => {
    expect(getRecipeIngredientReturnTarget({
      recipeIngredientReturn: {
        returnTo: '/recipes/new',
        stepPosition: 2,
        itemPosition: 3,
        itemId: 'item-1',
      },
    })).toEqual({
      returnTo: '/recipes/new',
      stepPosition: 2,
      itemPosition: 3,
      itemId: 'item-1',
    });
  });

  it('rejects external Recipe return destinations', () => {
    expect(getRecipeIngredientReturnTarget({
      recipeIngredientReturn: {
        returnTo: 'https://example.com/recipes/new',
        stepPosition: 0,
        itemPosition: 0,
        itemId: null,
      },
    })).toBeNull();
  });

  it('reads a successful creation result', () => {
    expect(getRecipeIngredientReturnResult({
      recipeIngredientReturnResult: {
        status: 'created',
        target: {
          returnTo: '/recipes/123/edit',
          stepPosition: 1,
          itemPosition: 0,
          itemId: null,
        },
        ingredientId: 'ingredient-1',
        ingredientName: 'Red Onion',
      },
    })).toMatchObject({
      status: 'created',
      ingredientId: 'ingredient-1',
      ingredientName: 'Red Onion',
    });
  });
});
