using RecipeApp.Api.Recipes;

namespace RecipeApp.Api.Images;

public interface IRecipePhotoAuthoringService
{
    Task<RecipeWriteOutcome> CreateAsync(
        RecipeCreateRequest request,
        IFormFile file,
        CancellationToken cancellationToken);

    Task<RecipeWriteOutcome> UpdateAsync(
        Guid recipeId,
        RecipeUpdateRequest request,
        IFormFile? file,
        CancellationToken cancellationToken);
}
