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
public sealed class RecipeFavouriteSteps(ApiAuthContext context)
{
    private Guid _recipeId;
    private uint _version;
    private readonly List<HttpStatusCode> _inaccessibleStatuses = [];

    [When("I submit a favourite request without signing in")]
    public async Task SubmitUnauthenticatedAsync() =>
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/recipes/{Guid.CreateVersion7()}/favourite",
            new { isFavourite = true, version = 1 });

    [When("I capture the favourite version of {string}")]
    public async Task CaptureVersionAsync(string name)
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var email = context.Email.Trim().ToLowerInvariant();
        var recipe = await db.Recipes.AsNoTracking().SingleAsync(recipe =>
            recipe.Name == name && db.Users.Any(user =>
                user.Id == recipe.OwnerUserId && user.Email == email));
        _recipeId = recipe.Id;
        _version = recipe.Version;
    }

    [When("I favourite the recipe {string}")]
    public async Task FavouriteAsync(string name)
    {
        await CaptureVersionAsync(name);
        await SubmitCapturedVersionAsync();
    }

    [When("I submit the captured favourite version")]
    public async Task SubmitCapturedVersionAsync() =>
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/recipes/{_recipeId}/favourite",
            new { isFavourite = true, version = _version });

    [When("the favourite recipe is changed concurrently")]
    public async Task ChangeConcurrentlyAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recipe = await db.Recipes.SingleAsync(item => item.Id == _recipeId);
        recipe.SourceText = "Changed elsewhere";
        await db.SaveChangesAsync();
    }

    [When("the favourite recipe is archived and restored")]
    public async Task ArchiveAndRestoreAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var recipe = await db.Recipes.SingleAsync(item => item.Id == _recipeId);
        recipe.SetArchived(true);
        await db.SaveChangesAsync();
        db.ChangeTracker.Clear();
        recipe = await db.Recipes.SingleAsync(item => item.Id == _recipeId);
        recipe.IsArchived.Should().BeTrue();
        recipe.IsFavourite.Should().BeFalse();
        recipe.SetArchived(false);
        await db.SaveChangesAsync();
    }

    [When("I request favourites matching {string} from {string} with tags {string}")]
    public async Task RequestFilteredAsync(string search, string source, string tags) =>
        context.Response = await context.Client.GetAsync(
            $"/api/recipes?favouritesOnly=true&search={Uri.EscapeDataString(search)}"
            + $"&source={Uri.EscapeDataString(source)}"
            + string.Concat(tags.Split(',').Select(tag => $"&tags={Uri.EscapeDataString(tag)}")));

    [When("I request the favourite recipe detail")]
    public async Task RequestDetailAsync() =>
        context.Response = await context.Client.GetAsync($"/api/recipes/{_recipeId}");

    [When("I attempt to favourite inaccessible recipes")]
    public async Task FavouriteInaccessibleAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ids = await db.Recipes.AsNoTracking()
            .Where(item => item.Name == "Other Recipe" || item.Name == "Archived Recipe")
            .Select(item => new { item.Id, item.Version })
            .ToArrayAsync();
        ids.Should().HaveCount(2);
        foreach (var item in ids)
        {
            using var response = await context.Client.PutAsJsonAsync(
                $"/api/recipes/{item.Id}/favourite",
                new { isFavourite = true, version = item.Version });
            _inaccessibleStatuses.Add(response.StatusCode);
        }
    }

    [When("I submit a favourite request without a favourite value for {string}")]
    public async Task SubmitIncompleteAsync(string name)
    {
        await CaptureVersionAsync(name);
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/recipes/{_recipeId}/favourite", new { version = _version });
    }

    [When("I submit a favourite request without a version for {string}")]
    public async Task SubmitWithoutVersionAsync(string name)
    {
        await CaptureVersionAsync(name);
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/recipes/{_recipeId}/favourite", new { isFavourite = true });
    }

    [Then("the favourite response is successful")]
    public void AssertSuccess() => context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);

    [Then("the favourite response is a conflict")]
    public async Task AssertConflictAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Conflict);
        using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        document.RootElement.GetProperty("status").GetInt32().Should().Be(409);
    }

    [Then("the favourite recipe remains unfavourited")]
    public async Task AssertUnfavouritedAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Recipes.AsNoTracking().SingleAsync(item => item.Id == _recipeId))
            .IsFavourite.Should().BeFalse();
    }

    [Then("the favourite recipe detail has favourite state true")]
    public async Task AssertDetailAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var document = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        document.RootElement.GetProperty("isFavourite").GetBoolean().Should().BeTrue();
    }

    [Then("all inaccessible favourite requests are not found")]
    public void AssertNotFound() =>
        _inaccessibleStatuses.Should().OnlyContain(status => status == HttpStatusCode.NotFound);
}
