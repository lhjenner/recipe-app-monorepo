import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import PageTitle from '../../../shared/components/PageTitle';
import { useRecipe } from '../hooks/useRecipeData';
import { readListSearch } from '../../ingredients/models/ingredientListLocation';
import {
  archiveRecipe,
  deleteRecipeImage,
  isRecipeId,
  restoreRecipe,
  setRecipeFavourite,
  uploadRecipeImage,
} from '../services/recipesApi';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { useConfirmDialog } from '../../../shared/hooks/useConfirmDialog';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import { RecipeMetadata, RecipeSource } from '../components/RecipeMetadata';
import RecipeStep from '../components/RecipeStep';
import { useRecipeStepCompletion } from '../hooks/useRecipeStepCompletion';
import { useRecipeGroceryStatus } from '../hooks/useRecipeGroceryStatus';
import RecipeNutritionSettingsPanel from '../components/RecipeNutritionSettingsPanel';
import RecipeImagePlaceholder from '../components/RecipeImagePlaceholder';
import RecipeDetailImage from '../components/RecipeDetailImage';
import RecipeDetailActions from '../components/RecipeDetailActions';
import RecipePhotoManager from '../components/RecipePhotoManager';

function RecipeDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const initialLocationState = location.state as { photoCleanupPending?: boolean } | null;
  const isMobile = useIsMobile();
  const recipe = useRecipe(id && isRecipeId(id) ? id : null);
  const { completedSteps, toggleStep } = useRecipeStepCompletion(id);
  const details = recipe.data;
  const grocery = useRecipeGroceryStatus(details?.id ?? null);
  const backToRecipes = `/recipes${readListSearch(location.state)}`;
  const isNotFound = !id || !isRecipeId(id) || recipe.status === 404;
  const [isFavouriteSaving, setIsFavouriteSaving] = useState(false);
  const [favouriteError, setFavouriteError] = useState<string | null>(null);
  const [updatedState, setUpdatedState] = useState<{
    id: string;
    sourceVersion: number;
    isArchived: boolean;
    isFavourite: boolean;
    version: number;
  } | null>(null);
  const [isArchiveSaving, setIsArchiveSaving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoCleanupPending, setPhotoCleanupPending] = useState(
    initialLocationState?.photoCleanupPending === true,
  );
  const { confirm, confirmDialog } = useConfirmDialog();
  const currentState = updatedState !== null && details !== null
    && updatedState.id === details.id
    && updatedState.sourceVersion === details.version
    ? updatedState
    : details;
  const isArchived = currentState?.isArchived ?? false;
  const isFavourite = currentState?.isFavourite ?? false;

  async function toggleFavourite() {
    if (!details || isFavouriteSaving || isArchiveSaving) return;
    setIsFavouriteSaving(true);
    setFavouriteError(null);
    try {
      const result = await setRecipeFavourite(details.id, !isFavourite, currentState!.version);
      setUpdatedState({ ...result, isArchived, sourceVersion: details.version });
    } catch (error) {
      setFavouriteError(error instanceof Error ? error.message : 'Unable to update favourite state.');
    } finally {
      setIsFavouriteSaving(false);
    }
  }

  async function changeArchiveState() {
    if (!details || isArchiveSaving || isFavouriteSaving) return;
    const nextArchived = !isArchived;
    if (!await confirm({
      title: `${nextArchived ? 'Archive' : 'Restore'} ${toTitleCase(details.name)}?`,
      message: nextArchived
        ? 'The recipe will leave the active list and lose favourite status.'
        : 'The recipe will return to the active list and remain unfavourited.',
      confirmLabel: nextArchived ? 'Archive' : 'Restore',
      tone: nextArchived ? 'danger' : 'primary',
    })) return;
    setIsArchiveSaving(true);
    setArchiveError(null);
    try {
      const result = nextArchived
        ? await archiveRecipe(details.id, currentState!.version)
        : await restoreRecipe(details.id, currentState!.version);
      setUpdatedState({
        id: result.id,
        sourceVersion: details.version,
        isArchived: result.isArchived,
        isFavourite: result.isFavourite,
        version: result.version,
      });
    } catch (error) {
      setArchiveError(error instanceof Error ? error.message : 'Unable to change recipe archive state.');
    } finally {
      setIsArchiveSaving(false);
    }
  }

  async function uploadPhoto(file: Blob) {
    if (!details || photoSaving) return;
    setPhotoSaving(true);
    setPhotoError(null);
    try {
      const result = await uploadRecipeImage(details.id, currentState!.version, file);
      setPhotoCleanupPending(result.cleanupPending === true);
      recipe.reload();
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Unable to save the recipe photo.');
    } finally {
      setPhotoSaving(false);
    }
  }

  async function removePhoto() {
    if (!details || photoSaving) return;
    setPhotoSaving(true);
    setPhotoError(null);
    try {
      const result = await deleteRecipeImage(details.id, currentState!.version);
      setPhotoCleanupPending(result.cleanupPending === true);
      recipe.reload();
    } catch (error) {
      setPhotoError(error instanceof Error ? error.message : 'Unable to remove the recipe photo.');
    } finally {
      setPhotoSaving(false);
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
                  <h1 id="recipe-detail-heading">{toTitleCase(details.name)}</h1>
                  <div className="recipe-heading-links">
                    <Link className={isMobile ? 'recipe-back-link btn btn-secondary' : 'recipe-back-link'}
                      to={backToRecipes}>
                      {isMobile ? 'Back to Recipes' : 'Back to recipes'}
                    </Link>
                    <RecipeSource value={details.sourceUrl} isMobile={isMobile} />
                  </div>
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
                  <RecipeDetailActions
                    key={details.id}
                    recipe={details}
                    editState={location.state}
                    isArchived={isArchived}
                    isFavourite={isFavourite}
                    isSaving={isFavouriteSaving || isArchiveSaving}
                    hasOutstandingAddition={grocery.hasOutstandingAddition}
                    onGroceryChanged={grocery.reload}
                    onFavourite={() => void toggleFavourite()}
                    onArchive={() => void changeArchiveState()}
                  />
                  {archiveError && (
                    <div role="alert">
                      <p>{archiveError}</p>
                      <button type="button" className="btn btn-secondary" onClick={() => {
                        setArchiveError(null);
                        recipe.reload();
                      }}>
                        Reload recipe
                      </button>
                    </div>
                  )}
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

                <RecipePhotoManager
                  hasPhoto={details.image !== null}
                  recipeName={toTitleCase(details.name)}
                  busy={photoSaving}
                  onUpload={(file) => void uploadPhoto(file)}
                  onRemove={() => void removePhoto()}
                  image={details.image ? (
                    <RecipeDetailImage
                      recipeName={toTitleCase(details.name)}
                      image={details.image}
                    />
                  ) : (
                    <div className="recipe-image-frame" style={{ aspectRatio: '5 / 4' }}>
                      <RecipeImagePlaceholder />
                    </div>
                  )}
                />
                {photoError && (
                  <div className="recipe-detail-error" role="alert">
                    <p>{photoError}</p>
                    <button className="btn btn-secondary" type="button" onClick={() => {
                      setPhotoError(null);
                      recipe.reload();
                    }}>Reload recipe</button>
                  </div>
                )}
                {photoCleanupPending && (
                  <div className="recipe-detail-error" role="status">
                    <p>The photo changed, but cleanup of the previous image is queued and will be retried automatically.</p>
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
      {confirmDialog}
    </>
  );
}

export default RecipeDetailPage;
