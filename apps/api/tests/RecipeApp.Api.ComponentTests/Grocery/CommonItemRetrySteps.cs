using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Grocery;

namespace RecipeApp.Api.ComponentTests.Grocery;

[Binding]
public sealed class CommonItemRetrySteps(ApiAuthContext context)
{
    private Guid _savedItemId;
    private uint _savedItemVersion;
    private GrocerySavedItemCreateRequest? _createCommand;
    private GrocerySavedItemQuantityRequest? _updateCommand;
    private Guid _deleteCommandId;

    [When("I create a Common item with a retryable command")]
    public async Task CreateRetryableCommonItemAsync()
    {
        _createCommand = new GrocerySavedItemCreateRequest(Guid.CreateVersion7(), "Quinoa", 3);
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            "/api/grocery-list/common-items", _createCommand);
        context.Response.StatusCode.Should().Be(HttpStatusCode.Created);
        using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        _savedItemId = response.RootElement.GetProperty("id").GetGuid();
        _savedItemVersion = response.RootElement.GetProperty("version").GetUInt32();
    }

    [Then("replaying the Common item create returns the original result")]
    public async Task ReplayCreateReturnsOriginalAsync()
    {
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            "/api/grocery-list/common-items", _createCommand);
        context.Response.StatusCode.Should().Be(HttpStatusCode.Created);
        using var replay = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        replay.RootElement.GetProperty("id").GetGuid().Should().Be(_savedItemId);
        replay.RootElement.GetProperty("version").GetUInt32().Should().Be(_savedItemVersion);

        context.Response.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            "/api/grocery-list/common-items",
            _createCommand! with { Name = "Different quinoa" });
        context.Response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        using var items = await ReadCommonItemsAsync();
        items.RootElement.GetArrayLength().Should().Be(1);
    }

    [When("I update that Common item with a retryable command")]
    public async Task UpdateRetryableCommonItemAsync()
    {
        _updateCommand = new GrocerySavedItemQuantityRequest(Guid.CreateVersion7(), _savedItemVersion, 5);
        context.Response?.Dispose();
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/grocery-list/common-items/{_savedItemId}", _updateCommand);
        context.Response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var response = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        _savedItemVersion = response.RootElement.GetProperty("version").GetUInt32();
    }

    [Then("replaying the Common item update returns the committed quantity")]
    public async Task ReplayUpdateReturnsCommittedQuantityAsync()
    {
        context.Response?.Dispose();
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/grocery-list/common-items/{_savedItemId}", _updateCommand);
        context.Response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var replay = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        replay.RootElement.GetProperty("quantity").GetInt32().Should().Be(5);
        replay.RootElement.GetProperty("version").GetUInt32().Should().Be(_savedItemVersion);

        context.Response.Dispose();
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/grocery-list/common-items/{_savedItemId}",
            _updateCommand! with { Quantity = 6 });
        context.Response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        using var items = await ReadCommonItemsAsync();
        items.RootElement[0].GetProperty("quantity").GetInt32().Should().Be(5);
    }

    [When("I delete that Common item with a retryable command")]
    public async Task DeleteRetryableCommonItemAsync()
    {
        _deleteCommandId = Guid.CreateVersion7();
        context.Response?.Dispose();
        using var request = CreateDeleteRequest();
        context.Response = await context.Client.SendAsync(request);
        context.Response.StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Then("replaying the Common item delete leaves it deleted")]
    public async Task ReplayDeleteLeavesItemDeletedAsync()
    {
        context.Response?.Dispose();
        using var request = CreateDeleteRequest();
        context.Response = await context.Client.SendAsync(request);
        context.Response.StatusCode.Should().Be(HttpStatusCode.NoContent);
        using var items = await ReadCommonItemsAsync();
        items.RootElement.GetArrayLength().Should().Be(0);
    }

    private async Task<JsonDocument> ReadCommonItemsAsync()
    {
        using var response = await context.Client.GetAsync("/api/grocery-list/common-items");
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        return JsonDocument.Parse(await response.Content.ReadAsStringAsync());
    }

    private HttpRequestMessage CreateDeleteRequest()
    {
        var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/grocery-list/common-items/{_savedItemId}");
        request.Headers.Add("X-Command-Id", _deleteCommandId.ToString());
        request.Headers.Add("X-Expected-Item-Version", _savedItemVersion.ToString());
        return request;
    }
}
