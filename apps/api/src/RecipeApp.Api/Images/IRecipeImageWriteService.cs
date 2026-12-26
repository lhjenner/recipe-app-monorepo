using Microsoft.AspNetCore.Http;

namespace RecipeApp.Api.Images;

public interface IRecipeImageWriteService
{
    Task<RecipeImageWriteOutcome> UploadAsync(
        Guid recipeId,
        uint version,
        IFormFile file,
        CancellationToken cancellationToken);

    Task<RecipeImageWriteOutcome> DeleteAsync(
        Guid recipeId,
        uint version,
        CancellationToken cancellationToken);

}

public sealed record RecipeImageWriteResponse(
    Guid Id,
    string Url,
    int Width,
    int Height,
    string Sha256,
    uint Version,
    bool CleanupPending = false);

public sealed record UpdateRecipeImageRequest(uint Version);

public sealed class RecipeImageWriteOutcome
{
    public int StatusCode { get; init; }
    public string? Title { get; init; }
    public string? Detail { get; init; }
    public RecipeImageWriteResponse? Response { get; init; }

    public static RecipeImageWriteOutcome Success(
        RecipeImageWriteResponse response,
        int statusCode = StatusCodes.Status200OK) =>
        new() { StatusCode = statusCode, Response = response };

    public static RecipeImageWriteOutcome Failure(
        int statusCode,
        string title,
        string detail) =>
        new() { StatusCode = statusCode, Title = title, Detail = detail };
}
