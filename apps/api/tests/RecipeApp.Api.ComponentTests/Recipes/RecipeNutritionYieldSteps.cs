using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Infrastructure.Persistence;
using Reqnroll;

namespace RecipeApp.Api.ComponentTests.Recipes;

[Binding]
public sealed class RecipeNutritionYieldSteps(ApiAuthContext context)
{
    [Given("the recipe serving text is {string}")]
    public async Task SetServingTextAsync(string text)
    {
        await using var scope = context.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recipe = await FindRecipeAsync(database);
        recipe.ServingsText = text;
        await database.SaveChangesAsync();
    }

    [Then("nutrition uses the recipe serving count {decimal} with per-serving energy {decimal}")]
    public async Task AssertAutomaticYieldAsync(decimal yield, decimal energy)
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var settings = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        var body = settings.RootElement;
        body.GetProperty("yieldServings").GetDecimal().Should().Be(yield);
        body.GetProperty("energyPerServingKcal").GetDecimal().Should().Be(energy);
        body.GetProperty("usesRecipeServings").GetBoolean().Should().BeTrue();
        body.GetProperty("hasStaleYield").GetBoolean().Should().BeFalse();
    }

    [Then("no separate nutrition yield has been saved")]
    public async Task AssertNoSavedYieldAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recipe = await FindRecipeAsync(database);
        (await database.RecipeNutritionSettings.AnyAsync(setting => setting.RecipeId == recipe.Id))
            .Should().BeFalse();
        recipe.ServingsText.Should().Be("4");
    }

    private async Task<Recipe> FindRecipeAsync(AppDbContext database)
    {
        var owner = await database.Users.SingleAsync(user =>
            user.Email == context.Email.Trim().ToLowerInvariant());
        return await database.Recipes.SingleAsync(recipe =>
            recipe.OwnerUserId == owner.Id && recipe.Name == "Nutrition Recipe");
    }
}
