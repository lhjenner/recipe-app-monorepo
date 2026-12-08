using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.Diary;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Diary;

public sealed partial class RecordedMealEditSteps
{
    [Then("quantity corrections use captured nutrition and description edits retain their energy")]
    public async Task CorrectsHistoricalAmounts()
    {
        await using (var scope = context.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ingredient = await db.Ingredients.SingleAsync(item => item.Id == _ingredientId);
            ingredient.Nutrition!.EnergyKcal = 900;
            ingredient.ArchivedAtUtc = DateTime.UtcNow;
            (await db.Recipes.SingleAsync(item => item.Id == _recipeId)).IsArchived = true;
            await db.SaveChangesAsync();
        }
        var updates = _meal.Entries.Select(entry => (object)new
        {
            id = (Guid?)entry.Id,
            entry = Write(entry) with
            {
                RequestedAmountJson = entry.Kind == DiaryEntryKind.Ingredient
                    ? """{"basis":"grams","grams":100}"""
                    : entry.Kind == DiaryEntryKind.Recipe ? """{"servings":2}""" : entry.RequestedAmountJson,
                DisplayDescription = entry.DisplayDescription == "Drink" ? "Renamed Drink" : entry.DisplayDescription
            }
        }).ToArray();
        using var response = await context.Client.PutAsJsonAsync($"/api/diary-meals/{_meal.Id}", Body(updates));
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var edited = (await response.Content.ReadFromJsonAsync<DiaryMealResponse>(JsonOptions))!;
        using var calories = JsonDocument.Parse(edited.Entries.Single(entry => entry.Kind == DiaryEntryKind.Ingredient).EnergySnapshotJson!);
        calories.RootElement.GetProperty("kcal").GetDecimal().Should().Be(100);
        var recipe = edited.Entries.Single(entry => entry.Kind == DiaryEntryKind.Recipe);
        recipe.EnergySnapshotJson.Should().BeNull();
        recipe.Completeness.Should().Be("Unknown");
        recipe.RequestedAmountJson.Should().Contain("\"servings\":2");
        var originalDrink = _meal.Entries.Single(entry => entry.DisplayDescription == "Drink");
        var drink = edited.Entries.Single(entry => entry.Id == originalDrink.Id);
        drink.DisplayDescription.Should().Be("Renamed Drink");
        drink.EnergySnapshotJson.Should().Be(originalDrink.EnergySnapshotJson);
        drink.CalculationSnapshotJson.Should().Be(originalDrink.CalculationSnapshotJson);
    }
}
