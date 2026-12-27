using RecipeApp.Api.Grocery;

namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class GrocerySavedItem
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public GrocerySavedItemKind Kind { get; set; }
    public Guid? IngredientId { get; set; }
    public required string NameSnapshot { get; set; }
    public required string NormalizedName { get; set; }
    public int Quantity { get; set; } = 1;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public uint Version { get; set; }
}
