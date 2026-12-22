using System.ComponentModel.DataAnnotations;

namespace RecipeApp.Api.Recipes;

public sealed class RecipeListQuery
{
    [Range(1, int.MaxValue)]
    public int Page { get; init; } = 1;

    [Range(1, 100)]
    public int PageSize { get; init; } = 25;

    [MaxLength(200)]
    public string? Search { get; init; }

    public string? Tag { get; init; }

    [MaxLength(200)]
    public string? Source { get; init; }

    public string[] Tags { get; init; } = [];

    public bool FavouritesOnly { get; init; }

    [RegularExpression("^(name-asc|name-desc|date-added-asc|date-added-desc|date-added-oldest|date-added-newest)$")]
    public string Sort { get; init; } = "name-asc";
}
