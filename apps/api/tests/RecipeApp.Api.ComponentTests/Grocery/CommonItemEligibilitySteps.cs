using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Grocery;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Grocery;

[Binding]
public sealed class CommonItemEligibilitySteps(ApiAuthContext context)
{
    [When("the linked Ingredient becomes excluded from Grocery")]
    public async Task ExcludeIngredientAsync()
    {
        var owner = await context.FindUserAsync(context.Email);
        owner.Should().NotBeNull();
        await using var scope = context.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ingredient = await database.Ingredients.SingleAsync(
            item => item.OwnerUserId == owner!.Id && item.NormalizedName == "rolled oats");
        ingredient.ExcludeFromGroceryList = true;
        await database.SaveChangesAsync();
    }

    [When("I promote that linked Common item")]
    public async Task PromoteLinkedItemAsync()
    {
        using var response = await context.Client.GetAsync("/api/grocery-list/common-items");
        var items = await response.Content.ReadFromJsonAsync<GrocerySavedItemResponse[]>();
        items.Should().ContainSingle();
        var saved = items![0];
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            "/api/grocery-list/common-items/add",
            new GroceryCommonItemsAddCommand(Guid.CreateVersion7(), 0,
                [new GrocerySavedItemSelection(saved.Id, saved.Version)], [], []));
    }

    [Then("the ineligible Common promotion is rejected without changing either collection")]
    public async Task AssertIneligiblePromotionAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var problem = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        problem.RootElement.GetProperty("errors").ToString().Should().Contain("excluded");
        using var common = await context.Client.GetAsync("/api/grocery-list/common-items");
        var items = await common.Content.ReadFromJsonAsync<GrocerySavedItemResponse[]>();
        items.Should().ContainSingle(item => item.IngredientId != null);
        using var listResponse = await context.Client.GetAsync("/api/grocery-list");
        using var list = JsonDocument.Parse(await listResponse.Content.ReadAsStringAsync());
        list.RootElement.GetProperty("items").GetArrayLength().Should().Be(0);
    }
}
