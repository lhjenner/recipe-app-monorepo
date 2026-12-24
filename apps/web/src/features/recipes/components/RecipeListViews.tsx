import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, RotateCcw, Star } from 'lucide-react';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { archiveRecipe, setRecipeFavourite, type RecipeArchive, type RecipeFavourite, type RecipeSummary } from '../services/recipesApi';
import RecipeSummaryImage from './RecipeSummaryImage';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';

interface Props {
  recipes: RecipeSummary[];
  listSearch: string;
  grid: boolean;
  favouritesOnly: boolean;
  onFavouriteChanged?: (result: RecipeFavourite) => void;
  onArchiveChanged?: (result: RecipeArchive) => void;
  onRefreshRequested?: () => void;
  onRestore?: (recipe: RecipeSummary) => void;
  restoringId?: string | null;
}

function RecipeActions({
  recipe,
  name,
  onFavouriteChanged,
  onRefreshRequested,
  onArchiveChanged,
  onRestore,
  restoringId,
  iconOnly = false,
}: {
  recipe: RecipeSummary;
  name: string;
  onFavouriteChanged: (result: RecipeFavourite) => void;
  onRefreshRequested?: () => void;
  onArchiveChanged?: (result: RecipeArchive) => void;
  onRestore?: (recipe: RecipeSummary) => void;
  restoringId?: string | null;
  iconOnly?: boolean;
}) {
  const [isFavourite, setIsFavourite] = useState(recipe.isFavourite);
  const [version, setVersion] = useState(recipe.version);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { confirm, confirmDialog } = useConfirmDialog();

  async function toggleFavourite() {
    if (isSaving) return;
    const nextValue = !isFavourite;
    setIsSaving(true);
    setError(null);
    try {
      const result = await setRecipeFavourite(recipe.id, nextValue, version);
      setIsFavourite(result.isFavourite);
      setVersion(result.version);
      onFavouriteChanged(result);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Unable to update favourite state.');
    } finally {
      setIsSaving(false);
    }
  }

  async function archive() {
    if (isSaving) return;
    if (!await confirm({
      title: `Archive ${name}?`,
      message: 'This recipe will leave the active list and its favourite status will be cleared.',
      confirmLabel: 'Archive',
      tone: 'danger',
    })) return;
    setIsSaving(true);
    setError(null);
    try {
      const result = await archiveRecipe(recipe.id, version);
      setVersion(result.version);
      onArchiveChanged?.(result);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Unable to archive recipe.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <span className="recipe-summary-actions">
      {!onRestore && <button
        type="button"
        className={isFavourite ? 'recipe-favourite is-favourite' : 'recipe-favourite'}
        aria-label={`${isFavourite ? 'Remove' : 'Add'} ${name} ${isFavourite ? 'from' : 'to'} favourites`}
        aria-pressed={isFavourite}
        disabled={isSaving}
        onClick={(event) => {
          event.stopPropagation();
          event.preventDefault();
          void toggleFavourite();
        }}
      >
        <Star aria-hidden="true" />
      </button>}
      {error && (
        <span className="recipe-favourite-error" role="alert">
          {error}
          {onRefreshRequested && (
            <button type="button" className="btn btn-secondary" onClick={() => {
              setError(null);
              onRefreshRequested();
            }}>
              Reload recipes
            </button>
          )}
        </span>
      )}
      <button
        type="button"
        className={onRestore ? 'btn btn-secondary recipe-archive' : 'btn btn-danger-secondary recipe-archive'}
        aria-label={`${onRestore ? 'Restore' : 'Archive'} ${name}`}
        disabled={isSaving || Boolean(restoringId)}
        onClick={(event) => {
          event.stopPropagation();
          event.preventDefault();
          if (onRestore) onRestore(recipe);
          else void archive();
        }}
      >
        {iconOnly && (onRestore ? <RotateCcw aria-hidden="true" /> : <Archive aria-hidden="true" />)}
        <span>{onRestore ? 'Restore' : 'Archive'}</span>
      </button>
      {confirmDialog}
    </span>
  );
}

export default function RecipeListViews({
  recipes,
  listSearch,
  grid,
  favouritesOnly,
  onFavouriteChanged,
  onRefreshRequested,
  onArchiveChanged,
  onRestore,
  restoringId,
}: Props) {
  const [removedFavourites, setRemovedFavourites] = useState<Map<string, number>>(() => new Map());

  function favouriteChanged(result: RecipeFavourite) {
    if (favouritesOnly && !result.isFavourite) {
      const previous = recipes.find((recipe) => recipe.id === result.id);
      if (previous) {
        setRemovedFavourites((current) => new Map(current).set(result.id, previous.version));
      }
    }
    onFavouriteChanged?.(result);
  }

  return (
    <ul className={grid ? 'recipe-grid-items' : 'recipe-list-items'}>
      {recipes.filter((recipe) => !favouritesOnly || removedFavourites.get(recipe.id) !== recipe.version).map((recipe) => {
        const name = toTitleCase(recipe.name);
        const tags = recipe.tags.map((tag) => tag.text).filter(Boolean);
        return (
          <li key={recipe.id}>
            {grid ? (
              <article className="recipe-grid-card" aria-label={name}>
                <Link className="recipe-grid-card-link" to={`/recipes/${recipe.id}`} state={{ listSearch }}>
                  <RecipeSummaryImage imageUrl={recipe.imageUrl} recipeName={name} />
                  <span className="recipe-grid-card-content">
                    <span className="recipe-grid-card-title">{name}</span>
                    {recipe.sourceText?.trim() && (
                      <span className="recipe-grid-card-source">Source: {recipe.sourceText.trim()}</span>
                    )}
                  </span>
                  {tags.length > 0 && (
                    <span className="recipe-grid-card-tags" aria-label="Tags">
                      {tags.map((tag, index) => <span className="recipe-tag" key={`${index}-${tag}`}>{toTitleCase(tag)}</span>)}
                    </span>
                  )}
                </Link>
                <RecipeActions key={`${recipe.version}:${recipe.isFavourite}`} recipe={recipe} name={name} onFavouriteChanged={favouriteChanged} onRefreshRequested={onRefreshRequested} onArchiveChanged={onArchiveChanged} onRestore={onRestore} restoringId={restoringId} iconOnly />
              </article>
            ) : (
              <div className="recipe-list-row">
                <Link className="recipe-list-main-link" to={`/recipes/${recipe.id}`} state={{ listSearch }}>
                  <RecipeSummaryImage imageUrl={recipe.imageUrl} recipeName={name} />
                  <span className="recipe-list-content">
                    <span className="recipe-list-name">{name}</span>
                    {recipe.sourceText?.trim() && (
                      <span className="recipe-list-source">{recipe.sourceText.trim()}</span>
                    )}
                    {tags.length > 0 && (
                      <span className="recipe-list-tags" aria-label="Tags">
                        {tags.map((tag, index) => <span className="recipe-tag" key={`${index}-${tag}`}>{toTitleCase(tag)}</span>)}
                      </span>
                    )}
                  </span>
                </Link>
                <RecipeActions key={`${recipe.version}:${recipe.isFavourite}`} recipe={recipe} name={name} onFavouriteChanged={favouriteChanged} onRefreshRequested={onRefreshRequested} onArchiveChanged={onArchiveChanged} onRestore={onRestore} restoringId={restoringId} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
