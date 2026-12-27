using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Grocery;

namespace RecipeApp.Api.ComponentTests.Grocery;

[Binding]
public sealed class CommonItemConcurrencySteps(ApiAuthContext context)
{
    private HttpStatusCode[] _statuses = [];
    private GrocerySavedItemResponse[] _results = [];

    [When("two Common items with the same name are created concurrently")]
    public async Task CreateSameNameConcurrentlyAsync()
    {
        var responses = await Task.WhenAll(
            context.Client.PostAsJsonAsync("/api/grocery-list/common-items",
                new GrocerySavedItemCreateRequest(Guid.CreateVersion7(), "Brown Rice")),
            context.Client.PostAsJsonAsync("/api/grocery-list/common-items",
                new GrocerySavedItemCreateRequest(Guid.CreateVersion7(), "brown rice")));
        _statuses = responses.Select(response => response.StatusCode).ToArray();
        foreach (var response in responses) response.Dispose();
    }

    [Then("one Common item is created and the other is rejected")]
    public async Task AssertConcurrentCreateAsync()
    {
        _statuses.Should().BeEquivalentTo([HttpStatusCode.Created, HttpStatusCode.Conflict]);
        using var items = await ReadAsync("/api/grocery-list/common-items");
        items.RootElement.GetArrayLength().Should().Be(1);
    }

    [When("the same Common quantity command is submitted concurrently")]
    public async Task RetrySameUpdateConcurrentlyAsync()
    {
        using var created = await context.Client.PostAsJsonAsync(
            "/api/grocery-list/common-items",
            new GrocerySavedItemCreateRequest(Guid.CreateVersion7(), "Oats", 2));
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var saved = await created.Content.ReadFromJsonAsync<GrocerySavedItemResponse>();
        saved.Should().NotBeNull();
        var command = new GrocerySavedItemQuantityRequest(Guid.CreateVersion7(), saved!.Version, 4);
        var path = $"/api/grocery-list/common-items/{saved.Id}";
        var responses = await Task.WhenAll(Enumerable.Range(0, 4)
            .Select(_ => context.Client.PutAsJsonAsync(path, command)));
        _statuses = responses.Select(response => response.StatusCode).ToArray();
        var results = new List<GrocerySavedItemResponse>();
        foreach (var response in responses)
        {
            if (response.IsSuccessStatusCode)
            {
                var result = await response.Content.ReadFromJsonAsync<GrocerySavedItemResponse>();
                result.Should().NotBeNull();
                results.Add(result!);
            }
            response.Dispose();
        }
        _results = results.ToArray();
    }

    [Then("both Common quantity requests return the same committed result")]
    public async Task AssertConcurrentReplayAsync()
    {
        _statuses.Should().HaveCount(4).And.OnlyContain(status => status == HttpStatusCode.OK);
        _results.Should().HaveCount(4).And.OnlyContain(result => result == _results[0] && result.Quantity == 4);
        using var items = await ReadAsync("/api/grocery-list/common-items");
        items.RootElement.GetArrayLength().Should().Be(1);
        items.RootElement[0].GetProperty("quantity").GetInt32().Should().Be(4);
    }

    [When("I promote a Common selection after one saved quantity changes")]
    public async Task PromoteStaleSelectionAsync()
    {
        var selections = new List<GrocerySavedItemSelection>();
        foreach (var name in new[] { "Oats", "Tea" })
        {
            using var response = await context.Client.PostAsJsonAsync(
                "/api/grocery-list/common-items",
                new GrocerySavedItemCreateRequest(Guid.CreateVersion7(), name, 2));
            response.StatusCode.Should().Be(HttpStatusCode.Created);
            using var item = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            selections.Add(new GrocerySavedItemSelection(
                item.RootElement.GetProperty("id").GetGuid(),
                item.RootElement.GetProperty("version").GetUInt32()));
        }

        using var update = await context.Client.PutAsJsonAsync(
            $"/api/grocery-list/common-items/{selections[0].Id}",
            new GrocerySavedItemQuantityRequest(Guid.CreateVersion7(), selections[0].ExpectedVersion, 4));
        update.StatusCode.Should().Be(HttpStatusCode.OK);
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            "/api/grocery-list/common-items/add",
            new GroceryCommonItemsAddCommand(Guid.CreateVersion7(), 0, selections, [], []));
    }

    [Then("the stale Common promotion is rejected with no partial changes")]
    public async Task AssertStaleSelectionAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Conflict);
        using var list = await ReadAsync("/api/grocery-list");
        list.RootElement.GetProperty("items").GetArrayLength().Should().Be(0);
        using var items = await ReadAsync("/api/grocery-list/common-items");
        items.RootElement.GetArrayLength().Should().Be(2);
        items.RootElement.EnumerateArray().Single(item => item.GetProperty("name").GetString() == "Oats")
            .GetProperty("quantity").GetInt32().Should().Be(4);
    }

    [When("I try to save Common items with invalid quantities")]
    public async Task CreateInvalidQuantitiesAsync()
    {
        var statuses = new List<HttpStatusCode>();
        foreach (var quantity in new[] { 0, 10000 })
        {
            using var response = await context.Client.PostAsJsonAsync(
                "/api/grocery-list/common-items",
                new GrocerySavedItemCreateRequest(Guid.CreateVersion7(), "Oats", quantity));
            statuses.Add(response.StatusCode);
        }
        _statuses = statuses.ToArray();
    }

    [Then("those Common quantities are rejected and no entries are created")]
    public async Task AssertInvalidQuantitiesAsync()
    {
        _statuses.Should().OnlyContain(status => status == HttpStatusCode.BadRequest);
        using var items = await ReadAsync("/api/grocery-list/common-items");
        items.RootElement.GetArrayLength().Should().Be(0);
    }

    private async Task<JsonDocument> ReadAsync(string path)
    {
        using var response = await context.Client.GetAsync(path);
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
    }
}
