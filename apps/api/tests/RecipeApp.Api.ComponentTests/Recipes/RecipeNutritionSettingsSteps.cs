using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.Auth;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Recipes;

[Binding]
public sealed class RecipeNutritionSettingsSteps(ApiAuthContext context)
{
    private Guid _recipeId;
    private Guid _eggLineId;
    private Guid _optionalLineId;

    [Given("the user owns a recipe with an optional unresolved Ingredient")]
    public async Task SeedRecipeAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = await CurrentOwnerAsync(db);
        var egg = CreateIngredient(owner.Id, "Egg", 100, 50, 1, "egg");
        var basil = CreateIngredient(owner.Id, "Basil", 200, null, null, null);
        var recipe = CreateRecipe(owner.Id, "Nutrition Recipe", "4-6");
        var step = new RecipeStep
        {
            RecipeId = recipe.Id,
            OwnerUserId = owner.Id,
            Position = 0,
            Instructions = "Prepare."
        };
        var eggLine = CreateLine(recipe, step, egg, "2", "eggs", "Eggs", 0);
        var optionalLine = CreateLine(recipe, step, basil, "1", "bunch", "Basil (optional)", 1);
        step.Items.Add(eggLine);
        step.Items.Add(optionalLine);
        recipe.Steps.Add(step);
        db.AddRange(egg, basil, recipe);
        await db.SaveChangesAsync();
        _recipeId = recipe.Id;
        _eggLineId = eggLine.Id;
        _optionalLineId = optionalLine.Id;
    }

    [Given("another user owns a recipe")]
    public async Task SeedOtherOwnersRecipeAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = RecipePersistenceTestData.CreateUser("nutrition-other-owner");
        var recipe = CreateRecipe(owner.Id, "Private nutrition recipe", "1");
        db.AddRange(owner, recipe);
        await db.SaveChangesAsync();
        _recipeId = recipe.Id;
    }

    [When("I request nutrition settings for that recipe")]
    public async Task RequestNutritionSettingsAsync() =>
        context.Response = await context.Client.GetAsync(
            $"/api/recipes/{_recipeId}/nutrition-settings");

    [When("I confirm the yield and explicitly exclude the optional line")]
    public async Task ConfirmYieldAndExcludeLineAsync()
    {
        using var settings = await ReadResponseAsync();
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/recipes/{_recipeId}/nutrition-settings",
            CreateUpdateRequest(settings.RootElement, 4,
            [
                new
                {
                    recipeStepItemId = _optionalLineId,
                    quantityText = (string?)null,
                    unitText = (string?)null,
                    grams = (decimal?)null,
                    isIncluded = (bool?)false,
                    reason = "The test preparation omits fresh basil."
                }
            ]));
    }

    [When("I save an explicit line resolution and change its source quantity")]
    public async Task SaveLineResolutionAndChangeSourceAsync()
    {
        context.Response = await context.Client.GetAsync(
            $"/api/recipes/{_recipeId}/nutrition-settings");
        using var settings = await ReadResponseAsync();
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/recipes/{_recipeId}/nutrition-settings",
            CreateUpdateRequest(settings.RootElement, 4,
            [
                new
                {
                    recipeStepItemId = _eggLineId,
                    quantityText = (string?)null,
                    unitText = (string?)null,
                    grams = (decimal?)25,
                    isIncluded = (bool?)true,
                    reason = "Confirmed test portion."
                },
                new
                {
                    recipeStepItemId = _optionalLineId,
                    quantityText = (string?)null,
                    unitText = (string?)null,
                    grams = (decimal?)null,
                    isIncluded = (bool?)false,
                    reason = "The test preparation omits fresh basil."
                }
            ]));
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);

        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var egg = await db.RecipeStepItems.SingleAsync(item => item.Id == _eggLineId);
        egg.QuantityText = "3";
        await db.SaveChangesAsync();
        context.Response = await context.Client.GetAsync(
            $"/api/recipes/{_recipeId}/nutrition-settings");
    }

    [When("I request nutrition settings for the other user's recipe")]
    public async Task RequestOtherOwnersSettingsAsync() =>
        context.Response = await context.Client.GetAsync(
            $"/api/recipes/{_recipeId}/nutrition-settings");

    [When("I request nutrition settings without signing in")]
    public async Task RequestUnauthenticatedSettingsAsync() =>
        context.Response = await context.Client.GetAsync(
            $"/api/recipes/{Guid.CreateVersion7()}/nutrition-settings");

    [Then("the nutrition settings show preserved source and a partial line subtotal")]
    public async Task AssertInitialPartialSettingsAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var settings = await ReadResponseAsync();
        var body = settings.RootElement;
        body.GetProperty("servingsText").GetString().Should().Be("4-6");
        body.GetProperty("yieldServings").ValueKind.Should().Be(JsonValueKind.Null);
        body.GetProperty("lineCompleteness").GetString().Should().Be("partial");
        body.GetProperty("completeness").GetString().Should().Be("unknown");
        body.GetProperty("totalEnergyKcal").GetDecimal().Should().Be(100m);
        body.GetProperty("energyPerServingKcal").ValueKind.Should().Be(JsonValueKind.Null);
        body.GetProperty("lines").GetArrayLength().Should().Be(2);
    }

    [Then("the saved nutrition settings show a complete per-serving calculation")]
    public async Task AssertSavedCompleteSettingsAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var settings = await ReadResponseAsync();
        var body = settings.RootElement;
        body.GetProperty("servingsText").GetString().Should().Be("4-6");
        body.GetProperty("yieldServings").GetDecimal().Should().Be(4m);
        body.GetProperty("lineCompleteness").GetString().Should().Be("complete");
        body.GetProperty("completeness").GetString().Should().Be("complete");
        body.GetProperty("totalEnergyKcal").GetDecimal().Should().Be(100m);
        body.GetProperty("energyPerServingKcal").GetDecimal().Should().Be(25m);
        body.GetProperty("energyPerServingKj").GetDecimal().Should().Be(104.6m);

        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recipe = await db.Recipes.SingleAsync(item => item.Id == _recipeId);
        recipe.ServingsText.Should().Be("4-6");
    }

    [Then("the nutrition settings identify the stale resolution and use the new source quantity")]
    public async Task AssertStaleResolutionAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var settings = await ReadResponseAsync();
        var body = settings.RootElement;
        var eggLine = body.GetProperty("lines").EnumerateArray()
            .Single(line => line.GetProperty("recipeStepItemId").GetGuid() == _eggLineId);
        eggLine.GetProperty("hasStaleResolution").GetBoolean().Should().BeTrue();
        eggLine.GetProperty("sourceQuantityText").GetString().Should().Be("3");
        eggLine.GetProperty("grams").GetDecimal().Should().Be(150m);
        eggLine.GetProperty("energyKcal").GetDecimal().Should().Be(150m);
        body.GetProperty("energyPerServingKcal").GetDecimal().Should().Be(37.5m);
    }

    [Then("the nutrition settings response is not found")]
    public void AssertNutritionSettingsNotFound() =>
        context.Response!.StatusCode.Should().Be(HttpStatusCode.NotFound);

    [Then("the nutrition settings response is unauthorized")]
    public void AssertNutritionSettingsUnauthorized() =>
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

    private async Task<JsonDocument> ReadResponseAsync() =>
        JsonDocument.Parse(await context.Response!.Content.ReadAsStringAsync());

    private static object CreateUpdateRequest(
        JsonElement current,
        decimal yield,
        object[] lines) =>
        new
        {
            recipeVersion = current.GetProperty("recipeVersion").GetUInt32(),
            sourceFingerprint = current.GetProperty("sourceFingerprint").GetString(),
            settingsVersion = current.GetProperty("settingsVersion").GetUInt32(),
            yieldServings = yield,
            lines
        };

    private async Task<User> CurrentOwnerAsync(AppDbContext db) =>
        await db.Users.AsNoTracking().SingleAsync(user =>
            user.Email == context.Email.Trim().ToLowerInvariant());

    private static Ingredient CreateIngredient(
        Guid ownerId,
        string name,
        decimal energyKcal,
        decimal? recommendedServingGrams,
        decimal? countPerServing,
        string? countUnit) =>
        new()
        {
            Id = Guid.CreateVersion7(),
            OwnerUserId = ownerId,
            Name = name,
            NormalizedName = name.ToLowerInvariant(),
            Nutrition = new NutritionPer100g { EnergyKcal = energyKcal },
            RecommendedServingGrams = recommendedServingGrams,
            CountPerServing = countPerServing,
            CountUnit = countUnit,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };

    private static Recipe CreateRecipe(Guid ownerId, string name, string? servingsText) =>
        new()
        {
            OwnerUserId = ownerId,
            Name = name,
            NormalizedName = name.ToLowerInvariant(),
            ServingsText = servingsText,
            IsArchived = false,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };

    private static RecipeStepItem CreateLine(
        Recipe recipe,
        RecipeStep step,
        Ingredient ingredient,
        string quantity,
        string unit,
        string text,
        int position) =>
        new()
        {
            RecipeStepId = step.Id,
            OwnerUserId = recipe.OwnerUserId,
            Position = position,
            Kind = RecipeStepItemKind.Ingredient,
            IngredientId = ingredient.Id,
            Ingredient = ingredient,
            Text = text,
            QuantityText = quantity,
            UnitText = unit
        };
}
