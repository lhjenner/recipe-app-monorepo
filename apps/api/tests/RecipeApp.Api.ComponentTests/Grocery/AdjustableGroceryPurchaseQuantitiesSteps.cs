using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Grocery;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Grocery;

[Binding]
public sealed class AdjustableGroceryPurchaseQuantitiesSteps(ApiAuthContext context)
{
    private readonly Dictionary<string, (Guid Id, uint Version)> _recipes = [];
    private Guid _ingredientId;
    private Guid _purchaseId;

    [Given("three synthetic date Recipes")]
    public Task SeedRecipesAsync() =>
        SeedRecipesAsync([("A", "3"), ("B", "2"), ("C", "3")]);

    [Given("two fractional date Recipes")]
    public Task SeedFractionalRecipesAsync() =>
        SeedRecipesAsync([("A", "1 1/2"), ("B", "1/2")]);

    private async Task SeedRecipesAsync((string Name, string Quantity)[] sources)
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var owner = await GroceryRecipeTestData.CurrentOwnerAsync(context, db);
        var now = DateTime.UtcNow;
        var ingredient = GroceryRecipeTestData.CreateIngredient(owner.Id, "Synthetic dates", now);
        db.Ingredients.Add(ingredient);
        _ingredientId = ingredient.Id;
        var recipes = new Dictionary<string, Recipe>();
        foreach (var (name, quantity) in sources)
        {
            var recipe = GroceryRecipeTestData.CreateRecipe(owner.Id, $"Synthetic recipe {name}", now);
            var step = GroceryRecipeTestData.CreateStep(owner.Id, 0);
            step.Items.Add(GroceryRecipeTestData.CreateIngredientItem(
                owner.Id, ingredient.Id, 0, "Synthetic dates", quantity, null));
            recipe.Steps.Add(step);
            db.Recipes.Add(recipe);
            recipes.Add(name, recipe);
        }
        await db.SaveChangesAsync();
        foreach (var (name, recipe) in recipes)
        {
            _recipes.Add(name, (recipe.Id, recipe.Version));
        }
    }

    [When("I add date Recipe {string}")]
    public async Task AddRecipeAsync(string name)
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        var recipe = _recipes[name];
        await GroceryRecipeTestData.AddRecipeAsync(context, recipe.Id,
            list.RootElement.GetProperty("version").GetUInt32(), recipe.Version, false);
        context.Response!.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [When("I set the date purchase quantity to {int}")]
    public async Task SetQuantityAsync(int quantity)
    {
        await SubmitQuantityAsync(quantity);
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [When("I try to set the date purchase quantity to zero")]
    public Task SetZeroAsync() => SubmitQuantityAsync(0);

    [Then("the date quantity update is rejected")]
    public void AssertQuantityRejected() =>
        context.Response!.StatusCode.Should().Be(HttpStatusCode.BadRequest);

    private async Task SubmitQuantityAsync(int quantity)
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        var item = list.RootElement.GetProperty("items").EnumerateArray().Single();
        context.Response?.Dispose();
        context.Response = await context.Client.PutAsJsonAsync(
            $"/api/grocery-list/items/{item.GetProperty("id").GetGuid()}",
            new GroceryItemUpdateRequest(Guid.CreateVersion7(),
                list.RootElement.GetProperty("version").GetUInt32(), quantity,
                item.GetProperty("purchaseUnit").GetString(), null, null, null, null));
    }

    [When("I remove date Recipe {string}")]
    public async Task RemoveRecipeAsync(string name)
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        using var request = new HttpRequestMessage(HttpMethod.Delete,
            $"/api/grocery-list/recipes/{_recipes[name].Id}/contributions")
        {
            Content = JsonContent.Create(new GroceryRecipeRemovalCommand(
                Guid.CreateVersion7(), list.RootElement.GetProperty("version").GetUInt32()))
        };
        context.Response?.Dispose();
        context.Response = await context.Client.SendAsync(request);
        context.Response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [When("I add one separate manual date item")]
    public async Task AddManualAsync()
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        var item = list.RootElement.GetProperty("items").EnumerateArray().Single();
        var current = item.GetProperty("outstandingPurchaseQuantity").GetDecimal();
        var command = new GroceryManualEntryCommand(Guid.CreateVersion7(),
            list.RootElement.GetProperty("version").GetUInt32(),
            [new GroceryManualEntryRequest("Synthetic dates", null, 1, "item", _ingredientId)],
            [new GroceryDuplicateReview(0, item.GetProperty("id").GetGuid(), null,
                current, 1, current + 1, "Synthetic dates", "item")]);
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync("/api/grocery-list/items", command);
        context.Response.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [When("I purchase the synthetic date line")]
    public async Task PurchaseAsync()
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        var item = list.RootElement.GetProperty("items").EnumerateArray().Single();
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            $"/api/grocery-list/items/{item.GetProperty("id").GetGuid()}/purchases",
            new GroceryPurchaseRequest(Guid.CreateVersion7(), list.RootElement.GetProperty("version").GetUInt32(),
                item.GetProperty("outstandingPurchaseQuantity").GetDecimal(), "item"));
        context.Response.StatusCode.Should().Be(HttpStatusCode.Created);
        using var receipt = JsonDocument.Parse(await context.Response.Content.ReadAsStringAsync());
        _purchaseId = receipt.RootElement.GetProperty("resultIds")[0].GetGuid();
    }

    [When("I undo the synthetic date purchase")]
    public async Task UndoAsync()
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        context.Response?.Dispose();
        context.Response = await context.Client.PostAsJsonAsync(
            $"/api/grocery-list/purchase-history/{_purchaseId}/reverse",
            new GroceryCommandMetadata(Guid.CreateVersion7(), list.RootElement.GetProperty("version").GetUInt32()));
        context.Response.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Then("the date requirement is {int} and the purchase quantity is {int}")]
    public async Task AssertQuantitiesAsync(int requirement, int purchase)
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        var item = list.RootElement.GetProperty("items").EnumerateArray().Single();
        item.GetProperty("requirementAmount").GetDecimal().Should().Be(requirement);
        item.GetProperty("outstandingPurchaseQuantity").GetDecimal().Should().Be(purchase);
    }

    [Then("the outstanding date Recipe sources are {string}")]
    public async Task AssertSourcesAsync(string names)
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        var item = list.RootElement.GetProperty("items").EnumerateArray().Single();
        var sources = item.GetProperty("contributions").EnumerateArray()
            .Where(value => value.GetProperty("origin").GetString() == "recipe"
                && value.GetProperty("state").GetString() == "outstanding")
            .Select(value => value.GetProperty("recipeId").GetGuid());
        sources.Should().BeEquivalentTo(names.Split(',').Select(name => _recipes[name].Id));
    }

    [Then("the synthetic date line is no longer outstanding")]
    public async Task AssertEmptyAsync()
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        list.RootElement.GetProperty("items").GetArrayLength().Should().Be(0);
    }

    [Then("only one manual date item remains")]
    public async Task AssertManualRemainsAsync()
    {
        using var list = await GroceryRecipeTestData.ReadListAsync(context);
        var item = list.RootElement.GetProperty("items").EnumerateArray().Single();
        item.GetProperty("requirementAmount").ValueKind.Should().Be(JsonValueKind.Null);
        item.GetProperty("outstandingPurchaseQuantity").GetDecimal().Should().Be(1);
        item.GetProperty("contributions").EnumerateArray()
            .Should().Contain(value => value.GetProperty("origin").GetString() == "manual"
                && value.GetProperty("state").GetString() == "outstanding");
    }

    [Then("the synthetic date history contains a purchase and reversal of {int}")]
    public async Task AssertHistoryAsync(int quantity)
    {
        using var response = await context.Client.GetAsync("/api/grocery-list/purchase-history?allDates=true");
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        using var history = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var events = history.RootElement.GetProperty("items").EnumerateArray().ToArray();
        events.Should().HaveCount(2);
        events.Should().OnlyContain(value => value.GetProperty("quantity").GetDecimal() == quantity);
        events.Should().ContainSingle(value => value.GetProperty("kind").GetString() == "purchase"
            && value.GetProperty("isReversed").GetBoolean());
        events.Should().ContainSingle(value => value.GetProperty("kind").GetString() == "reversal"
            && value.GetProperty("reversesEventId").GetGuid() == _purchaseId);
    }
}
