using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Recipes;

public interface IRecipeWriteService
{
    Task<RecipeEditResponse?> GetEditAsync(
        Guid id,
        CancellationToken cancellationToken);

    Task<RecipeAuthoringOptionsResponse> GetAuthoringOptionsAsync(
        CancellationToken cancellationToken);

    Task<RecipeWriteOutcome> CreateAsync(
        RecipeCreateRequest request,
        CancellationToken cancellationToken);

    Task<RecipeWriteOutcome> CreateInTransactionAsync(
        AppDbContext database,
        RecipeCreateRequest request,
        Guid recipeId,
        CancellationToken cancellationToken);

    Task<RecipeWriteOutcome> UpdateAsync(
        Guid id,
        RecipeUpdateRequest request,
        CancellationToken cancellationToken);

    Task<RecipeWriteOutcome> UpdateInTransactionAsync(
        AppDbContext database,
        Guid id,
        RecipeUpdateRequest request,
        CancellationToken cancellationToken);

    Task<RecipeFavouriteOutcome> UpdateFavouriteAsync(
        Guid id,
        UpdateRecipeFavouriteRequest request,
        CancellationToken cancellationToken);

    Task<RecipeArchiveOutcome> ArchiveAsync(
        Guid id,
        UpdateRecipeArchiveRequest request,
        CancellationToken cancellationToken);

    Task<RecipeArchiveOutcome> RestoreAsync(
        Guid id,
        UpdateRecipeArchiveRequest request,
        CancellationToken cancellationToken);
}
