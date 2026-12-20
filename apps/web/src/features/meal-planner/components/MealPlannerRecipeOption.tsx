import { useRecipeImage } from '../../recipes/hooks/useRecipeData';
import type { RecipeSummary } from '../../recipes/services/recipesApi';
import RecipeImagePlaceholder from '../../recipes/components/RecipeImagePlaceholder';
import { toTitleCase } from '../../../shared/utils/titleCase';

interface Props {
  recipe: RecipeSummary;
  isAdding: boolean;
  disabled: boolean;
  onSelect: (recipeId: string) => void;
}

export default function MealPlannerRecipeOption({
  recipe,
  isAdding,
  disabled,
  onSelect,
}: Props) {
  const image = useRecipeImage(recipe.imageUrl);

  return (
    <button
      type="button"
      className="meal-planner-recipe-result"
      onClick={() => onSelect(recipe.id)}
      disabled={disabled}
      aria-busy={isAdding}
    >
      <span className="meal-planner-recipe-thumbnail" aria-hidden="true">
        {image.url
          ? <img src={image.url} alt="" loading="lazy" />
          : <RecipeImagePlaceholder compact />}
      </span>
      <span>{isAdding ? 'Adding…' : toTitleCase(recipe.name)}</span>
    </button>
  );
}
