import { useRecipeImage } from '../hooks/useRecipeData';
import RecipeImagePlaceholder from './RecipeImagePlaceholder';

interface Props {
  imageUrl: string | null;
  recipeName: string;
}

export default function RecipeSummaryImage({ imageUrl, recipeName }: Props) {
  const image = useRecipeImage(imageUrl);

  return (
    <span className="recipe-summary-thumbnail" aria-label={`${recipeName} photo`}>
      {image.url
        ? <img src={image.url} alt="" loading="lazy" />
        : image.error
          ? <RecipeImagePlaceholder compact label="Recipe image unavailable" />
          : <RecipeImagePlaceholder compact label="No recipe image" />}
    </span>
  );
}
