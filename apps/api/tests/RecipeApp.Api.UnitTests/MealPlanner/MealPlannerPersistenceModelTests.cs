using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.UnitTests.MealPlanner;

public sealed class MealPlannerPersistenceModelTests
{
    private readonly AppDbContext _db = new(
        new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql("Host=localhost;Database=model-only")
            .Options);

    [Fact]
    public void Preference_day_and_occurrence_use_owner_scoped_unique_keys()
    {
        var preference = _db.Model.FindEntityType(typeof(MealPlannerPreference))!;
        preference.GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_MealPlannerPreferences_OwnerUserId")
            .IsUnique.Should().BeTrue();

        var day = _db.Model.FindEntityType(typeof(MealPlanDay))!;
        day.GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_MealPlanDays_OwnerUserId_Date")
            .IsUnique.Should().BeTrue();

        var occurrence = _db.Model.FindEntityType(typeof(MealPlanRecipeOccurrence))!;
        occurrence.GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_MealPlanRecipeOccurrences_Day_MealType_Position")
            .IsUnique.Should().BeTrue();
        occurrence.FindProperty(nameof(MealPlanRecipeOccurrence.LastKnownRecipeName))!
            .IsNullable.Should().BeFalse();
        occurrence.FindProperty(nameof(MealPlanRecipeOccurrence.MealType))!
            .IsNullable.Should().BeFalse();
        occurrence.GetForeignKeys()
            .Single(key => key.PrincipalEntityType.ClrType == typeof(MealPlanDay))
            .Properties.Select(property => property.Name)
            .Should().Equal(
                nameof(MealPlanRecipeOccurrence.DayId),
                nameof(MealPlanRecipeOccurrence.OwnerUserId));
        occurrence.GetForeignKeys()
            .Should().NotContain(key => key.PrincipalEntityType.ClrType == typeof(Recipe));

        var groceryAddition = _db.Model.FindEntityType(typeof(GroceryRecipeAddition))!;
        groceryAddition.FindProperty(nameof(GroceryRecipeAddition.MealPlanRecipeOccurrenceId))!
            .IsNullable.Should().BeTrue();
        groceryAddition.GetIndexes()
            .Single(index => index.GetDatabaseName() == "IX_GroceryRecipeAdditions_Owner_PlannerOccurrence")
            .GetFilter().Should().Be("\"MealPlanRecipeOccurrenceId\" IS NOT NULL");
    }

    [Fact]
    public void Preference_and_day_use_database_row_versions()
    {
        foreach (var type in new[] { typeof(MealPlannerPreference), typeof(MealPlanDay) })
        {
            var entity = _db.Model.FindEntityType(type)!;
            entity.FindProperty("Version")!.IsConcurrencyToken.Should().BeTrue();
        }
    }
}
