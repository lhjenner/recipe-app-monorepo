using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.Diary;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Diary;

public sealed partial class SavedMealSteps
{
    private Guid _profileId;
    private Guid _secondProfileId;
    private Guid _commandId;
    private DiaryMealResponse _firstLogged = null!;
    private DiaryMealResponse _secondLogged = null!;
    private DateOnly DiaryDate => DateOnly.FromDateTime(context.Time.GetUtcNow().UtcDateTime).AddDays(-1);

    [Then("fractional unit amounts survive template reuse and diary edits")]
    public async Task ReusesFractionalUnits()
    {
        await using (var scope = context.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var ingredient = await db.Ingredients.SingleAsync(item => item.Id == _ingredientId);
            ingredient.RecommendedServingGrams = 88;
            ingredient.CountPerServing = 2;
            ingredient.CountUnit = "slice";
            await db.SaveChangesAsync();
        }
        var items = MixedItems();
        items[0] = items[0] with { RequestedAmountJson = """{"basis":"units","units":"0.5"}""" };
        using var update = await context.Client.PutAsJsonAsync($"/api/diary-saved-meals/{_meal.Id}",
            new SavedMealWriteRequest(_meal.Name, items, _meal.Version));
        update.StatusCode.Should().Be(HttpStatusCode.OK);
        _meal = (await update.Content.ReadFromJsonAsync<SavedMealResponse>(JsonOptions))!;
        await context.RestartApiAsync();
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
        var profileId = await CreateProfile("Unit Counts");
        var logged = await LogMeal(profileId, Guid.NewGuid());
        Energy(logged, DiaryEntryKind.Ingredient).Should().Be(22);
        logged.Entries.Single(entry => entry.Kind == DiaryEntryKind.Ingredient)
            .RequestedAmountJson.Should().Contain("\"units\":\"0.5\"");

        var copied = logged.Entries.Single(entry => entry.Kind == DiaryEntryKind.Ingredient);
        using var edit = await context.Client.PutAsJsonAsync($"/api/diary-entries/{copied.Id}",
            new DiaryEntryWriteRequest(copied.Kind, copied.IngredientId, copied.RecipeId,
                copied.DisplayDescription, """{"basis":"units","units":"1"}""", Version: copied.Version));
        edit.StatusCode.Should().Be(HttpStatusCode.OK);
        var edited = (await ReadDay(profileId)).Meals.Single();
        Energy(edited, DiaryEntryKind.Ingredient).Should().Be(44);
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
        var reused = await LogMeal(profileId, Guid.NewGuid());
        Energy(reused, DiaryEntryKind.Ingredient).Should().Be(22);
    }

    private async Task<Guid> CreateProfile(string name)
    {
        using var response = await context.Client.PostAsJsonAsync("/api/diary-profiles",
            new CreateDiaryProfileRequest(name));
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await response.Content.ReadFromJsonAsync<DiaryProfileResponse>())!.Id;
    }

    private CreateDiaryMealRequest CopyMeal(Guid commandId) =>
        new(commandId, DiaryDate, new TimeOnly(12, 30), _meal.Items
            .Select(item => new DiaryEntryWriteRequest(item.Kind, item.IngredientId,
                item.RecipeId, item.DisplayDescription, item.RequestedAmountJson)).ToArray());

    private async Task<DiaryMealResponse> LogMeal(Guid profileId, Guid commandId)
    {
        using var response = await context.Client.PostAsJsonAsync(
            $"/api/diary-profiles/{profileId}/meals", CopyMeal(commandId));
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await response.Content.ReadFromJsonAsync<DiaryMealResponse>(JsonOptions))!;
    }

    [Then("two owner profiles can independently log the saved amounts")]
    public async Task CopiesForTwoProfiles()
    {
        _profileId = await CreateProfile("First Person");
        _secondProfileId = await CreateProfile("Second Person");
        _commandId = Guid.NewGuid();
        _firstLogged = await LogMeal(_profileId, _commandId);
        _secondLogged = await LogMeal(_secondProfileId, Guid.NewGuid());
        _firstLogged.Id.Should().NotBe(_secondLogged.Id);
        _firstLogged.Entries.Select(entry => entry.Kind)
            .Should().BeEquivalentTo(MixedItems().Select(item => item.Kind));
        _firstLogged.Entries.Single(entry => entry.Kind == DiaryEntryKind.Ingredient)
            .RequestedAmountJson.Should().Contain("75");
        Energy(_firstLogged, DiaryEntryKind.Ingredient).Should().Be(75);
        Energy(_firstLogged, DiaryEntryKind.FreeText).Should().Be(100);
        _firstLogged.Entries.Single(entry => entry.Kind == DiaryEntryKind.Recipe)
            .Completeness.Should().Be("Unknown");
        var copied = _firstLogged.Entries.Single(entry => entry.Kind == DiaryEntryKind.Ingredient);
        using var edit = await context.Client.PutAsJsonAsync($"/api/diary-entries/{copied.Id}",
            new DiaryEntryWriteRequest(copied.Kind, copied.IngredientId, copied.RecipeId,
                "Different oats", copied.RequestedAmountJson, Version: copied.Version));
        edit.StatusCode.Should().Be(HttpStatusCode.OK);
        var editedEntry = (await edit.Content.ReadFromJsonAsync<DiaryEntryResponse>(JsonOptions))!;
        _firstLogged = _firstLogged with
        {
            Entries = _firstLogged.Entries.Select(entry => entry.Id == copied.Id
                ? editedEntry
                : entry).ToArray()
        };
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
        (await ReadDay(_secondProfileId)).Meals.Single().Should().BeEquivalentTo(_secondLogged);
    }

    [Then("template and source edits leave logged snapshots unchanged")]
    public async Task EditsPreserveHistory()
    {
        var items = MixedItems();
        items[0] = items[0] with { RequestedAmountJson = """{"basis":"grams","grams":100}""" };
        using var update = await context.Client.PutAsJsonAsync($"/api/diary-saved-meals/{_meal.Id}",
            new SavedMealWriteRequest("Updated Template", items, _meal.Version));
        update.StatusCode.Should().Be(HttpStatusCode.OK);
        _meal = (await update.Content.ReadFromJsonAsync<SavedMealResponse>(JsonOptions))!;
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ingredient = await db.Ingredients.SingleAsync(item => item.Id == _ingredientId);
        ingredient.Nutrition!.EnergyKcal = 200;
        await db.SaveChangesAsync();
        (await ReadDay(_profileId)).Meals.Single().Should().BeEquivalentTo(_firstLogged);
        (await ReadDay(_secondProfileId)).Meals.Single().Should().BeEquivalentTo(_secondLogged);
        var futureUse = await LogMeal(_secondProfileId, Guid.NewGuid());
        Energy(futureUse, DiaryEntryKind.Ingredient).Should().Be(200);
    }

    [Then("retrying the same diary command does not duplicate the copied meal")]
    public async Task RetryDoesNotDuplicate()
    {
        var replay = await LogMeal(_profileId, _commandId);
        replay.Id.Should().Be(_firstLogged.Id);
        (await ReadDay(_profileId)).Meals.Should().HaveCount(1);
    }

    [Then("an archived saved meal Ingredient prevents logging without writing any items")]
    public async Task ArchivedSourceRejectsAtomicCopy()
    {
        _profileId = await CreateProfile("Source Check");
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ingredient = await db.Ingredients.SingleAsync(item => item.Id == _ingredientId);
        ingredient.ArchivedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();
        using var response = await context.Client.PostAsJsonAsync(
            $"/api/diary-profiles/{_profileId}/meals", CopyMeal(Guid.NewGuid()));
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ReadDay(_profileId)).Meals.Should().BeEmpty();
        (await db.DiaryEntries.CountAsync(entry => entry.OwnerUserId == _ownerId)).Should().Be(0);
        (await ReadMeal()).Should().BeEquivalentTo(_meal);
    }

    [Then("another account cannot read edit delete or link the saved meal sources")]
    public async Task IsolatesAccounts()
    {
        const string otherEmail = "saved-meals-other@example.test";
        await context.SeedExistingAccountAsync(otherEmail, context.Password);
        using var login = await context.Client.PostAsJsonAsync("/api/auth/login",
            new { email = otherEmail, password = context.Password });
        login.StatusCode.Should().Be(HttpStatusCode.OK);
        (await context.Client.GetFromJsonAsync<SavedMealResponse[]>("/api/diary-saved-meals", JsonOptions))!
            .Should().BeEmpty();
        using var update = await context.Client.PutAsJsonAsync($"/api/diary-saved-meals/{_meal.Id}",
            new SavedMealWriteRequest("Foreign", MixedItems(), _meal.Version));
        update.StatusCode.Should().Be(HttpStatusCode.NotFound);
        using var delete = await context.Client.DeleteAsync(
            $"/api/diary-saved-meals/{_meal.Id}?version={_meal.Version}");
        delete.StatusCode.Should().Be(HttpStatusCode.NotFound);
        using var create = await context.Client.PostAsJsonAsync("/api/diary-saved-meals",
            new SavedMealWriteRequest("Foreign links", MixedItems()));
        create.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var profileId = await CreateProfile("Other Account");
        using var use = await context.Client.PostAsJsonAsync(
            $"/api/diary-profiles/{profileId}/meals", CopyMeal(Guid.NewGuid()));
        use.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await ReadDay(profileId)).Meals.Should().BeEmpty();
    }

    private async Task<DiaryDayResponse> ReadDay(Guid profileId) =>
        (await context.Client.GetFromJsonAsync<DiaryDayResponse>(
            $"/api/diary-profiles/{profileId}/days/{DiaryDate:yyyy-MM-dd}", JsonOptions))!;

    private static decimal Energy(DiaryMealResponse meal, DiaryEntryKind kind)
    {
        using var snapshot = JsonDocument.Parse(meal.Entries.Single(entry => entry.Kind == kind)
            .EnergySnapshotJson!);
        return snapshot.RootElement.GetProperty("kcal").GetDecimal();
    }
}
