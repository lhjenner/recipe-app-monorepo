namespace RecipeApp.Api.Images;

public interface IRecipeImageCleanupProcessor
{
    Task<bool> IsPendingAsync(string objectKey, CancellationToken cancellationToken);
    Task ProcessBatchAsync(CancellationToken cancellationToken);
}
