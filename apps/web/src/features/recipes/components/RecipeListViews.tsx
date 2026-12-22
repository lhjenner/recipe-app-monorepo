import { Link } from 'react-router-dom';
import { Archive, Star } from 'lucide-react';
import { toTitleCase } from '../../../shared/utils/titleCase';
import type { RecipeSummary } from '../services/recipesApi';
import RecipeSummaryImage from './RecipeSummaryImage';

interface Props {
  recipes: RecipeSummary[];
  listSearch: string;
  grid: boolean;
}

function RecipeActions({ recipe, name }: { recipe: RecipeSummary; name: string }) {
  return (
    <span className="recipe-summary-actions">
      <button
        type="button"
        className={recipe.isFavourite ? 'recipe-favourite is-favourite' : 'recipe-favourite'}
        aria-label={`${recipe.isFavourite ? 'Remove' : 'Add'} ${name} ${recipe.isFavourite ? 'from' : 'to'} favourites`}
        aria-pressed={recipe.isFavourite}
        disabled
      >
        <Star aria-hidden="true" />
      </button>
      <button type="button" className="recipe-archive" aria-label={`Archive ${name}`} disabled>
        <Archive aria-hidden="true" />
        <span>Archive</span>
      </button>
    </span>
  );
}

export default function RecipeListViews({ recipes, listSearch, grid }: Props) {
  return (
    <ul className={grid ? 'recipe-grid-items' : 'recipe-list-items'}>
      {recipes.map((recipe) => {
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
                <RecipeActions recipe={recipe} name={name} />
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
                <RecipeActions recipe={recipe} name={name} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
