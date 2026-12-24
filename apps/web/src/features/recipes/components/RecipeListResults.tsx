import { useEffect } from 'react';
import Pagination from '../../../shared/components/Pagination';
import { useRecipeList } from '../hooks/useRecipeData';
import RecipeListViews from './RecipeListViews';

interface Props {
  search: string;
  source: string | null;
  tags: string[];
  favouritesOnly: boolean;
  sort: 'name-asc' | 'name-desc' | 'date-added-asc' | 'date-added-desc';
  page: number;
  setPage: (page: number, options?: { replace?: boolean }) => void;
  listSearch: string;
}

const PAGE_SIZE = 25;

export default function RecipeListResults({
  search, source, tags, favouritesOnly, sort, page, setPage, listSearch,
}: Props) {
  const recipeList = useRecipeList({
    search, source: source ?? undefined, tags, favouritesOnly, sort, page, pageSize: PAGE_SIZE,
  });
  const recipes = recipeList.data?.items ?? [];
  const totalCount = recipeList.data?.totalCount ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const isPastLastPage = !recipeList.isLoading && recipeList.data !== null && page > pageCount;
  const canShowList = !recipeList.isLoading && recipeList.data !== null && !isPastLastPage;

  useEffect(() => {
    if (isPastLastPage) setPage(pageCount, { replace: true });
  }, [isPastLastPage, pageCount, setPage]);

  return (
    <>
      {recipeList.error && (
        <div className="recipe-list-error" role="alert">
          <p>{recipeList.error}</p>
          <button className="btn btn-secondary" type="button" onClick={recipeList.reload}>Retry recipes</button>
        </div>
      )}
      {recipeList.isLoading && (
        <p className="recipe-list-status recipe-initial-loading" role="status">
          {search.trim() ? 'Searching recipes…' : 'Loading recipes…'}
        </p>
      )}
      {canShowList && recipes.length === 0 && (
        <p className="recipe-list-status" role="status">
          {search.trim() ? `No recipes match '${search.trim()}'` : 'No recipes yet'}
        </p>
      )}
      {canShowList && recipes.length > 0 && (
        <>
          <p className="recipe-list-result-count" role="status">
            Showing {((page - 1) * PAGE_SIZE) + 1}–{Math.min(page * PAGE_SIZE, totalCount)} of {totalCount}
          </p>
          <RecipeListViews
            recipes={recipes}
            listSearch={listSearch}
            grid={false}
            favouritesOnly={favouritesOnly}
            onFavouriteChanged={() => {
              if (favouritesOnly) recipeList.reload();
            }}
            onArchiveChanged={() => recipeList.reload()}
            onRefreshRequested={recipeList.reload}
          />
          <Pagination label="Recipe pages" page={page} pageCount={pageCount} onPageChange={setPage} />
        </>
      )}
    </>
  );
}
