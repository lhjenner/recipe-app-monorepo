using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.ComponentTests.Recipes;
using RecipeApp.Api.Grocery;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Grocery;

[Binding]
public sealed class CommonItemManagementSteps(ApiAuthContext context)
{
    private Guid _savedItemId;
    private Guid _otherItemId;
    private Guid _ingredientId;
    private uint _savedItemVersion;

    [When("I update the saved Common quantity to {int}")]
    public async Task UpdateSavedQuantityAsync(int quantity)
    {
        using (var commonItems = await ReadCommonItemsAsync())
        {
            var item = commonItems.RootElement.EnumerateArray().Single();
            _savedItemId = item.GetProperty("id").GetGuid();
            _savedItemVersion = item.GetProperty("version").GetUInt32();
        }

        context.Response?.Dispose();
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/grocery-list/common-items/{_savedItemId}",
            new GrocerySavedItemQuantityRequest(Guid.CreateVersion7(), _savedItemVersion, quantity));
        context.Response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        _savedItemVersion = response.RootElement.GetProperty("version").GetUInt32();
    }

    [Then("the saved Common quantity is {int}")]
    public async Task AssertSavedQuantityAsync(int quantity)
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var response = await ReadCommonItemsAsync();
        response.RootElement.EnumerateArray().Single()
            .GetProperty("quantity").GetInt32().Should().Be(quantity);
    }

    [When("I delete the saved Common item")]
    public async Task DeleteSavedCommonItemAsync()
    {
        context.Response?.Dispose();
        using var request = new HttpRequestMessage(
            HttpMethod.Delete,
            $"/api/grocery-list/common-items/{_savedItemId}");
        request.Headers.Add("X-Command-Id", Guid.CreateVersion7().ToString());
        request.Headers.Add("X-Expected-Item-Version", _savedItemVersion.ToString());
        context.Response = await context.Client.SendAsync(request);
    }

    [Then("the Common entry is deleted without changing grocery demand")]
    public async Task AssertDeleteDoesNotCancelDemandAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.NoContent);
        using var commonItems = await ReadCommonItemsAsync();
        commonItems.RootElement.GetArrayLength().Should().Be(0);
        using var listResponse = await context.Client.GetAsync("/api/grocery-list");
        using var list = JsonDocument.Parse(await listResponse.Content.ReadAsStringAsync());
        list.RootElement.GetProperty("items").GetArrayLength().Should().Be(1);
        list.RootElement.GetProperty("items")[0]
            .GetProperty("outstandingPurchaseQuantity").GetDecimal().Should().Be(1);
    }

    [Given("another owner has a Common item named {string}")]
    public async Task SeedOtherOwnersCommonItemAsync(string name)
    {
        var currentOwner = await context.FindUserAsync(context.Email);
        currentOwner.Should().NotBeNull();
        await using var scope = context.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var otherOwner = RecipePersistenceTestData.CreateUser("common-other-owner");
        var normalizedName = name.Trim().ToLowerInvariant();
        database.Users.Add(otherOwner);
        var item = new GrocerySavedItem
        {
            OwnerUserId = otherOwner.Id,
            Kind = GrocerySavedItemKind.Common,
            NameSnapshot = name,
            NormalizedName = normalizedName,
            Quantity = 1,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        database.GrocerySavedItems.Add(item);
        await database.SaveChangesAsync();
        _otherItemId = item.Id;
    }

    [Then("the other owner's Common item is not returned")]
    public async Task AssertOtherOwnersItemHiddenAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        response.RootElement.GetArrayLength().Should().Be(0);
    }

    [When("I delete the other owner's Common item")]
    public async Task DeleteOtherOwnersCommonItemAsync()
    {
        context.Response?.Dispose();
        using var request = new HttpRequestMessage(
            HttpMethod.Delete,
            $"/api/grocery-list/common-items/{_otherItemId}");
        request.Headers.Add("X-Command-Id", Guid.CreateVersion7().ToString());
        request.Headers.Add("X-Expected-Item-Version", "0");
        context.Response = await context.Client.SendAsync(request);
    }

    [Then("the Common item request is not found")]
    public void AssertCommonItemNotFound() =>
        context.Response!.StatusCode.Should().Be(HttpStatusCode.NotFound);

    [Given("the owner has an active eligible Ingredient named {string}")]
    public async Task SeedEligibleIngredientAsync(string name)
    {
        var owner = await context.FindUserAsync(context.Email);
        owner.Should().NotBeNull();
        await using var scope = context.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ingredient = new Ingredient
        {
            Id = Guid.CreateVersion7(),
            OwnerUserId = owner!.Id,
            Name = name,
            NormalizedName = name.Trim().ToLowerInvariant(),
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        database.Ingredients.Add(ingredient);
        await database.SaveChangesAsync();
        _ingredientId = ingredient.Id;
    }

    [When("I save Common item {string} linked to that Ingredient")]
    public async Task SaveLinkedCommonItemAsync(string name)
    {
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            "/api/grocery-list/common-items",
            new GrocerySavedItemCreateRequest(Guid.CreateVersion7(), name, IngredientId: _ingredientId));
        if (context.Response.StatusCode == HttpStatusCode.Created)
        {
            using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
            _savedItemId = response.RootElement.GetProperty("id").GetGuid();
        }
    }

    [Then("the Common item retains the selected Ingredient identity")]
    public async Task AssertLinkedCommonItemAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);
        using var response = await ReadCommonItemsAsync();
        var item = response.RootElement.EnumerateArray().Single();
        item.GetProperty("id").GetGuid().Should().Be(_savedItemId);
        item.GetProperty("ingredientId").GetGuid().Should().Be(_ingredientId);
    }

    private async Task<JsonDocument> ReadCommonItemsAsync()
    {
        using var response = await context.Client.GetAsync("/api/grocery-list/common-items");
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
    }

}
