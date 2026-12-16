using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Recipes;

[Binding]
public sealed class RecipeAuthoringOptionsSteps(ApiAuthContext context)
{
    [Given("recipes with repeated, archived, blank and other-owner sources exist")]
    public async Task SeedSourcesAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = await db.Users.SingleAsync(user => user.Email == context.Email.Trim().ToLowerInvariant());
        var other = RecipePersistenceTestData.CreateUser("source-other");
        var first = RecipePersistenceTestData.CreateRecipe(owner.Id, null);
        first.SourceText = "Family Cookbook";
        var duplicate = RecipePersistenceTestData.CreateRecipe(owner.Id, null);
        duplicate.SourceText = "Family Cookbook";
        var archived = RecipePersistenceTestData.CreateRecipe(owner.Id, null);
        archived.SourceText = "Old Magazine";
        archived.IsArchived = true;
        var blank = RecipePersistenceTestData.CreateRecipe(owner.Id, null);
        blank.SourceText = "  ";
        var privateRecipe = RecipePersistenceTestData.CreateRecipe(other.Id, null);
        privateRecipe.SourceText = "Other User";
        db.AddRange(other, first, duplicate, archived, blank, privateRecipe);
        await db.SaveChangesAsync();
    }

    [When("I request recipe authoring options")]
    public async Task RequestOptionsAsync() =>
        context.Response = await context.Client.GetAsync("/api/recipes/authoring-options");

    [Given("the user creates a recipe with a new source")]
    public async Task CreateRecipeAsync()
    {
        using var response = await context.Client.PostAsJsonAsync("/api/recipes", new
        {
            name = "Soup",
            sourceText = "My new cookbook",
            tags = Array.Empty<object>(),
            steps = Array.Empty<object>()
        });
        response.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Then("the source suggestions include only distinct nonblank sources owned by the user")]
    public async Task AssertSourcesAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var body = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        body.RootElement.GetProperty("sources").EnumerateArray()
            .Select(value => value.GetString())
            .Should().Equal("Family Cookbook", "Old Magazine");
    }

    [Then("the source suggestions include the newly saved source")]
    public async Task AssertNewSourceAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var body = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        body.RootElement.GetProperty("sources").EnumerateArray()
            .Select(value => value.GetString())
            .Should().Contain("My new cookbook");
    }
}
