import { useRecipe, useRecipeImage } from '../../recipes/hooks/useRecipeData';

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
        : <span role="img" aria-label="Recipe image unavailable">No image</span>}
    </div>
  );
}
