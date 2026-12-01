namespace RecipeApp.Api.Infrastructure.Persistence;

public enum DiaryEntryKind
{
    Ingredient = 0,
    Recipe = 1,
    FreeText = 2
}

public sealed class DiaryEntry
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public Guid MealId { get; set; }
    public DiaryEntryKind Kind { get; set; }
    public Guid? IngredientId { get; set; }
    public Guid? RecipeId { get; set; }
    public string DisplayDescription { get; set; } = string.Empty;
    public string RequestedAmountJson { get; set; } = "{}";
    public string? EnergySnapshotJson { get; set; }
    public string Completeness { get; set; } = "Unknown";
    public string CalculationSnapshotJson { get; set; } = "{}";
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public uint Version { get; set; }
    public DiaryMeal? Meal { get; set; }
}
