import { useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LayoutGrid, List } from 'lucide-react';
import PageTitle from '../../../shared/components/PageTitle';
import FloatingActionLink from '../../../shared/components/FloatingActionLink';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import { useRecipeFilterOptions } from '../hooks/useRecipeData';
import { useRecipeListParams } from '../hooks/useRecipeListParams';
import RecipeGridResults from '../components/RecipeGridResults';
import RecipeListResults from '../components/RecipeListResults';
import RecipeTagFilter from '../components/RecipeTagFilter';

const VIEW_STORAGE_KEY = 'recipe-list-view';
const SORT_STORAGE_KEY = 'recipe-list-sort';

type RecipeView = 'list' | 'grid';
type RecipeSort = 'name-asc' | 'name-desc' | 'date-added-asc' | 'date-added-desc';

function readStoredView(): RecipeView {
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'grid' ? 'grid' : 'list';
  } catch {
    return 'list';
  }
}

function readStoredSort(): RecipeSort {
  try {
    const sort = window.localStorage.getItem(SORT_STORAGE_KEY);
    return sort === 'name-desc'
      || sort === 'date-added-asc'
      || sort === 'date-added-desc'
      ? sort
      : 'name-asc';
  } catch {
    return 'name-asc';
  }
}

function RecipeListPage() {
  const {
    search,
    page,
    source,
    tags,
    favouritesOnly,
    setSearch,
    setPage,
    setSource,
    setTags,
    setFavouritesOnly,
    clearFilters,
  } = useRecipeListParams();
  const location = useLocation();
  const addRecipeRef = useRef<HTMLAnchorElement>(null);
  const isMobile = useIsMobile();
  const [desktopView, setDesktopView] = useState<RecipeView>(readStoredView);
  const [sort, setSort] = useState<RecipeSort>(readStoredSort);
  const grid = isMobile || desktopView === 'grid';
  const gridBatchSize = isMobile ? 25 : 50;
  const filterOptions = useRecipeFilterOptions();
  const resultQuery = { search, source, tags, favouritesOnly, sort, listSearch: location.search };
  const gridKey = JSON.stringify([search, source, tags, favouritesOnly, sort, gridBatchSize]);
  const favouritesToggle = (
    <label className="toggle recipe-favourites-toggle">
      <input
        type="checkbox"
        checked={favouritesOnly}
        onChange={(event) => setFavouritesOnly(event.currentTarget.checked)}
      />
      <span>Favourites only</span>
    </label>
  );

  function changeDesktopView(view: RecipeView) {
    setDesktopView(view);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch {
      // The in-memory view remains usable if browser storage is unavailable.
    }
  }

  function changeSort(nextSort: RecipeSort) {
    setSort(nextSort);
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, nextSort);
    } catch {
      // The in-memory sort remains usable if browser storage is unavailable.
    }
  }

  return (
    <>
      <PageTitle title="Recipe List" />
      <main className="app-main">
        <section className="app-page recipe-list-page has-floating-action" aria-labelledby="recipe-list-heading">
          <h1 id="recipe-list-heading">Recipe List</h1>
          <div className="recipe-list-search-row">
            <div className="recipe-list-primary-actions">
              <Link ref={addRecipeRef} className="btn btn-primary" to="/recipes/new" state={{ returnTo: `/recipes${location.search}` }}>
                Add Recipe
              </Link>
              {isMobile && favouritesToggle}
            </div>
            <label className="recipe-search">
              <span>Search recipes</span>
              <input
                type="search"
                aria-label="Search recipes"
                aria-describedby="recipe-search-help"
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
              />
              <span id="recipe-search-help" className="recipe-search-help">
                Search by recipe name or Ingredient name.
              </span>
            </label>
            {!isMobile && (
              <div className="recipe-view-toggle" role="group" aria-label="Recipe view">
                <button
                  type="button"
                  aria-pressed={desktopView === 'list'}
                  className={desktopView === 'list' ? 'is-active' : ''}
                  onClick={() => changeDesktopView('list')}
                >
                  <List aria-hidden="true" /> List
                </button>
                <button
                  type="button"
                  aria-pressed={desktopView === 'grid'}
                  className={desktopView === 'grid' ? 'is-active' : ''}
                  onClick={() => changeDesktopView('grid')}
                >
                  <LayoutGrid aria-hidden="true" /> Grid
                </button>
              </div>
            )}
          </div>
          <FloatingActionLink anchorRef={addRecipeRef} label="Quick add recipe"
            to="/recipes/new" state={{ returnTo: `/recipes${location.search}` }} />

          <div className="recipe-list-controls">
            <div className="recipe-filter-row">
              <label>
                <span>Source</span>
                <select
                  className="dropdown"
                  value={source ?? ''}
                  onChange={(event) => setSource(event.currentTarget.value || null)}
                >
                  <option value="">All sources</option>
                  {filterOptions.data?.hasNoSource && <option value="__none__">No source</option>}
                  {filterOptions.data?.sources.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              </label>

              <RecipeTagFilter options={filterOptions.data?.tags ?? []} selected={tags} onChange={setTags} />

              {!isMobile && favouritesToggle}

              <label>
                <span>Sort</span>
                <select className="dropdown" value={sort} onChange={(event) => changeSort(event.currentTarget.value as RecipeSort)}>
                  <option value="name-asc">Name A-Z</option>
                  <option value="name-desc">Name Z-A</option>
                  <option value="date-added-asc">Date added oldest first</option>
                  <option value="date-added-desc">Date added newest first</option>
                </select>
              </label>

              <div className="recipe-filter-actions">
                <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                  Clear Filters
                </button>
              </div>
            </div>
          </div>

          {grid
            ? <RecipeGridResults key={gridKey} {...resultQuery} batchSize={gridBatchSize} />
            : <RecipeListResults {...resultQuery} page={page} setPage={setPage} />}
        </section>
      </main>
    </>
  );
}

export default RecipeListPage;
