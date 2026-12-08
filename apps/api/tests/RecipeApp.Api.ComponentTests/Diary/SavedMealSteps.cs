using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.Diary;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Diary;

[Binding]
public sealed partial class SavedMealSteps(Auth.ApiAuthContext context)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) }
    };
    private SavedMealResponse _meal = null!;
    private Guid _ingredientId;
    private Guid _recipeId;
    private Guid _ownerId;

    [Given("a saved meal containing an Ingredient, a Recipe and free text")]
    public async Task CreateMixedMeal()
    {
        _ownerId = (await context.FindUserAsync(context.Email))!.Id;
        _ingredientId = Guid.CreateVersion7();
        _recipeId = Guid.CreateVersion7();
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Ingredients.Add(new Ingredient
        {
            Id = _ingredientId, OwnerUserId = _ownerId, Name = "Oats", NormalizedName = "oats",
            Nutrition = new NutritionPer100g { EnergyKcal = 100 },
            CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow
        });
        db.Recipes.Add(new Recipe
        {
            Id = _recipeId, OwnerUserId = _ownerId, Name = "Soup", NormalizedName = "soup",
            CreatedAtUtc = DateTime.UtcNow, UpdatedAtUtc = DateTime.UtcNow
        });
        await db.SaveChangesAsync();
        using var response = await context.Client.PostAsJsonAsync("/api/diary-saved-meals",
            new SavedMealWriteRequest("usual lunch", MixedItems()));
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        _meal = (await response.Content.ReadFromJsonAsync<SavedMealResponse>(JsonOptions))!;
        _meal.Name.Should().Be("Usual Lunch");
        _meal.Items.Select(item => item.Position).Should().Equal(0, 1, 2);
    }

    private SavedMealItemRequest[] MixedItems() =>
    [
        new(DiaryEntryKind.Ingredient, _ingredientId, null, "Oats", """{"basis":"grams","grams":75}"""),
        new(DiaryEntryKind.Recipe, null, _recipeId, "Soup", """{"servings":1.5}"""),
        new(DiaryEntryKind.FreeText, null, null, "Drink", """{"manualKj":418.4}""")
    ];

    private async Task<SavedMealResponse> ReadMeal()
    {
        var meals = await context.Client.GetFromJsonAsync<SavedMealResponse[]>("/api/diary-saved-meals", JsonOptions);
        return meals!.Single(meal => meal.Id == _meal.Id);
    }

    [Then("the mixed saved meal survives an API restart without adding a Recipe")]
    public async Task PersistsOutsideRecipes()
    {
        await context.RestartApiAsync();
        var reloaded = await ReadMeal();
        reloaded.Should().BeEquivalentTo(_meal);
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Recipes.CountAsync(recipe => recipe.OwnerUserId == _ownerId)).Should().Be(1);
    }

    [Then("a single-item saved meal is rejected")]
    public async Task RequiresTwoItems()
    {
        using var response = await context.Client.PostAsJsonAsync("/api/diary-saved-meals",
            new SavedMealWriteRequest("Single", [MixedItems()[0]]));
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var missingItems = await context.Client.PostAsJsonAsync("/api/diary-saved-meals",
            new { name = "Missing items", items = (object?)null });
        missingItems.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var duplicate = await context.Client.PostAsJsonAsync("/api/diary-saved-meals",
            new SavedMealWriteRequest("USUAL LUNCH", MixedItems()));
        duplicate.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var invalidItems = MixedItems();
        invalidItems[2] = invalidItems[2] with { Kind = (DiaryEntryKind)99 };
        using var invalidKind = await context.Client.PostAsJsonAsync("/api/diary-saved-meals",
            new SavedMealWriteRequest("Invalid kind", invalidItems));
        invalidKind.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await context.Client.GetFromJsonAsync<SavedMealResponse[]>("/api/diary-saved-meals", JsonOptions))!
            .Should().HaveCount(1);
    }

    [Then("an invalid saved meal update leaves all original items intact")]
    public async Task InvalidUpdateRetainsItems()
    {
        var items = MixedItems();
        items[1] = items[1] with { RequestedAmountJson = """{"servings":-1}""" };
        using var response = await context.Client.PutAsJsonAsync($"/api/diary-saved-meals/{_meal.Id}",
            new SavedMealWriteRequest("Changed", items, _meal.Version));
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var problem = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        problem.RootElement.GetProperty("errors")
            .TryGetProperty("items[1].requestedAmountJson", out _).Should().BeTrue();
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
    }

    [Then("updating a saved meal requires its current version")]
    public async Task RequiresEditVersion()
    {
        using var missing = await context.Client.PutAsJsonAsync($"/api/diary-saved-meals/{_meal.Id}",
            new SavedMealWriteRequest("Missing version", MixedItems()));
        missing.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await missing.Content.ReadAsStringAsync()).Should().Contain("version");
        using var update = await context.Client.PutAsJsonAsync($"/api/diary-saved-meals/{_meal.Id}",
            new SavedMealWriteRequest(_meal.Name, MixedItems(), _meal.Version));
        update.StatusCode.Should().Be(HttpStatusCode.OK);
        using var stale = await context.Client.PutAsJsonAsync($"/api/diary-saved-meals/{_meal.Id}",
            new SavedMealWriteRequest("Stale", MixedItems(), _meal.Version));
        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await stale.Content.ReadAsStringAsync()).Should().Contain("changed");
        _meal = (await update.Content.ReadFromJsonAsync<SavedMealResponse>(JsonOptions))!;
        _meal.Items.Should().HaveCount(3);
    }

    [Then("deleting a saved meal requires its current version")]
    public async Task RequiresDeleteVersion()
    {
        using var missing = await context.Client.DeleteAsync($"/api/diary-saved-meals/{_meal.Id}");
        missing.StatusCode.Should().Be(HttpStatusCode.Conflict);
        using var stale = await context.Client.DeleteAsync(
            $"/api/diary-saved-meals/{_meal.Id}?version={_meal.Version + 1}");
        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
        using var delete = await context.Client.DeleteAsync(
            $"/api/diary-saved-meals/{_meal.Id}?version={_meal.Version}");
        delete.StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await context.Client.GetFromJsonAsync<SavedMealResponse[]>("/api/diary-saved-meals", JsonOptions))!
            .Should().BeEmpty();
    }

    [Then("failing to insert replacement items rolls back the whole saved meal edit")]
    public async Task FailedReplacementRollsBack()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var existingDb = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(existingDb.Database.GetConnectionString())
            .AddInterceptors(new FailReplacement())
            .Options;
        var factory = new TestDbFactory(options);
        var owner = new TestOwner(_ownerId);
        var service = new DiaryService(factory, owner, context.Time,
            new DiaryWeightService(factory, owner, context.Time));
        Func<Task> update = async () => await service.UpdateSavedMealAsync(_meal.Id,
            new SavedMealWriteRequest("Replacement", MixedItems(), _meal.Version), CancellationToken.None);
        await update.Should().ThrowAsync<InvalidOperationException>().WithMessage("Synthetic replacement failure");
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
    }

    private sealed class FailReplacement : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<SavedMealItem>()
                .Any(entry => entry.State == EntityState.Added))
                throw new InvalidOperationException("Synthetic replacement failure");
            return ValueTask.FromResult(result);
        }

    }

    [Then("failing to persist the diary retry receipt rolls back all copied entries")]
    public async Task FailedLoggingRollsBack()
    {
        var profileId = await CreateProfile("Atomic Logging");
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(db.Database.GetConnectionString()).AddInterceptors(new FailReceipt()).Options;
        var factory = new TestDbFactory(options);
        var owner = new TestOwner(_ownerId);
        var service = new DiaryService(factory, owner, context.Time,
            new DiaryWeightService(factory, owner, context.Time));
        Func<Task> log = async () => await service.CreateMealAsync(
            profileId, CopyMeal(Guid.NewGuid()), CancellationToken.None);
        await log.Should().ThrowAsync<DbUpdateException>().WithMessage("Synthetic receipt failure");
        (await db.DiaryMeals.CountAsync(meal => meal.ProfileId == profileId)).Should().Be(0);
        (await db.DiaryEntries.CountAsync(entry => entry.OwnerUserId == _ownerId)).Should().Be(0);
        (await db.DiaryCommandReceipts.CountAsync(receipt => receipt.ProfileId == profileId)).Should().Be(0);
    }

    private sealed class FailReceipt : SaveChangesInterceptor
    {
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<DiaryCommandReceipt>()
                .Any(entry => entry.State == EntityState.Added))
                throw new DbUpdateException("Synthetic receipt failure");
            return ValueTask.FromResult(result);
        }
    }

    private sealed class TestDbFactory(DbContextOptions<AppDbContext> options) : IDbContextFactory<AppDbContext>
    {
        public AppDbContext CreateDbContext() => new(options);
    }

    private sealed class TestOwner(Guid id) : ICurrentUser
    {
        public Guid UserId => id;
    }
}
