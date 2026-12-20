namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class MealPlanRecipeOccurrence
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public Guid DayId { get; set; }
    public Guid RecipeId { get; set; }
    public required string LastKnownRecipeName { get; set; }
    public MealPlanMealType MealType { get; set; } = MealPlanMealType.Dinner;
    public int Position { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public MealPlanDay? Day { get; set; }
}
