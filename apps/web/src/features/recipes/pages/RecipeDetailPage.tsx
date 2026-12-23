import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Star } from 'lucide-react';
import PageTitle from '../../../shared/components/PageTitle';
import { useRecipe, useRecipeImage } from '../hooks/useRecipeData';
import { readListSearch } from '../../ingredients/models/ingredientListLocation';
import { isRecipeId, setRecipeFavourite, type RecipeDetail } from '../services/recipesApi';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { RecipeMetadata, RecipeSource } from '../components/RecipeMetadata';
import RecipeStep from '../components/RecipeStep';
import { useRecipeStepCompletion } from '../hooks/useRecipeStepCompletion';
import RecipeGroceryActions from '../components/RecipeGroceryActions';
import { useRecipeGroceryStatus } from '../hooks/useRecipeGroceryStatus';
import RecipeNutritionSettingsPanel from '../components/RecipeNutritionSettingsPanel';
import RecipeImagePlaceholder from '../components/RecipeImagePlaceholder';

function RecipeImage({
  recipeName,
  image,
}: {
  recipeName: string;
  image: NonNullable<RecipeDetail['image']>;
}) {
  const imageState = useRecipeImage(image.url);

  return (
    <div
      className="recipe-image-frame"
      style={{ aspectRatio: `${image.width} / ${image.height}` }}
      aria-busy={imageState.isLoading}
    >
      {imageState.isLoading && (
        <p className="recipe-image-status" role="status">Loading recipe image…</p>
      )}
      {imageState.error && (
        <div className="recipe-image-error" role="alert">
          <p>Recipe image unavailable. {imageState.error}</p>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={imageState.reload}
          >
            Retry image
          </button>
        </div>
      )}
      {imageState.url && (
        <img
          className="recipe-image"
          src={imageState.url}
          alt={`${recipeName} recipe`}
          width={image.width}
          height={image.height}
        />
      )}
    </div>
  );
}

function RecipeDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const recipe = useRecipe(id && isRecipeId(id) ? id : null);
  const { completedSteps, toggleStep } = useRecipeStepCompletion(id);
  const details = recipe.data;
  const grocery = useRecipeGroceryStatus(details?.id ?? null);
  const backToRecipes = `/recipes${readListSearch(location.state)}`;
  const isNotFound = !id || !isRecipeId(id) || recipe.status === 404;
  const [favouriteState, setFavouriteState] = useState<{
    id: string;
    sourceVersion: number;
    isFavourite: boolean;
    version: number;
  } | null>(null);
  const [isFavouriteSaving, setIsFavouriteSaving] = useState(false);
  const [favouriteError, setFavouriteError] = useState<string | null>(null);
  const currentFavourite = favouriteState !== null && details !== null
    && favouriteState.id === details.id
    && favouriteState.sourceVersion === details.version
    ? favouriteState
    : details;
  const isFavourite = currentFavourite?.isFavourite ?? false;

  async function toggleFavourite() {
    if (!details || isFavouriteSaving) return;
    setIsFavouriteSaving(true);
    setFavouriteError(null);
    try {
      const result = await setRecipeFavourite(details.id, !isFavourite, currentFavourite!.version);
      setFavouriteState({ ...result, sourceVersion: details.version });
    } catch (error) {
      setFavouriteError(error instanceof Error ? error.message : 'Unable to update favourite state.');
    } finally {
      setIsFavouriteSaving(false);
    }
  }

  const pageTitle = details
    ? toTitleCase(details.name)
    : isNotFound
      ? 'Recipe Not Found'
      : 'Recipe';

  return (
    <>
      <PageTitle title={pageTitle} />
      <main className="app-main">
        <section className="app-page recipe-detail-page" aria-labelledby="recipe-detail-heading">
          {recipe.isLoading && (
            <p className="recipe-detail-status" role="status">Loading recipe…</p>
          )}

          {isNotFound && (
            <>
              <h1 id="recipe-detail-heading">Recipe not found</h1>
              <Link className="recipe-back-link" to={backToRecipes}>Back to recipes</Link>
            </>
          )}

          {recipe.error && !isNotFound && (
            <div className="recipe-detail-error" role="alert">
              <p>{recipe.error}</p>
              <button className="btn btn-secondary" type="button" onClick={recipe.reload}>
                Retry recipe
              </button>
            </div>
          )}

          {details && (
            <>
              <div className="recipe-overview">
                <div className="recipe-heading">
                  <Link className="recipe-back-link" to={backToRecipes}>Back to recipes</Link>
                  <h1 id="recipe-detail-heading">{toTitleCase(details.name)}</h1>
                  <RecipeSource value={details.sourceUrl} />
                  <button
                    type="button"
                    className={isFavourite ? 'recipe-favourite is-favourite' : 'recipe-favourite'}
                    aria-label={`${isFavourite ? 'Remove' : 'Add'} ${toTitleCase(details.name)} ${isFavourite ? 'from' : 'to'} favourites`}
                    aria-pressed={isFavourite}
                    disabled={isFavouriteSaving}
                    onClick={() => void toggleFavourite()}
                  >
                    <Star aria-hidden="true" />
                  </button>
                  {favouriteError && (
                    <div className="recipe-favourite-error" role="alert">
                      <p>{favouriteError}</p>
                      <button type="button" className="btn btn-secondary" onClick={() => {
                        setFavouriteError(null);
                        recipe.reload();
                      }}>
                        Reload recipe
                      </button>
                    </div>
                  )}
                  {details.tags.length > 0 && (
                    <ul className="recipe-tags" aria-label="Recipe tags">
                      {[...details.tags]
                        .sort((first, second) => first.position - second.position)
                        .map((tag) => <li className="recipe-tag" key={tag.position}>{tag.text}</li>)}
                    </ul>
                  )}
                  <div className="recipe-detail-actions">
                    <Link
                      className="btn btn-secondary"
                      to={`/recipes/${details.id}/edit`}
                      state={{ from: location.state }}
                    >
                      Edit
                    </Link>
                    <RecipeGroceryActions
                      key={details.id}
                      recipeId={details.id}
                      hasOutstandingAddition={grocery.hasOutstandingAddition}
                      onChanged={grocery.reload}
                    />
                  </div>
                  {grocery.error && (
                    <div role="alert">
                      <p>Unable to check which ingredients are on the Grocery List. {grocery.error}</p>
                      <button className="btn btn-secondary" type="button" onClick={grocery.reload}>
                        Retry Grocery List check
                      </button>
                    </div>
                  )}
                </div>

                <RecipeMetadata recipe={details} />
                <RecipeNutritionSettingsPanel key={details.id} recipeId={details.id} />

                {details.image ? (
                  <RecipeImage
                    recipeName={toTitleCase(details.name)}
                    image={details.image}
                  />
                ) : (
                  <div className="recipe-image-frame" style={{ aspectRatio: '5 / 4' }}>
                    <RecipeImagePlaceholder />
                  </div>
                )}
              </div>

              <p id="recipe-step-completion-help" hidden>
                Double-click or double-tap a step, or press Enter or Space when focused, to toggle done.
                Completion resets when you leave this recipe.
              </p>
              <ol className="recipe-steps" aria-label="Recipe steps" role="list">
                {[...details.steps]
                  .sort((first, second) => first.position - second.position)
                  .map((step) => (
                    <RecipeStep
                      key={`${details.id}:${step.position}`}
                      {...step}
                      done={completedSteps.has(step.position)}
                      onToggle={() => toggleStep(step.position)}
                      groceryIngredientIds={grocery.ingredientIds}
                    />
                  ))}
              </ol>
            </>
          )}

          {!recipe.isLoading && !recipe.error && !details && !isNotFound && (
            <p className="recipe-detail-status" role="status">Recipe unavailable.</p>
          )}
        </section>
      </main>
    </>
  );
}

export default RecipeDetailPage;
