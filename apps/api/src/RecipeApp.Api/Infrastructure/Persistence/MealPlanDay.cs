namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class MealPlanDay
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public DateOnly Date { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public uint Version { get; set; }
    public ICollection<MealPlanRecipeOccurrence> Occurrences { get; } =
        new List<MealPlanRecipeOccurrence>();
}
