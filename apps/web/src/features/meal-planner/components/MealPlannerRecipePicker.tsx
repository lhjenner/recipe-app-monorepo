import { useEffect, useRef, useState } from 'react';
import ModalContainer from '../../../shared/components/ModalContainer';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { getRecipeList, type RecipeSummary } from '../../recipes/services/recipesApi';

const PAGE_SIZE = 25;

interface Props {
  onSelect: (recipeId: string) => Promise<void>;
  onClose: () => void;
}

export default function MealPlannerRecipePicker({ onSelect, onClose }: Props) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addError, setAddError] = useState('');
  const loadSentinelRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setIsLoading(true);
      void getRecipeList({ search, page, pageSize: PAGE_SIZE }, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) {
            setRecipes((previous) => page === 1 ? result.items : [...previous, ...result.items]);
            setTotalCount(result.totalCount);
            setLoadError('');
          }
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setLoadError(error instanceof Error ? error.message : 'Unable to load active recipes.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            loadingRef.current = false;
            setIsLoading(false);
          }
        });
    }, search.trim() ? 300 : 0);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [page, reloadKey, search]);

  const hasMore = recipes.length < totalCount;

  useEffect(() => {
    const sentinel = loadSentinelRef.current;
    if (!sentinel || !hasMore || isLoading || loadError || addingId !== null) return;

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting) && !loadingRef.current) {
        loadingRef.current = true;
        setIsLoading(true);
        setPage((previous) => previous + 1);
      }
    }, {
      root: sentinel.closest('dialog'),
      rootMargin: '120px',
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [addingId, hasMore, isLoading, loadError]);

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

  function changeSearch(value: string) {
    loadingRef.current = true;
    setSearch(value);
    setPage(1);
    setRecipes([]);
    setTotalCount(0);
    setLoadError('');
    setIsLoading(true);
  }

  function retryLoading() {
    loadingRef.current = true;
    setLoadError('');
    setIsLoading(true);
    setReloadKey((previous) => previous + 1);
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
          onChange={(event) => changeSearch(event.currentTarget.value)}
          aria-label="Search active recipes"
        />
      </label>
      {loadError && (
        <div role="alert">
          <p>{loadError}</p>
          <button className="btn btn-secondary" type="button" onClick={retryLoading}>Retry recipes</button>
        </div>
      )}
      {addError && <p role="alert">{addError}</p>}
      {isLoading && (
        <p role="status">
          {page > 1 ? 'Loading more active recipes…' : search.trim() ? 'Searching active recipes…' : 'Loading active recipes…'}
        </p>
      )}
      {!isLoading && !loadError && recipes.length === 0 && (
        <p role="status">{search.trim() ? 'No active recipes match your search.' : 'No active recipes available.'}</p>
      )}
      {recipes.length > 0 && (
        <>
          <ul className="meal-planner-recipe-results">
            {recipes.map((recipe) => (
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
          {hasMore && !loadError && (
            <p role="status">Showing {recipes.length} of {totalCount} active recipes.</p>
          )}
          {hasMore && !loadError && (
            <div ref={loadSentinelRef} className="meal-planner-recipe-sentinel" aria-hidden="true" />
          )}
          {!hasMore && !isLoading && (
            <p role="status">Showing all {totalCount} active recipes.</p>
          )}
        </>
      )}
    </ModalContainer>
  );
}
