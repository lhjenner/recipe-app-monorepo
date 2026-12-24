import type { RecipeDetail } from '../services/recipesApi';
import { useRecipeImage } from '../hooks/useRecipeData';

function RecipeDetailImage({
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

export default RecipeDetailImage;
