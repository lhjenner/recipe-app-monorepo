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
public sealed class RecipeWriteSteps(ApiAuthContext context)
{
    private readonly List<Guid> _createdIds = [];
    private Guid _recipeId;
    private Guid _ingredientId;
    private Guid _stepId;
    private Guid _itemId;
    private uint _version;

    [When("I create a Recipe with only a valid name")]
    public async Task CreateNameOnlyAsync()
    {
        context.Response = await context.Client.PostAsJsonAsync("/api/recipes", new
        {
            name = "Tomato Soup",
            tags = Array.Empty<object>(),
            steps = Array.Empty<object>()
        });
        await CaptureCreateAsync();
    }

    [When("I create a Recipe with a blank name")]
    public async Task CreateBlankAsync() =>
        context.Response = await context.Client.PostAsJsonAsync("/api/recipes", new
        {
            name = "   ",
            tags = Array.Empty<object>(),
            steps = Array.Empty<object>()
        });

    [When("I create two Recipes with the same name")]
    public async Task CreateDuplicatesAsync()
    {
        for (var index = 0; index < 2; index++)
        {
            using var response = await context.Client.PostAsJsonAsync("/api/recipes", new
            {
                name = "Shared Name",
                tags = Array.Empty<object>(),
                steps = Array.Empty<object>()
            });
            response.StatusCode.Should().Be(HttpStatusCode.Created);
            await CaptureCreatedIdAsync(response);
        }
    }

    [Given("the user owns an Ingredient and an empty Recipe")]
    public async Task SeedIngredientAndRecipeAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = await db.Users.SingleAsync(user => user.Email == context.Email.Trim().ToLowerInvariant());
        var ingredient = new Ingredient
        {
            Id = Guid.CreateVersion7(),
            OwnerUserId = owner.Id,
            Name = "Tomato",
            NormalizedName = "tomato",
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        var recipe = RecipePersistenceTestData.CreateRecipe(owner.Id, null);
        db.AddRange(ingredient, recipe);
        await db.SaveChangesAsync();
        _ingredientId = ingredient.Id;
        _recipeId = recipe.Id;
        _version = recipe.Version;
    }

    [When("I update the Recipe with a stable Step and Ingredient Item")]
    public async Task UpdateStableAggregateAsync()
    {
        context.Response = await context.Client.PutAsJsonAsync($"/api/recipes/{_recipeId}", new
        {
            name = "Tomato Soup",
            version = _version,
            tags = Array.Empty<object>(),
            steps = new[]
            {
                new
                {
                    id = (Guid?)null,
                    position = 0,
                    instructions = "Chop",
                    items = new[]
                    {
                        new
                        {
                            id = (Guid?)null,
                            position = 0,
                            kind = "ingredient",
                            ingredientId = (Guid?)_ingredientId,
                            text = "Tomato",
                            quantityText = "2",
                            unitText = "g",
                            notesText = "diced"
                        }
                    }
                }
            }
        });
        if (context.Response.StatusCode == HttpStatusCode.OK)
        {
            using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
            _version = document.RootElement.GetProperty("version").GetUInt32();
            _stepId = document.RootElement.GetProperty("steps").EnumerateArray().Single().GetProperty("id").GetGuid();
            _itemId = document.RootElement.GetProperty("steps").EnumerateArray().Single()
                .GetProperty("items").EnumerateArray().Single().GetProperty("id").GetGuid();
        }
    }

    [When("I update the saved Recipe with a stale version")]
    public async Task UpdateStaleAsync()
    {
        context.Response = await context.Client.PutAsJsonAsync($"/api/recipes/{_recipeId}", new
        {
            name = "Stale Name",
            version = _version - 1,
            tags = Array.Empty<object>(),
            steps = Array.Empty<object>()
        });
    }

    [Then("the create response is {int} with no steps")]
    public async Task AssertCreateStatusAsync(int status)
    {
        context.Response!.StatusCode.Should().Be((HttpStatusCode)status);
        using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        document.RootElement.GetProperty("steps").GetArrayLength().Should().Be(0);
    }

    [Then("the create response is 201")]
    public void AssertCreated() =>
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);

    [Then("the create response is 400")]
    public void AssertBadRequest() =>
        context.Response!.StatusCode.Should().Be(HttpStatusCode.BadRequest);

    [Then("the update response is {int}")]
    public void AssertUpdateStatus(int status) =>
        context.Response!.StatusCode.Should().Be((HttpStatusCode)status);

    [Then("the saved Recipe has a server date, null legacy identity, and an active detail location")]
    public async Task AssertCreatedRecipeAsync()
    {
        using var document = JsonDocument.Parse(await context.Response!.Content.ReadAsStringAsync());
        var root = document.RootElement;
        root.GetProperty("dateAddedAtUtc").GetDateTime().Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));
        root.TryGetProperty("legacyId", out _).Should().BeFalse();
        root.GetProperty("id").GetGuid().Should().NotBeEmpty();
        _recipeId = root.GetProperty("id").GetGuid();
        context.Response.Headers.Location!.PathAndQuery.Should().Be($"/api/recipes/{_recipeId}");

        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var saved = await db.Recipes.SingleAsync(recipe => recipe.Id == _recipeId);
        saved.LegacyId.Should().BeNull();
        saved.IsArchived.Should().BeFalse();
    }

    [Then("no Recipe is persisted")]
    public async Task AssertNoRecipeAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var count = await db.Recipes.CountAsync();
        count.Should().Be(0);
    }

    [Then("both create responses are 201")]
    public void AssertBothCreated() =>
        _createdIds.Should().HaveCount(2);

    [Then("the saved Recipes have distinct IDs")]
    public void AssertDistinctIds() =>
        _createdIds.Distinct().Should().HaveCount(2);

    [Then("the saved Step and Item IDs remain stable after reloading")]
    public async Task AssertStableIdsAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recipe = await db.Recipes
            .Include(row => row.Steps).ThenInclude(step => step.Items)
            .SingleAsync(row => row.Id == _recipeId);
        recipe.Steps.Should().ContainSingle();
        recipe.Steps.Single().Id.Should().Be(_stepId);
        recipe.Steps.Single().Items.Should().ContainSingle();
        recipe.Steps.Single().Items.Single().Id.Should().Be(_itemId);
    }

    private async Task CaptureCreateAsync()
    {
        if (context.Response!.StatusCode != HttpStatusCode.Created)
            return;
        using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        var id = document.RootElement.GetProperty("id").GetGuid();
        _recipeId = id;
        _createdIds.Add(id);
    }

    private async Task CaptureCreatedIdAsync(HttpResponseMessage response)
    {
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        _createdIds.Add(document.RootElement.GetProperty("id").GetGuid());
    }
}
