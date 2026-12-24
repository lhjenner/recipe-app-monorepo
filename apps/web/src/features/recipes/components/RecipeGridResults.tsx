import { useCallback, useEffect, useRef, useState } from 'react';
import { getRecipeList, type RecipeSummary } from '../services/recipesApi';
import RecipeListViews from './RecipeListViews';

interface Props {
  search: string;
  source: string | null;
  tags: string[];
  favouritesOnly: boolean;
  sort: 'name-asc' | 'name-desc' | 'date-added-asc' | 'date-added-desc';
  batchSize: number;
  listSearch: string;
}

interface GridState {
  items: RecipeSummary[];
  page: number;
  totalCount: number;
  loading: boolean;
  error: string | null;
}

export default function RecipeGridResults({
  search, source, tags, favouritesOnly, sort, batchSize, listSearch,
}: Props) {
  const [state, setState] = useState<GridState>({
    items: [], page: 0, totalCount: 0, loading: true, error: null,
  });
  const sentinel = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const pending = useRef(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  const loadPage = useCallback((page: number) => {
    if (pending.current) return;
    pending.current = true;
    const request = new AbortController();
    controller.current = request;
    setState((current) => ({ ...current, loading: true, error: null }));
    void getRecipeList({
      search, source: source ?? undefined, tags, favouritesOnly, sort, page, pageSize: batchSize,
    }, request.signal).then((result) => {
      if (request.signal.aborted) return;
      pending.current = false;
      controller.current = null;
      setState((current) => {
        const seen = new Set(current.items.map((item) => item.id));
        const items = result.items.filter((item) => {
          if (seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        });
        return {
          items: page === 1 ? result.items : [...current.items, ...items],
          page,
          totalCount: result.totalCount,
          loading: false,
          error: null,
        };
      });
    }).catch((error: unknown) => {
      if (!request.signal.aborted) {
        pending.current = false;
        controller.current = null;
        setState((current) => ({
          ...current,
          loading: false,
          error: error instanceof Error ? error.message : 'Unable to load recipes. Please try again.',
        }));
      }
    });
  }, [batchSize, favouritesOnly, search, sort, source, tags]);

  function refreshLoadedPages() {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    pending.current = true;
    setRefreshError(null);
    void (async () => {
      try {
        const items: RecipeSummary[] = [];
        let totalCount = 0;
        let page = 1;
        let lastPage = 1;
        do {
          const result = await getRecipeList({
            search, source: source ?? undefined, tags, favouritesOnly, sort,
            page, pageSize: batchSize,
          }, request.signal);
          if (request.signal.aborted) return;
          items.push(...result.items);
          totalCount = result.totalCount;
          lastPage = page;
          page += 1;
        } while (page <= state.page && (page - 1) * batchSize < totalCount);
        setState({ items, page: lastPage, totalCount, loading: false, error: null });
      } catch (error) {
        if (!request.signal.aborted) {
          setState((current) => ({ ...current, loading: false }));
          setRefreshError(error instanceof Error ? error.message : 'Unable to refresh recipes. Please try again.');
        }
      } finally {
        if (controller.current === request) {
          controller.current = null;
          pending.current = false;
        }
      }
    })();
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => loadPage(1), search.trim() ? 300 : 0);
    return () => {
      window.clearTimeout(timeout);
      controller.current?.abort();
      controller.current = null;
      pending.current = false;
    };
  }, [loadPage, search]);

  const hasMore = state.page * batchSize < state.totalCount;
  useEffect(() => {
    if (!sentinel.current || state.loading || state.error || refreshError || !hasMore) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) loadPage(state.page + 1);
    });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, loadPage, refreshError, state.error, state.loading, state.page]);

  return (
    <>
      {state.page > 0 && state.items.length > 0 && (
        <>
          <p className="recipe-list-result-count" role="status">
            Showing {state.items.length} of {state.totalCount}
          </p>
          <RecipeListViews
            recipes={state.items}
            listSearch={listSearch}
            grid
            favouritesOnly={favouritesOnly}
            onFavouriteChanged={() => {
              if (favouritesOnly) refreshLoadedPages();
            }}
            onArchiveChanged={refreshLoadedPages}
            onRefreshRequested={refreshLoadedPages}
          />
        </>
      )}
      {!state.loading && !state.error && state.items.length === 0 && (
        <p className="recipe-list-status" role="status">
          {search.trim() ? `No recipes match '${search.trim()}'` : 'No recipes yet'}
        </p>
      )}
      <div ref={sentinel} className="recipe-grid-load-more" aria-label="Load more recipes">
        {refreshError && (
          <div className="recipe-list-error" role="alert">
            <p>{refreshError}</p>
            <button type="button" className="btn btn-secondary" onClick={refreshLoadedPages}>
              Retry recipes
            </button>
          </div>
        )}
        {state.loading && (
          <p className={state.page === 0 ? 'recipe-initial-loading' : undefined} role="status">
            {state.page ? 'Loading more recipes…' : search.trim() ? 'Searching recipes…' : 'Loading recipes…'}
          </p>
        )}
        {state.error && (
          <div className="recipe-list-error" role="alert">
            <p>{state.error}</p>
            <button type="button" className="btn btn-secondary" onClick={() => loadPage(state.page + 1)}>
              {state.page ? 'Retry more recipes' : 'Retry recipes'}
            </button>
          </div>
        )}
        {!state.loading && !state.error && hasMore && <p role="status">Scroll for more recipes</p>}
      </div>
    </>
  );
}
