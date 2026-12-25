import { useRecipeImage } from '../hooks/useRecipeData';
import RecipeImagePlaceholder from './RecipeImagePlaceholder';

function SavedPhoto({ id, name }: { id: string; name: string }) {
  const image = useRecipeImage(`/api/recipes/${encodeURIComponent(id)}/image`);

  return (
    <>
      {image.isLoading && <p className="recipe-image-status" role="status">Loading recipe image…</p>}
      {image.error && (
        <div className="recipe-image-error" role="alert">
          <p>Recipe image unavailable. {image.error}</p>
          <button className="btn btn-secondary" type="button" onClick={image.reload}>Retry image</button>
        </div>
      )}
      {image.url && <img className="recipe-image" src={image.url} alt={`${name} recipe`} />}
    </>
  );
}

export default function RecipeEditorPhoto({
  pendingPhotoUrl, savedId, recipeName,
}: {
  pendingPhotoUrl: string | null;
  savedId: string | null;
  recipeName: string;
}) {
  return (
    <div className="recipe-image-frame" style={{ aspectRatio: '5 / 4' }}>
      {pendingPhotoUrl
        ? <img className="recipe-image" src={pendingPhotoUrl} alt={`${recipeName} recipe`} />
        : savedId
          ? <SavedPhoto key={savedId} id={savedId} name={recipeName} />
          : <RecipeImagePlaceholder />}
    </div>
  );
}
