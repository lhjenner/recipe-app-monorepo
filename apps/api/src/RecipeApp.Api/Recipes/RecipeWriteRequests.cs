using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Http;

namespace RecipeApp.Api.Recipes;

public sealed record RecipeWriteTagRequest(
    int Position,
    string Text);

public sealed record RecipeWriteStepItemRequest(
    Guid? Id,
    int Position,
    RecipeReadItemKind Kind,
    Guid? IngredientId,
    string Text,
    string? QuantityText,
    string? UnitText,
    string? NotesText);

public sealed record RecipeWriteStepRequest(
    Guid? Id,
    int Position,
    string Instructions,
    IReadOnlyList<RecipeWriteStepItemRequest> Items);

public sealed record RecipeCreateRequest(
    string Name,
    string? SourceText,
    string? SourceUrl,
    string? ServingsText,
    string? PrepTimeText,
    string? CookTimeText,
    IReadOnlyList<RecipeWriteTagRequest> Tags,
    IReadOnlyList<RecipeWriteStepRequest> Steps);

public sealed record RecipeUpdateRequest(
    string Name,
    string? SourceText,
    string? SourceUrl,
    string? ServingsText,
    string? PrepTimeText,
    string? CookTimeText,
    IReadOnlyList<RecipeWriteTagRequest> Tags,
    IReadOnlyList<RecipeWriteStepRequest> Steps,
    uint Version);

/// <summary>Changes favourite state using the version returned by a recipe read.</summary>
public sealed record UpdateRecipeFavouriteRequest(
    [property: JsonRequired] bool IsFavourite,
    [property: JsonRequired] uint Version);

/// <summary>Returns the saved favourite state and its current recipe version.</summary>
public sealed record RecipeFavouriteResponse(
    Guid Id,
    bool IsFavourite,
    uint Version);

/// <summary>Changes archive state using the version returned by a recipe read.</summary>
public sealed record UpdateRecipeArchiveRequest(
    [property: JsonRequired] uint Version);

/// <summary>Returns the saved archive state and its current recipe version.</summary>
public sealed record RecipeArchiveResponse(
    Guid Id,
    bool IsArchived,
    bool IsFavourite,
    uint Version);

public sealed record RecipeEditTagResponse(
    int Position,
    string Text);

public sealed record RecipeEditStepItemResponse(
    Guid Id,
    int Position,
    RecipeReadItemKind Kind,
    Guid? IngredientId,
    string Text,
    string? QuantityText,
    string? UnitText,
    string? NotesText);

public sealed record RecipeEditStepResponse(
    Guid Id,
    int Position,
    string Instructions,
    IReadOnlyList<RecipeEditStepItemResponse> Items);

public sealed record RecipeEditResponse(
    Guid Id,
    string Name,
    string? SourceText,
    string? SourceUrl,
    string? ServingsText,
    string? PrepTimeText,
    string? CookTimeText,
    DateTime? DateAddedAtUtc,
    bool IsArchived,
    bool HasImage,
    uint Version,
    IReadOnlyList<RecipeEditTagResponse> Tags,
    IReadOnlyList<RecipeEditStepResponse> Steps,
    bool ImageCleanupPending = false);

public sealed class RecipePhotoFormRequest
{
    public required string Recipe { get; set; }
    public required string PhotoAction { get; set; }
    public IFormFile? File { get; set; }
}

public sealed record RecipeAuthoringOptionsResponse(
    IReadOnlyList<string> Tags,
    IReadOnlyList<string> Units,
    IReadOnlyList<string> Sources);

public sealed record RecipeWriteOutcome(
    RecipeEditResponse? Recipe,
    int StatusCode,
    string? Title = null,
    string? Detail = null,
    Dictionary<string, string[]>? Errors = null);

public sealed record RecipeFavouriteOutcome(
    RecipeFavouriteResponse? Response,
    int StatusCode,
    string? Title = null,
    string? Detail = null);

public sealed record RecipeArchiveOutcome(
    RecipeArchiveResponse? Response,
    int StatusCode,
    string? Title = null,
    string? Detail = null);
