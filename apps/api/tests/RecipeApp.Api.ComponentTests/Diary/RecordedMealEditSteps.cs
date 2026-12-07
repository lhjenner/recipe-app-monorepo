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
public sealed partial class RecordedMealEditSteps(Auth.ApiAuthContext context)
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) }
    };
    private DiaryMealResponse _meal = null!;
    private Guid _profileId;
    private Guid _ownerId;
    private Guid _ingredientId;
    private Guid _recipeId;
    private DateOnly Date => DateOnly.FromDateTime(context.Time.GetUtcNow().UtcDateTime).AddDays(-1);

    [Given("a recorded mixed meal for editing")]
    public async Task CreateMeal()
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
        using var profile = await context.Client.PostAsJsonAsync("/api/diary-profiles", new CreateDiaryProfileRequest("Editing"));
        _profileId = (await profile.Content.ReadFromJsonAsync<DiaryProfileResponse>())!.Id;
        using var response = await context.Client.PostAsJsonAsync($"/api/diary-profiles/{_profileId}/meals",
            new CreateDiaryMealRequest(Guid.NewGuid(), Date, new TimeOnly(12, 30), [
                new(DiaryEntryKind.Ingredient, _ingredientId, null, "Oats", """{"basis":"grams","grams":75}"""),
                new(DiaryEntryKind.Recipe, null, _recipeId, "Soup", """{"servings":1.5}"""),
                new(DiaryEntryKind.FreeText, null, null, "Drink", """{"manualKj":418.4}"""),
                new(DiaryEntryKind.FreeText, null, null, "Remove Me", """{"manualKcal":10}""")
            ]));
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        _meal = (await response.Content.ReadFromJsonAsync<DiaryMealResponse>(JsonOptions))!;
    }

    private static DiaryEntryWriteRequest Write(DiaryEntryResponse entry) =>
        new(entry.Kind, entry.IngredientId, entry.RecipeId, entry.DisplayDescription,
            entry.RequestedAmountJson, Version: entry.Version);

    private static object Change(DiaryEntryResponse entry) => new { id = (Guid?)entry.Id, entry = Write(entry) };
    private object Body(IEnumerable<object> entries, uint? version = null) =>
        new { diaryDate = Date, localTime = new TimeOnly(7, 45), version = version ?? _meal.Version, entries = entries.ToArray() };

    private async Task<DiaryMealResponse> ReadMeal() =>
        (await context.Client.GetFromJsonAsync<DiaryDayResponse>(
            $"/api/diary-profiles/{_profileId}/days/{Date:yyyy-MM-dd}", JsonOptions))!.Meals.Single(item => item.Id == _meal.Id);

    [Then("editing the mixed meal preserves unchanged snapshots and persists all changes")]
    public async Task EditsMixedMeal()
    {
        var oats = _meal.Entries.Single(entry => entry.Kind == DiaryEntryKind.Ingredient);
        var soup = _meal.Entries.Single(entry => entry.Kind == DiaryEntryKind.Recipe);
        var drink = _meal.Entries.Single(entry => entry.DisplayDescription == "Drink");
        await using (var scope = context.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ingredient = await db.Ingredients.SingleAsync(item => item.Id == _ingredientId);
            ingredient.Nutrition!.EnergyKcal = 200;
            ingredient.ArchivedAtUtc = DateTime.UtcNow;
            (await db.Recipes.SingleAsync(item => item.Id == _recipeId)).IsArchived = true;
            await db.SaveChangesAsync();
        }
        using var update = await context.Client.PutAsJsonAsync($"/api/diary-meals/{_meal.Id}", Body([
            Change(oats), Change(soup),
            new { id = (Guid?)drink.Id, entry = Write(drink) with { RequestedAmountJson = """{"manualKcal":200}""" } },
            new { id = (Guid?)null, entry = new DiaryEntryWriteRequest(DiaryEntryKind.FreeText, null, null, "Added", """{"manualKcal":25}""") }
        ]));
        update.StatusCode.Should().Be(HttpStatusCode.OK);
        var edited = (await update.Content.ReadFromJsonAsync<DiaryMealResponse>(JsonOptions))!;
        edited.Id.Should().Be(_meal.Id);
        edited.LocalTime.Should().Be(new TimeOnly(7, 45));
        edited.Entries.Should().HaveCount(4);
        edited.Entries.Single(entry => entry.Id == oats.Id).Should().BeEquivalentTo(oats);
        edited.Entries.Single(entry => entry.Id == soup.Id).Should().BeEquivalentTo(soup);
        edited.Entries.Should().NotContain(entry => entry.DisplayDescription == "Remove Me");
        using var energy = JsonDocument.Parse(edited.Entries.Single(entry => entry.Id == drink.Id).EnergySnapshotJson!);
        energy.RootElement.GetProperty("kcal").GetDecimal().Should().Be(200);
        using var addedEnergy = JsonDocument.Parse(edited.Entries.Single(entry => entry.DisplayDescription == "Added").EnergySnapshotJson!);
        addedEnergy.RootElement.GetProperty("kcal").GetDecimal().Should().Be(25);
        await context.RestartApiAsync();
        (await ReadMeal()).Should().BeEquivalentTo(edited);
        await using var verification = context.Services.CreateAsyncScope();
        (await verification.ServiceProvider.GetRequiredService<AppDbContext>().DiaryMeals
            .CountAsync(item => item.ProfileId == _profileId)).Should().Be(1);
    }

    [Then("entry additions updates and deletions invalidate an older meal edit")]
    public async Task RejectsStaleEdits()
    {
        using var addition = await context.Client.PostAsJsonAsync($"/api/diary-meals/{_meal.Id}/entries",
            new DiaryEntryWriteRequest(DiaryEntryKind.FreeText, null, null, "Concurrent", """{"manualKcal":30}"""));
        addition.StatusCode.Should().Be(HttpStatusCode.Created);
        var added = (await addition.Content.ReadFromJsonAsync<DiaryEntryResponse>(JsonOptions))!;
        await RejectOldVersion();
        _meal = await ReadMeal();
        using var edit = await context.Client.PutAsJsonAsync($"/api/diary-entries/{added.Id}",
            Write(added) with { RequestedAmountJson = """{"manualKcal":40}""" });
        edit.StatusCode.Should().Be(HttpStatusCode.OK);
        await RejectOldVersion();
        _meal = await ReadMeal();
        using var deletion = await context.Client.DeleteAsync($"/api/diary-entries/{added.Id}");
        deletion.StatusCode.Should().Be(HttpStatusCode.NoContent);
        await RejectOldVersion();
    }

    private async Task RejectOldVersion()
    {
        var latest = await ReadMeal();
        latest.Version.Should().NotBe(_meal.Version);
        using var stale = await context.Client.PutAsJsonAsync($"/api/diary-meals/{_meal.Id}", Body(_meal.Entries.Select(Change)));
        stale.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ReadMeal()).Should().BeEquivalentTo(latest);
    }

    [Then("invalid archived and foreign recorded meal edits leave the original intact")]
    public async Task RejectsInvalidEdits()
    {
        var changed = _meal.Entries.Select(Change).ToArray();
        changed[0] = new { id = (Guid?)_meal.Entries[0].Id, entry = Write(_meal.Entries[0]) with { RequestedAmountJson = """{"manualKcal":-1}""" } };
        using var invalid = await context.Client.PutAsJsonAsync($"/api/diary-meals/{_meal.Id}", Body(changed));
        invalid.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var empty = await context.Client.PutAsJsonAsync($"/api/diary-meals/{_meal.Id}", Body([]));
        empty.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        using var duplicate = await context.Client.PutAsJsonAsync($"/api/diary-meals/{_meal.Id}",
            Body([Change(_meal.Entries[0]), Change(_meal.Entries[0])]));
        duplicate.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var staleEntry = _meal.Entries.Select(Change).ToArray();
        staleEntry[0] = new { id = (Guid?)_meal.Entries[0].Id, entry = Write(_meal.Entries[0]) with { Version = _meal.Entries[0].Version + 1 } };
        using var entryConflict = await context.Client.PutAsJsonAsync($"/api/diary-meals/{_meal.Id}", Body(staleEntry));
        entryConflict.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
        await using (var scope = context.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.DiaryProfiles.SingleAsync(item => item.Id == _profileId)).ArchivedAtUtc = DateTime.UtcNow;
            await db.SaveChangesAsync();
        }
        using var archived = await context.Client.PutAsJsonAsync($"/api/diary-meals/{_meal.Id}", Body(_meal.Entries.Select(Change)));
        archived.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
        const string otherEmail = "recorded-meal-other@example.test";
        await context.SeedExistingAccountAsync(otherEmail, context.Password);
        using var login = await context.Client.PostAsJsonAsync("/api/auth/login", new { email = otherEmail, password = context.Password });
        login.StatusCode.Should().Be(HttpStatusCode.OK);
        using var foreign = await context.Client.PutAsJsonAsync($"/api/diary-meals/{_meal.Id}", Body(_meal.Entries.Select(Change)));
        foreign.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Then("a failure after saving a recorded meal rolls back the whole edit")]
    public async Task RollsBackWrites()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(db.Database.GetConnectionString()).AddInterceptors(new FailAfterSave()).Options;
        var factory = new TestFactory(options);
        var owner = new TestOwner(_ownerId);
        var service = new DiaryService(factory, owner, context.Time, new DiaryWeightService(factory, owner, context.Time));
        Func<Task> update = async () => await service.UpdateMealAsync(_meal.Id,
            JsonSerializer.Deserialize<UpdateDiaryMealRequest>(JsonSerializer.Serialize(Body(_meal.Entries.Select(Change)), JsonOptions), JsonOptions)!,
            CancellationToken.None);
        await update.Should().ThrowAsync<InvalidOperationException>().WithMessage("Synthetic post-save failure");
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
    }

    private sealed class FailAfterSave : SaveChangesInterceptor
    {
        public override ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result,
            CancellationToken cancellationToken = default) => throw new InvalidOperationException("Synthetic post-save failure");
    }

    private sealed class TestFactory(DbContextOptions<AppDbContext> options) : IDbContextFactory<AppDbContext>
    {
        public AppDbContext CreateDbContext() => new(options);
    }

    private sealed class TestOwner(Guid id) : ICurrentUser
    {
        public Guid UserId => id;
    }
}
