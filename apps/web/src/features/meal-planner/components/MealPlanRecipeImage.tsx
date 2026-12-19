import { useRecipe, useRecipeImage } from '../../recipes/hooks/useRecipeData';
import RecipeImagePlaceholder from '../../recipes/components/RecipeImagePlaceholder';

interface Props {
  recipeId: string;
  name: string;
  isAvailable: boolean;
}

export default function MealPlanRecipeImage({ recipeId, name, isAvailable }: Props) {
  const recipe = useRecipe(isAvailable ? recipeId : null);
  const image = useRecipeImage(recipe.data?.image?.url ?? null);

  return (
    <div className="meal-planner-recipe-image" aria-busy={image.isLoading}>
      {image.url
        ? <img src={image.url} alt={`${name} recipe`} loading="lazy" />
        : <RecipeImagePlaceholder compact label="Recipe image unavailable" />}
    </div>
  );
}
