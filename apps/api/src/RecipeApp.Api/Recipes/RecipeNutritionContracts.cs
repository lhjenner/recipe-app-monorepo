using System.ComponentModel.DataAnnotations;

namespace RecipeApp.Api.Recipes;

public sealed record RecipeNutritionSettingsResponse(
    Guid RecipeId,
    string SourceFingerprint,
    uint RecipeVersion,
    uint SettingsVersion,
    string? ServingsText,
    decimal? YieldServings,
    bool HasStaleYield,
    bool UsesRecipeServings,
    decimal? TotalEnergyKcal,
    decimal? TotalEnergyKj,
    decimal? EnergyPerServingKcal,
    decimal? EnergyPerServingKj,
    RecipeNutritionCompleteness Completeness,
    RecipeNutritionCompleteness LineCompleteness,
    IReadOnlyList<RecipeNutritionLineResponse> Lines);

public sealed record RecipeNutritionLineResponse(
    Guid RecipeStepItemId,
    Guid IngredientId,
    string IngredientName,
    string? SourceQuantityText,
    string? SourceUnitText,
    string? ResolutionQuantityText,
    string? ResolutionUnitText,
    decimal? ResolutionGrams,
    bool? IsIncluded,
    string? Reason,
    string SourceFingerprint,
    bool HasStaleResolution,
    decimal? Grams,
    decimal? EnergyKcal,
    decimal? EnergyKj,
    string? UnresolvedReason);

public sealed record UpdateRecipeNutritionSettingsRequest
{
    [Range(0, uint.MaxValue)]
    public uint RecipeVersion { get; init; }

    [Required]
    [RegularExpression("^[0-9a-f]{64}$")]
    public required string SourceFingerprint { get; init; }

    [Range(0, uint.MaxValue)]
    public uint SettingsVersion { get; init; }

    [Range(typeof(decimal), "0.001", "100000")]
    public decimal? YieldServings { get; init; }

    public IReadOnlyList<UpdateRecipeNutritionLineRequest> Lines { get; init; } = [];
}

public sealed record UpdateRecipeNutritionLineRequest(
    Guid RecipeStepItemId,
    string? QuantityText,
    string? UnitText,
    decimal? Grams,
    bool? IsIncluded,
    string? Reason);

public sealed record RecipeNutritionSettingsWriteOutcome(
    RecipeNutritionSettingsResponse? Response,
    int StatusCode,
    IReadOnlyDictionary<string, string[]>? Errors = null);
