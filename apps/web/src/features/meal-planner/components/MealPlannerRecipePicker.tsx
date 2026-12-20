import { useEffect, useRef, useState } from 'react';
import ModalContainer from '../../../shared/components/ModalContainer';
import MealPlannerRecipeOption from './MealPlannerRecipeOption';
import {
  getRecipeAuthoringOptions,
  getRecipeList,
  type RecipeSummary,
} from '../../recipes/services/recipesApi';

const PAGE_SIZE = 25;

interface Props {
  onSelect: (recipeId: string) => Promise<void>;
  onClose: () => void;
}

export default function MealPlannerRecipePicker({ onSelect, onClose }: Props) {
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState('');
  const [page, setPage] = useState(1);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [tagsLoading, setTagsLoading] = useState(true);
  const [tagsError, setTagsError] = useState('');
  const [tagsReloadKey, setTagsReloadKey] = useState(0);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addError, setAddError] = useState('');
  const loadSentinelRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    void getRecipeAuthoringOptions(controller.signal)
      .then((options) => {
        if (!controller.signal.aborted) {
          setTags(options.tags);
          setTagsError('');
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setTagsError(error instanceof Error ? error.message : 'Unable to load recipe tags.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTagsLoading(false);
      });

    return () => controller.abort();
  }, [tagsReloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      setIsLoading(true);
      void getRecipeList({ search, tag, page, pageSize: PAGE_SIZE }, controller.signal)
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
  }, [page, reloadKey, search, tag]);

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

  function changeFilters(nextSearch: string, nextTag: string) {
    loadingRef.current = true;
    setSearch(nextSearch);
    setTag(nextTag);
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
      <div className="meal-planner-picker-sticky-header">
        <header>
          <h2 id="meal-planner-recipe-picker-heading">Add a recipe</h2>
          <button className="btn btn-danger-secondary" type="button" onClick={onClose} disabled={addingId !== null}>
            Cancel
          </button>
        </header>
        <div className="meal-planner-recipe-filters">
          <label className="meal-planner-recipe-search">
            <span>Search active recipes</span>
            <input
              type="search"
              value={search}
              onChange={(event) => changeFilters(event.currentTarget.value, tag)}
              aria-label="Search active recipes"
            />
          </label>
          <label className="meal-planner-recipe-tag-filter">
            <span>Tags</span>
            <select
              value={tag}
              onChange={(event) => changeFilters(search, event.currentTarget.value)}
              disabled={tagsLoading || tagsError !== '' || addingId !== null}
              aria-label="Tags"
            >
              <option value="">All tags</option>
              {tags.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
        </div>
      </div>
      {loadError && (
        <div role="alert">
          <p>{loadError}</p>
          <button className="btn btn-secondary" type="button" onClick={retryLoading}>Retry recipes</button>
        </div>
      )}
      {tagsError && (
        <div role="alert">
          <p>{tagsError}</p>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => {
              setTagsError('');
              setTagsLoading(true);
              setTagsReloadKey((previous) => previous + 1);
            }}
          >
            Retry tags
          </button>
        </div>
      )}
      {addError && <p role="alert">{addError}</p>}
      {isLoading && (
        <p role="status">
          {page > 1
            ? 'Loading more active recipes…'
            : search.trim() || tag
              ? 'Filtering active recipes…'
              : 'Loading active recipes…'}
        </p>
      )}
      {!isLoading && !loadError && recipes.length === 0 && (
        <p role="status">
          {search.trim() || tag
            ? 'No active recipes match the selected filters.'
            : 'No active recipes available.'}
        </p>
      )}
      {recipes.length > 0 && (
        <>
          <ul className="meal-planner-recipe-results">
            {recipes.map((recipe) => (
              <li key={recipe.id}>
                <MealPlannerRecipeOption
                  recipe={recipe}
                  isAdding={addingId === recipe.id}
                  disabled={addingId !== null}
                  onSelect={(recipeId) => void selectRecipe(recipeId)}
                />
              </li>
            ))}
          </ul>
          {hasMore && !loadError && (
            <p role="status">
              Showing {recipes.length} of {totalCount}
              {search.trim() || tag ? ' matching' : ''} active recipes.
            </p>
          )}
          {hasMore && !loadError && (
            <div ref={loadSentinelRef} className="meal-planner-recipe-sentinel" aria-hidden="true" />
          )}
          {!hasMore && !isLoading && (
            <p role="status">
              Showing all {totalCount}{search.trim() || tag ? ' matching' : ''} active recipes.
            </p>
          )}
        </>
      )}
    </ModalContainer>
  );
}
