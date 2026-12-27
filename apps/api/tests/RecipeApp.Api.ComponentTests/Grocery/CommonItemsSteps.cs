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
public sealed class CommonItemsSteps(ApiAuthContext context)
{
    private readonly List<GrocerySavedItemSelection> _commonItems = [];
    private CommonItemsAddCommand? _promotion;
    private GroceryDuplicateReview[] _reviews = [];
    private decimal _commonQuantity;

    [When("I request Common Items")]
    public Task RequestCommonItemsAsync() => SendAsync(
        () => context.Client.GetAsync("/api/grocery-list/common-items"));

    [Then("Common Items are empty and the grocery list has not been created")]
    public async Task AssertEmptyCommonItemsAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        response.RootElement.GetArrayLength().Should().Be(0);
        var owner = await context.FindUserAsync(context.Email);
        owner.Should().NotBeNull();
        await using var scope = context.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await database.GroceryLists.CountAsync(item => item.OwnerUserId == owner!.Id)).Should().Be(0);
    }

    [When("I save Common item {string} with quantity {int}")]
    public async Task SaveCommonItemAsync(string name, int quantity)
    {
        _commonQuantity = quantity;
        await SendAsync(() => context.Client.PostAsJsonAsync(
            "/api/grocery-list/common-items",
            new
            {
                commandId = Guid.CreateVersion7(),
                name,
                quantity,
                ingredientId = (Guid?)null
            }));
        if (context.Response!.StatusCode == HttpStatusCode.Created)
        {
            using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
            _commonItems.Add(new GrocerySavedItemSelection(
                response.RootElement.GetProperty("id").GetGuid(),
                response.RootElement.GetProperty("version").GetUInt32()));
        }
    }

    [Then("the Common item is created with the selected identity and quantity")]
    public async Task AssertCommonItemCreatedAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);
        using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        response.RootElement.GetProperty("ingredientId").ValueKind.Should().Be(JsonValueKind.Null);
        response.RootElement.GetProperty("quantity").GetInt32().Should().Be((int)_commonQuantity);
        response.RootElement.GetProperty("name").GetString().Should().Be("Pinto beans");
    }

    [When("the API restarts")]
    public async Task RestartApiAsync()
    {
        await context.RestartApiAsync();
        await RequestCommonItemsAsync();
    }

    [Then("the saved Common item is returned after restart")]
    public async Task AssertCommonItemSurvivedRestartAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        var item = response.RootElement.EnumerateArray()
            .Single(entry => entry.GetProperty("id").GetGuid() == _commonItems[0].Id);
        item.GetProperty("name").GetString().Should().Be("Pinto beans");
        item.GetProperty("quantity").GetInt32().Should().Be(3);
    }

    [Then("the Common item duplicate is rejected without adding another entry")]
    public async Task AssertDuplicateCommonItemAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Conflict);
        await RequestCommonItemsAsync();
        using var response = JsonDocument.Parse(await context.Response!.Content.ReadAsStringAsync());
        response.RootElement.GetArrayLength().Should().Be(1);
    }

    [When("I add an outstanding manual grocery item named {string} with quantity {int}")]
    public async Task AddManualGroceryItemAsync(string name, int quantity)
    {
        using var listResponse = await context.Client.GetAsync("/api/grocery-list");
        listResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        using var list = JsonDocument.Parse(await listResponse.Content.ReadAsStringAsync());
        var command = new GroceryManualEntryCommand(
            Guid.CreateVersion7(),
            list.RootElement.GetProperty("version").GetUInt32(),
            [new GroceryManualEntryRequest(name, null, quantity, "item")],
            []);
        await SendAsync(() => context.Client.PostAsJsonAsync("/api/grocery-list/items", command));
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [When("I promote the saved Common item")]
    public async Task PromoteCommonItemAsync()
    {
        var listVersion = await GetListVersionAsync();
        _promotion = new CommonItemsAddCommand(
            Guid.CreateVersion7(),
            listVersion,
            [_commonItems[^1]],
            [],
            []);
        await SendPromotionAsync(_promotion);
    }

    [Then("the Common promotion requests a duplicate review without changing grocery demand")]
    public async Task AssertPromotionDuplicateReviewAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Conflict);
        using var problem = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        _reviews = JsonSerializer.Deserialize<GroceryDuplicateReview[]>(
            problem.RootElement.GetProperty("duplicateReviews").GetRawText(),
            new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        _reviews.Should().ContainSingle(review =>
            review.ExistingQuantity == 1
            && review.Increment == _commonQuantity
            && review.ResultingQuantity == 1 + _commonQuantity);
        using var list = await ReadListAsync();
        FindItem(list, "Oats").GetProperty("outstandingPurchaseQuantity").GetDecimal().Should().Be(1);
    }

    [When("I confirm the Common duplicate review")]
    public Task ConfirmCommonDuplicateReviewAsync()
    {
        _promotion = _promotion! with { ReviewedDuplicates = _reviews };
        return SendPromotionAsync(_promotion);
    }

    [Then("the Common item is added as manual demand and remains saved")]
    public async Task AssertCommonPromotionAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);
        using var list = await ReadListAsync();
        var item = FindItem(list, "Oats");
        item.GetProperty("outstandingPurchaseQuantity").GetDecimal().Should().Be(3);
        item.GetProperty("contributions").GetArrayLength().Should().Be(2);
        await RequestCommonItemsAsync();
        using var saved = JsonDocument.Parse(await context.Response!.Content.ReadAsStringAsync());
        saved.RootElement.GetArrayLength().Should().Be(1);
        saved.RootElement[0].GetProperty("quantity").GetInt32().Should().Be(2);
    }

    [When("I replay the same Common promotion")]
    public Task ReplayCommonPromotionAsync() => SendPromotionAsync(_promotion!);

    [Then("the Common promotion has no second effect")]
    public async Task AssertCommonPromotionReplayAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);
        using var list = await ReadListAsync();
        var item = FindItem(list, "Oats");
        item.GetProperty("outstandingPurchaseQuantity").GetDecimal().Should().Be(3);
        item.GetProperty("contributions").GetArrayLength().Should().Be(2);
    }

    [When("I save eleven Common items")]
    public async Task SaveElevenCommonItemsAsync()
    {
        for (var index = 1; index <= 11; index++)
        {
            await SendAsync(() => context.Client.PostAsJsonAsync(
                "/api/grocery-list/common-items",
                new
                {
                    commandId = Guid.CreateVersion7(),
                    name = $"Common item {index}",
                    quantity = index,
                    ingredientId = (Guid?)null
                }));
            context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);
            using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
            _commonItems.Add(new GrocerySavedItemSelection(
                response.RootElement.GetProperty("id").GetGuid(),
                response.RootElement.GetProperty("version").GetUInt32()));
        }
    }

    [When("I promote all saved Common items")]
    public Task PromoteAllCommonItemsAsync() => SendPromotionAsync(new CommonItemsAddCommand(
        Guid.CreateVersion7(),
        0,
        _commonItems.ToArray(),
        [],
        []));

    [Then("all eleven Common items are added to the grocery list")]
    public async Task AssertElevenPromotedAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);
        using var receipt = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        receipt.RootElement.GetProperty("resultIds").GetArrayLength().Should().Be(11);
        using var list = await ReadListAsync();
        list.RootElement.GetProperty("items").GetArrayLength().Should().Be(11);
    }

    private async Task<uint> GetListVersionAsync()
    {
        using var response = await context.Client.GetAsync("/api/grocery-list");
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var list = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return list.RootElement.GetProperty("version").GetUInt32();
    }

    private async Task<JsonDocument> ReadListAsync()
    {
        using var response = await context.Client.GetAsync("/api/grocery-list");
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
    }

    private static JsonElement FindItem(JsonDocument list, string name) =>
        list.RootElement.GetProperty("items").EnumerateArray()
            .Single(item => string.Equals(
                item.GetProperty("name").GetString(),
                name,
                StringComparison.OrdinalIgnoreCase));

    private Task SendPromotionAsync(CommonItemsAddCommand command) => SendAsync(
        () => context.Client.PostAsJsonAsync("/api/grocery-list/common-items/add", command));

    private async Task SendAsync(Func<Task<HttpResponseMessage>> request)
    {
        context.Response?.Dispose();
        context.Response = await request();
    }

    private sealed record CommonItemsAddCommand(
        Guid CommandId,
        uint ExpectedListVersion,
        IReadOnlyList<GrocerySavedItemSelection> Items,
        IReadOnlyList<GroceryDuplicateReview> ReviewedDuplicates,
        IReadOnlyList<Guid> SkippedItemIds);
}
