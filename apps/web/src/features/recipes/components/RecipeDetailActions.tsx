import { useRef } from 'react';
import { Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import { toTitleCase } from '../../../shared/utils/titleCase';
import type { RecipeDetail } from '../services/recipesApi';
import RecipeGroceryActions from './RecipeGroceryActions';
import RecipeMobileActions from './RecipeMobileActions';

interface RecipeDetailActionsProps {
  recipe: RecipeDetail;
  editState: unknown;
  isArchived: boolean;
  isFavourite: boolean;
  isSaving: boolean;
  hasOutstandingAddition: boolean;
  onGroceryChanged: () => void;
  onFavourite: () => void;
  onArchive: () => void;
}

function RecipeDetailActions({
  recipe, editState, isArchived, isFavourite, isSaving, hasOutstandingAddition,
  onGroceryChanged, onFavourite, onArchive,
}: RecipeDetailActionsProps) {
  const isMobile = useIsMobile();
  const actionsButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <div className="recipe-detail-actions">
      {!isMobile && !isArchived && (
        <button
          type="button"
          className={isFavourite ? 'recipe-favourite is-favourite' : 'recipe-favourite'}
          aria-label={`${isFavourite ? 'Remove' : 'Add'} ${toTitleCase(recipe.name)} ${isFavourite ? 'from' : 'to'} favourites`}
          aria-pressed={isFavourite}
          disabled={isSaving}
          onClick={onFavourite}
        >
          <Star aria-hidden="true" />
        </button>
      )}
      {!isMobile && (
        <Link className="btn btn-secondary" to={`/recipes/${recipe.id}/edit`} state={{ from: editState }}>
          Edit
        </Link>
      )}
      {(!isArchived || isMobile) && (
        <RecipeGroceryActions
          recipeId={recipe.id}
          hasOutstandingAddition={hasOutstandingAddition}
          onChanged={onGroceryChanged}
          returnFocusRef={actionsButtonRef}
          renderActions={isMobile ? ({ locked, openReview }) => (
            <RecipeMobileActions
              recipeId={recipe.id}
              editState={editState}
              isArchived={isArchived}
              isFavourite={isFavourite}
              isSaving={isSaving}
              hasOutstandingAddition={hasOutstandingAddition}
              groceryLocked={locked}
              buttonRef={actionsButtonRef}
              onFavourite={onFavourite}
              onArchive={onArchive}
              openReview={openReview}
            />
          ) : undefined}
        />
      )}
      {!isMobile && (
        <button
          type="button"
          className={isArchived ? 'btn btn-secondary' : 'btn btn-danger-secondary'}
          disabled={isSaving}
          onClick={onArchive}
        >
          {isArchived ? 'Restore' : 'Archive'}
        </button>
      )}
    </div>
  );
}

export default RecipeDetailActions;
