import { useState } from 'react';
import ModalContainer from '../../../shared/components/ModalContainer';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { useRecipeList } from '../../recipes/hooks/useRecipeData';

interface Props {
  onSelect: (recipeId: string) => Promise<void>;
  onClose: () => void;
}

export default function MealPlannerRecipePicker({ onSelect, onClose }: Props) {
  const [search, setSearch] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addError, setAddError] = useState('');
  const recipes = useRecipeList({ search, page: 1, pageSize: 25 });

  async function selectRecipe(recipeId: string) {
    setAddingId(recipeId);
    setAddError('');
    try {
      await onSelect(recipeId);
      onClose();
    } catch (error: unknown) {
      setAddError(error instanceof Error ? error.message : 'Could not add this recipe to the day.');
    } finally {
      setAddingId(null);
    }
  }

  return (
    <ModalContainer
      labelledBy="meal-planner-recipe-picker-heading"
      className="meal-planner-picker-dialog"
      initialFocusSelector="input"
      locked={addingId !== null}
      onClose={onClose}
    >
      <header>
        <h2 id="meal-planner-recipe-picker-heading">Add a dinner recipe</h2>
        <button className="btn btn-secondary" type="button" onClick={onClose} disabled={addingId !== null}>
          Cancel
        </button>
      </header>
      <label className="meal-planner-recipe-search">
        <span>Search active recipes</span>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          aria-label="Search active recipes"
        />
      </label>
      {recipes.error && (
        <div role="alert">
          <p>{recipes.error}</p>
          <button className="btn btn-secondary" type="button" onClick={recipes.reload}>Retry recipes</button>
        </div>
      )}
      {addError && <p role="alert">{addError}</p>}
      {recipes.isLoading && <p role="status">Searching active recipes…</p>}
      {!recipes.isLoading && !recipes.error && recipes.data?.items.length === 0 && (
        <p role="status">{search.trim() ? 'No active recipes match your search.' : 'No active recipes available.'}</p>
      )}
      {recipes.data && recipes.data.items.length > 0 && (
        <>
          <ul className="meal-planner-recipe-results">
            {recipes.data.items.map((recipe) => (
              <li key={recipe.id}>
                <button
                  type="button"
                  className="meal-planner-recipe-result"
                  onClick={() => void selectRecipe(recipe.id)}
                  disabled={addingId !== null}
                >
                  {addingId === recipe.id ? 'Adding…' : toTitleCase(recipe.name)}
                </button>
              </li>
            ))}
          </ul>
          {recipes.data.totalCount > recipes.data.items.length && (
            <p role="status">Showing the first {recipes.data.items.length} recipes. Search to narrow the results.</p>
          )}
        </>
      )}
    </ModalContainer>
  );
}
