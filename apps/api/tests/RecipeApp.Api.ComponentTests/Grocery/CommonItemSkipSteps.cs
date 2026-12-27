using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Grocery;

namespace RecipeApp.Api.ComponentTests.Grocery;

[Binding]
public sealed class CommonItemSkipSteps(ApiAuthContext context)
{
    private GrocerySavedItemResponse? _skipped;

    [When("I skip a duplicate during a Common promotion")]
    public async Task SkipDuplicateAsync()
    {
        var saved = new List<GrocerySavedItemResponse>();
        foreach (var name in new[] { "Oats", "Tea" })
        {
            using var response = await context.Client.PostAsJsonAsync(
                "/api/grocery-list/common-items",
                new GrocerySavedItemCreateRequest(Guid.CreateVersion7(), name, 2));
            response.StatusCode.Should().Be(HttpStatusCode.Created);
            var item = await response.Content.ReadFromJsonAsync<GrocerySavedItemResponse>();
            item.Should().NotBeNull();
            saved.Add(item!);
        }
        _skipped = saved[0];

        using var manualResponse = await context.Client.PostAsJsonAsync(
            "/api/grocery-list/items",
            new GroceryManualEntryCommand(Guid.CreateVersion7(), 0,
                [new GroceryManualEntryRequest("Oats", null, 1, "item")], []));
        manualResponse.StatusCode.Should().Be(HttpStatusCode.Created);
        using var listResponse = await context.Client.GetAsync("/api/grocery-list");
        using var list = JsonDocument.Parse(await listResponse.Content.ReadAsStringAsync());
        var command = new GroceryCommonItemsAddCommand(
            Guid.CreateVersion7(),
            list.RootElement.GetProperty("version").GetUInt32(),
            saved.Select(item => new GrocerySavedItemSelection(item.Id, item.Version)).ToArray(),
            [],
            []);
        using var reviewResponse = await context.Client.PostAsJsonAsync("/api/grocery-list/common-items/add", command);
        reviewResponse.StatusCode.Should().Be(HttpStatusCode.Conflict);
        using var problem = JsonDocument.Parse(await reviewResponse.Content.ReadAsStringAsync());
        var reviews = JsonSerializer.Deserialize<GroceryDuplicateReview[]>(
            problem.RootElement.GetProperty("duplicateReviews").GetRawText(),
            new JsonSerializerOptions(JsonSerializerDefaults.Web));
        reviews.Should().ContainSingle();
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            "/api/grocery-list/common-items/add",
            command with { ReviewedDuplicates = reviews!, SkippedItemIds = [_skipped.Id] });
    }

    [Then("the skipped Common item retains its original quantity and version")]
    public async Task AssertSkippedItemUnchangedAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);
        using var response = await context.Client.GetAsync("/api/grocery-list/common-items");
        var items = await response.Content.ReadFromJsonAsync<GrocerySavedItemResponse[]>();
        items.Should().NotBeNull();
        items!.Single(item => item.Id == _skipped!.Id).Should().Be(_skipped);
        using var listResponse = await context.Client.GetAsync("/api/grocery-list");
        using var list = JsonDocument.Parse(await listResponse.Content.ReadAsStringAsync());
        list.RootElement.GetProperty("items").GetArrayLength().Should().Be(2);
    }
}
