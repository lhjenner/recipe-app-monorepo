namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class SavedMeal
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public required string Name { get; set; }
    public required string NormalizedName { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public uint Version { get; set; }
    public ICollection<SavedMealItem> Items { get; } = new List<SavedMealItem>();
}

public sealed class SavedMealItem
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public Guid SavedMealId { get; set; }
    public int Position { get; set; }
    public DiaryEntryKind Kind { get; set; }
    public Guid? IngredientId { get; set; }
    public Guid? RecipeId { get; set; }
    public required string DisplayDescription { get; set; }
    public required string RequestedAmountJson { get; set; }
    public SavedMeal? SavedMeal { get; set; }
}
