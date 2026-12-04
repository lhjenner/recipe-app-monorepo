namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class RecipeNutritionSetting
{
    public Guid RecipeId { get; set; }
    public Guid OwnerUserId { get; set; }
    public decimal? YieldServings { get; set; }
    public string? YieldSourceFingerprint { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public uint Version { get; set; }
}

public sealed class RecipeNutritionResolution
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid RecipeId { get; set; }
    public Guid RecipeStepItemId { get; set; }
    public Guid OwnerUserId { get; set; }
    public string? QuantityText { get; set; }
    public string? UnitText { get; set; }
    public decimal? Grams { get; set; }
    public bool? IsIncluded { get; set; }
    public string? Reason { get; set; }
    public required string SourceFingerprint { get; set; }
}
