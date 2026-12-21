import { useState } from 'react';
import type { DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from '../../../shared/components/icons';
import { toTitleCase } from '../../../shared/utils/titleCase';
import RecipeGroceryActions from '../../recipes/components/RecipeGroceryActions';
import MealPlanRecipeImage from './MealPlanRecipeImage';
import type { MealPlanDay } from '../services/mealPlannerApi';

type Occurrence = MealPlanDay['occurrences'][number];

interface Props {
  occurrence: Occurrence;
  date: string;
  version: number | null;
  onRemove: (date: string, occurrenceId: string, version: number | null) => Promise<void>;
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void;
  onDropOnRecipe: (event: DragEvent<HTMLLIElement>) => void;
}

export default function MealPlanRecipeItem({
  occurrence,
  date,
  version,
  onRemove,
  onDragStart,
  onDropOnRecipe,
}: Props) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');
  const name = toTitleCase(occurrence.name);
  const groceryUnavailable = occurrence.isArchived || !occurrence.isAvailable;

  async function remove() {
    setRemoving(true);
    setError('');
    try {
      await onRemove(date, occurrence.id, version);
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : 'Could not remove this recipe. Please try again.');
    } finally {
      setRemoving(false);
    }
  }

  return (
    <li
      className="meal-planner-recipe-item drop-zone"
      data-meal-drop-recipe={occurrence.id}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDropOnRecipe}
    >
      <button
        type="button"
        className="drag-handle meal-planner-recipe-drag-handle"
        data-planner-drag="recipe"
        draggable
        aria-label={`Drag ${name} recipe`}
        title={`Drag ${name} recipe`}
        onDragStart={onDragStart}
      >
        ⋮⋮
      </button>
      {occurrence.isAvailable ? (
        <Link
          className="meal-planner-recipe-image-link"
          to={`/recipes/${occurrence.recipeId}`}
          aria-label={`View ${name} recipe`}
        >
          <MealPlanRecipeImage
            recipeId={occurrence.recipeId}
            name={name}
            isAvailable
          />
        </Link>
      ) : (
        <MealPlanRecipeImage
          recipeId={occurrence.recipeId}
          name={name}
          isAvailable={false}
        />
      )}
      <div className="meal-planner-recipe-info">
        <strong>
          {occurrence.isAvailable
            ? <Link className="meal-planner-recipe-name" to={`/recipes/${occurrence.recipeId}`}>{name}</Link>
            : name}
        </strong>
        {occurrence.isArchived && <span className="meal-planner-archive">Archived</span>}
        {!occurrence.isAvailable && <span className="meal-planner-unavailable">Unavailable</span>}
        {groceryUnavailable && (
          <span className="meal-planner-grocery-unavailable">
            {occurrence.isArchived
              ? 'Restore this recipe before adding it to the Grocery List.'
              : 'This recipe is unavailable for Grocery List addition.'}
          </span>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="meal-planner-recipe-actions">
        {!groceryUnavailable && (
          <RecipeGroceryActions
            recipeId={occurrence.recipeId}
            mealPlanRecipeOccurrenceId={occurrence.id}
            responsiveIconButtons
          />
        )}
        <button
          type="button"
          className="btn btn-danger-secondary btn-responsive-icon"
          aria-label={`Remove ${name} from the planner`}
          onClick={() => void remove()}
          disabled={removing}
        >
          <Trash2 aria-hidden="true" />
          <span className="icon-button-label">{removing ? 'Removing…' : 'Remove'}</span>
        </button>
      </div>
    </li>
  );
}
