namespace RecipeApp.Api.Infrastructure.Persistence;

public enum MealPlannerWeekday
{
    Sunday = 0,
    Monday = 1,
    Tuesday = 2,
    Wednesday = 3,
    Thursday = 4,
    Friday = 5,
    Saturday = 6
}

public enum MealPlanMealType
{
    Lunch = 0,
    Dinner = 1
}

public sealed class MealPlannerPreference
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public MealPlannerWeekday WeekStart { get; set; } = MealPlannerWeekday.Saturday;
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public uint Version { get; set; }
}
