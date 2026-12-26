namespace RecipeApp.Api.Images;

public sealed class ImageStorageUnavailableException(Exception innerException, string? message = null)
    : Exception(message ?? "The private recipe image could not be retrieved or verified.", innerException);
