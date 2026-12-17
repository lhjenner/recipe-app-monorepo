import { useState, type FormEvent, type SetStateAction } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  createIngredient,
  getIngredient,
  IngredientsApiError,
  restoreIngredient,
  updateIngredient,
  type IngredientDetail,
  type SupermarketChain,
  type SupermarketStore,
} from '../services/ingredientsApi';
import {
  createEmptyIngredient,
  ingredientToEditorState,
  ingredientWriteRequest,
  type IngredientEditorState,
} from '../models/ingredientFormModel';
import { INGREDIENT_LIST_PATH, readListSearch } from '../models/ingredientListLocation';
import { useUnsavedChangesGuard } from '../../../shared/hooks/useUnsavedChangesGuard';
import {
  getRecipeIngredientReturnTarget,
  type RecipeIngredientReturnResult,
} from '../../../shared/utils/recipeIngredientReturn';

interface IngredientEditorSessionOptions {
  id: string | null;
  ingredient: IngredientDetail | null;
  stores: SupermarketStore[];
  chains: SupermarketChain[];
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/** Owns the editor's form state and its save, reload-latest and restore-archived workflows. */
export function useIngredientEditorSession({
  id,
  ingredient,
  stores,
  chains,
}: IngredientEditorSessionOptions) {
  const navigate = useNavigate();
  const location = useLocation();
  const listPath = INGREDIENT_LIST_PATH + readListSearch(location.state);
  const recipeReturnTarget = getRecipeIngredientReturnTarget(location.state);
  const [form, setForm] = useState(() => ingredient
    ? ingredientToEditorState(ingredient, stores, chains)
    : createEmptyIngredient(stores));
  const [dirty, setDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [archivedIngredientId, setArchivedIngredientId] = useState<string | undefined>();
  const { blocker, allowNavigation } = useUnsavedChangesGuard(dirty);

  function updateForm(next: SetStateAction<IngredientEditorState>) {
    setForm(next);
    setDirty(true);
  }

  function leaveToList() {
    setDirty(false);
    allowNavigation();
    navigate(listPath);
  }

  function leaveToRecipe(result: RecipeIngredientReturnResult) {
    setDirty(false);
    allowNavigation();
    navigate(result.target.returnTo, {
      replace: true,
      state: { recipeIngredientReturnResult: result },
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prepared = ingredientWriteRequest(form, stores, chains);
    if (Object.keys(prepared.errors).length > 0) {
      setFieldErrors(prepared.errors);
      if (recipeReturnTarget) {
        leaveToRecipe({
          status: 'failure',
          target: recipeReturnTarget,
          message: 'Ingredient validation failed. The recipe draft was preserved.',
        });
      }
      return;
    }

    setIsSaving(true);
    setError(null);
    setFieldErrors({});
    setArchivedIngredientId(undefined);
    try {
      if (id) {
        await updateIngredient(id, prepared.request);
      } else {
        const created = await createIngredient(prepared.request);
        if (recipeReturnTarget) {
          leaveToRecipe({
            status: 'created',
            target: recipeReturnTarget,
            ingredientId: created.id,
            ingredientName: created.name,
          });
          return;
        }
      }
      leaveToList();
    } catch (requestError: unknown) {
      if (requestError instanceof IngredientsApiError) {
        setFieldErrors(requestError.fieldErrors);
        setArchivedIngredientId(requestError.archivedIngredientId);
      }
      const message = errorMessage(requestError, 'Unable to save this ingredient.');
      if (recipeReturnTarget) {
        leaveToRecipe({
          status: 'failure',
          target: recipeReturnTarget,
          message,
        });
        return;
      }
      setError(message);
    } finally {
      setIsSaving(false);
    }
  }

  async function reloadLatest() {
    if (!id) {
      return;
    }
    try {
      const latest = await getIngredient(id);
      setForm(ingredientToEditorState(latest, stores, chains));
      setFieldErrors({});
      setError(null);
      setDirty(false);
    } catch (requestError: unknown) {
      setError(errorMessage(requestError, 'Unable to reload ingredient.'));
    }
  }

  async function restoreArchivedIngredient() {
    if (!archivedIngredientId) {
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await restoreIngredient(archivedIngredientId);
      leaveToList();
    } catch (requestError: unknown) {
      setError(errorMessage(requestError, 'Unable to restore this ingredient.'));
    } finally {
      setIsSaving(false);
    }
  }

  return {
    form,
    updateForm,
    isSaving,
    error,
    fieldErrors,
    archivedIngredientId,
    blocker,
    submit,
    reloadLatest,
    restoreArchivedIngredient,
    cancel: () => {
      if (recipeReturnTarget) {
        if (dirty) {
          navigate(recipeReturnTarget.returnTo, {
            replace: true,
            state: {
              recipeIngredientReturnResult: {
                status: 'cancelled',
                target: recipeReturnTarget,
              } satisfies RecipeIngredientReturnResult,
            },
          });
          return;
        }
        leaveToRecipe({
          status: 'cancelled',
          target: recipeReturnTarget,
        });
      } else {
        navigate(listPath);
      }
    },
  };
}
