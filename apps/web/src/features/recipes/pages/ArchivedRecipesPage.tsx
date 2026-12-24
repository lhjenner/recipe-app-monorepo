import { useEffect, useState } from 'react';
import PageTitle from '../../../shared/components/PageTitle';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import { toTitleCase } from '../../../shared/utils/titleCase';
import {
  getArchivedRecipeList,
  restoreRecipe,
  type RecipeList,
  type RecipeSummary,
} from '../services/recipesApi';
import RecipeListViews from '../components/RecipeListViews';

function ArchivedRecipesPage() {
  const [result, setResult] = useState<RecipeList | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [savingId, setSavingId] = useState<string | null>(null);
  const { confirm, confirmDialog } = useConfirmDialog();
  const isMobile = useIsMobile();

  useEffect(() => {
    const controller = new AbortController();
    void getArchivedRecipeList(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult(data);
          setIsLoading(false);
        }
      })
      .catch((caught) => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught.message : 'Unable to load archived recipes.');
          setIsLoading(false);
        }
      });
    return () => controller.abort();
  }, [reloadToken]);

  async function restore(recipe: RecipeSummary) {
    if (savingId) return;
    const name = toTitleCase(recipe.name);
    if (!await confirm({
      title: `Restore ${name}?`,
      message: 'The recipe will return to the active list and remain unfavourited.',
      confirmLabel: 'Restore',
    })) return;
    setSavingId(recipe.id);
    setError(null);
    try {
      await restoreRecipe(recipe.id, recipe.version);
      setIsLoading(true);
      setReloadToken((token) => token + 1);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to restore recipe.');
    } finally {
      setSavingId(null);
    }
  }

  const recipes = result?.items ?? [];

  return (
    <>
      <PageTitle title="Archived Recipes" />
      <main className="app-main">
        <section className="app-page recipe-list-page" aria-labelledby="archived-recipes-heading">
          <h1 id="archived-recipes-heading">Archived Recipes</h1>
          {isLoading && <p className="recipe-list-status" role="status">Loading archived recipes…</p>}
          {error && (
            <div className="recipe-list-error" role="alert">
              <p>{error}</p>
              <button type="button" className="btn btn-secondary" onClick={() => {
                setError(null);
                setIsLoading(true);
                setReloadToken((token) => token + 1);
              }}>
                Retry archived recipes
              </button>
            </div>
          )}
          {!isLoading && !error && recipes.length === 0 && (
            <p className="recipe-list-status" role="status">No archived recipes</p>
          )}
          {recipes.length > 0 && (
            <RecipeListViews
              recipes={recipes}
              listSearch=""
              grid={isMobile}
              favouritesOnly={false}
              onRestore={(recipe) => void restore(recipe)}
              restoringId={savingId}
            />
          )}
        </section>
      </main>
      {confirmDialog}
    </>
  );
}

export default ArchivedRecipesPage;
