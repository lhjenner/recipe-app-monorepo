import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Star } from 'lucide-react';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { setRecipeFavourite, type RecipeSummary } from '../services/recipesApi';
import RecipeSummaryImage from './RecipeSummaryImage';

interface Props {
  recipes: RecipeSummary[];
  listSearch: string;
  grid: boolean;
  favouritesOnly: boolean;
}

function RecipeActions({
  recipe,
  name,
  onFavouriteChanged,
}: {
  recipe: RecipeSummary;
  name: string;
  onFavouriteChanged?: (recipeId: string, isFavourite: boolean) => void;
}) {
  const [isFavourite, setIsFavourite] = useState(recipe.isFavourite);
  const [version, setVersion] = useState(recipe.version);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggleFavourite() {
    if (isSaving) return;
    const nextValue = !isFavourite;
    setIsSaving(true);
    setError(null);
    try {
      const result = await setRecipeFavourite(recipe.id, nextValue, version);
      setIsFavourite(result.isFavourite);
      setVersion(result.version);
      onFavouriteChanged?.(recipe.id, result.isFavourite);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Unable to update favourite state.');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <span className="recipe-summary-actions">
      <button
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
      </button>
      {error && <span className="recipe-favourite-error" role="alert">{error}</span>}
      <button type="button" className="recipe-archive" aria-label={`Archive ${name}`} disabled>
        <Archive aria-hidden="true" />
        <span>Archive</span>
      </button>
    </span>
  );
}

export default function RecipeListViews({
  recipes,
  listSearch,
  grid,
  favouritesOnly,
}: Props) {
  const [removedFavourites, setRemovedFavourites] = useState<Set<string>>(() => new Set());

  function favouriteChanged(recipeId: string, isFavourite: boolean) {
    if (favouritesOnly && !isFavourite) {
      setRemovedFavourites((current) => new Set(current).add(recipeId));
    }
  }

  return (
    <ul className={grid ? 'recipe-grid-items' : 'recipe-list-items'}>
      {recipes.filter((recipe) => !favouritesOnly || !removedFavourites.has(recipe.id)).map((recipe) => {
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
                <RecipeActions key={`${recipe.version}:${recipe.isFavourite}`} recipe={recipe} name={name} onFavouriteChanged={favouriteChanged} />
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
                <RecipeActions key={`${recipe.version}:${recipe.isFavourite}`} recipe={recipe} name={name} onFavouriteChanged={favouriteChanged} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
