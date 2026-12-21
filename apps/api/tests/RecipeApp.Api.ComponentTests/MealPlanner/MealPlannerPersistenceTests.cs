using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Auth;
using RecipeApp.Api.Grocery;
using RecipeApp.Api.Infrastructure.Persistence;
using RecipeApp.Api.MealPlanner;
using Testcontainers.PostgreSql;

namespace RecipeApp.Api.ComponentTests.MealPlanner;

public sealed class MealPlannerPersistenceTests : IAsyncLifetime
{
    private readonly PostgreSqlContainer _database = new PostgreSqlBuilder("postgres:17-alpine")
        .WithDatabase("recipeapp_test")
        .WithUsername("postgres")
        .WithPassword("postgres")
        .Build();

    private DbContextOptions<AppDbContext> _options = null!;

    public async Task InitializeAsync()
    {
        await _database.StartAsync();
        _options = new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(_database.GetConnectionString())
            .Options;
        await using var db = CreateContext();
        await db.Database.MigrateAsync();
    }

    [Fact]
    public async Task Lunch_and_dinner_occurrences_move_across_meal_types()
    {
        var ownerId = Guid.CreateVersion7();
        var recipeId = Guid.CreateVersion7();
        var date = new DateOnly(2026, 1, 4);
        await using (var db = CreateContext())
        {
            db.Users.Add(CreateUser(ownerId));
            db.Recipes.Add(new Recipe
            {
                Id = recipeId,
                OwnerUserId = ownerId,
                Name = "Tomato Soup",
                NormalizedName = "tomato soup",
                CreatedAtUtc = DateTime.UtcNow,
                UpdatedAtUtc = DateTime.UtcNow
            });
            await db.SaveChangesAsync();
        }

        var planner = new MealPlannerService(
            new TestDbContextFactory(_options),
            new TestCurrentUser(ownerId),
            TimeProvider.System);
        var lunch = await planner.AddRecipeAsync(
            date,
            new AddMealPlanRecipeRequest(recipeId, MealPlanMealType.Lunch, null),
            CancellationToken.None);
        lunch.Status.Should().Be(StatusCodes.Status200OK);
        lunch.Result!.Occurrences.Single().MealType.Should().Be(MealPlanMealType.Lunch);

        var moved = await planner.MoveRecipeAsync(
            new MoveMealPlanRecipeRequest(
                lunch.Result.Occurrences.Single().Id,
                date,
                MealPlanMealType.Dinner,
                lunch.Result.Version,
                lunch.Result.Version),
            CancellationToken.None);

        moved.Status.Should().Be(StatusCodes.Status200OK);
        moved.Result!.Days.Single().Occurrences.Single().MealType.Should().Be(MealPlanMealType.Dinner);
        moved.Result.Days.Single().Occurrences.Single().Position.Should().Be(0);
    }

    [Fact]
    public async Task Move_snapshot_and_selected_week_grocery_clear_preserve_unrelated_data()
    {
        var ownerId = Guid.CreateVersion7();
        var recipeId = Guid.CreateVersion7();
        var sourceDate = new DateOnly(2026, 1, 4);
        var targetDate = new DateOnly(2026, 1, 5);
        var recipe = new Recipe
        {
            Id = recipeId,
            OwnerUserId = ownerId,
            Name = "Tomato Soup",
            NormalizedName = "tomato soup",
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        await using (var db = CreateContext())
        {
            db.Users.Add(CreateUser(ownerId));
            db.Recipes.Add(recipe);
            await db.SaveChangesAsync();
        }

        var planner = new MealPlannerService(
            new TestDbContextFactory(_options),
            new TestCurrentUser(ownerId),
            TimeProvider.System);
        var added = await planner.AddRecipeAsync(
            sourceDate, new AddMealPlanRecipeRequest(recipeId, MealPlanMealType.Dinner, null), CancellationToken.None);
        added.Status.Should().Be(StatusCodes.Status200OK);
        var occurrence = added.Result!.Occurrences.Single();

        var note = await planner.UpdateNoteAsync(
            targetDate, new UpdateMealPlanNoteRequest("Keep this note", null), CancellationToken.None);
        var moved = await planner.MoveRecipeAsync(
            new MoveMealPlanRecipeRequest(
                occurrence.Id,
                targetDate,
                MealPlanMealType.Dinner,
                added.Result.Version,
                note.Result!.Version),
            CancellationToken.None);
        moved.Status.Should().Be(StatusCodes.Status200OK);
        moved.Result!.Days.Single(day => day.Date == targetDate).Occurrences.Single().Id.Should().Be(occurrence.Id);
        moved.Result.Days.Single(day => day.Date == sourceDate).Occurrences.Should().BeEmpty();
        moved.Result.Days.Single(day => day.Date == targetDate).Note.Should().Be("Keep this note");
        var targetDay = moved.Result.Days.Single(day => day.Date == targetDate);
        var repeated = await planner.AddRecipeAsync(
            targetDate,
            new AddMealPlanRecipeRequest(recipeId, MealPlanMealType.Dinner, targetDay.Version),
            CancellationToken.None);
        var repeatedOccurrence = repeated.Result!.Occurrences.Single(item => item.Id != occurrence.Id);
        var sameDaySwap = await planner.SwapRecipesAsync(
            new SwapMealPlanRecipesRequest(
                occurrence.Id,
                repeatedOccurrence.Id,
                repeated.Result.Version,
                repeated.Result.Version),
            CancellationToken.None);
        sameDaySwap.Status.Should().Be(StatusCodes.Status200OK);
        sameDaySwap.Result!.Days.Single(day => day.Date == targetDate).Occurrences
            .Select(item => item.Id)
            .Should().Equal(repeatedOccurrence.Id, occurrence.Id);

        var listId = Guid.CreateVersion7();
        var itemId = Guid.CreateVersion7();
        var plannerAdditionId = Guid.CreateVersion7();
        var unrelatedAdditionId = Guid.CreateVersion7();
        var plannerContributionId = Guid.CreateVersion7();
        var unrelatedContributionId = Guid.CreateVersion7();
        await using (var db = CreateContext())
        {
            var list = new GroceryList
            {
                Id = listId,
                OwnerUserId = ownerId,
                CreatedAtUtc = DateTime.UtcNow,
                UpdatedAtUtc = DateTime.UtcNow
            };
            db.GroceryLists.Add(list);
            db.GroceryItems.Add(new GroceryItem
            {
                Id = itemId,
                GroceryListId = listId,
                OwnerUserId = ownerId,
                NameSnapshot = "Tomato",
                NormalizedName = "tomato",
                ConsolidationKey = "ingredient:tomato",
                PurchaseUnit = "cup",
                Dimension = QuantityDimension.Mass,
                OutstandingPurchaseQuantity = 1m,
                State = GroceryItemState.Outstanding,
                CreatedAtUtc = DateTime.UtcNow,
                UpdatedAtUtc = DateTime.UtcNow
            });
            db.GroceryRecipeAdditions.AddRange(
                CreateAddition(plannerAdditionId, ownerId, listId, recipeId, occurrence.Id),
                CreateAddition(unrelatedAdditionId, ownerId, listId, recipeId, null));
            db.GroceryContributions.AddRange(
                CreateContribution(plannerContributionId, ownerId, listId, itemId, plannerAdditionId, recipeId),
                CreateContribution(unrelatedContributionId, ownerId, listId, itemId, unrelatedAdditionId, recipeId));
            await db.SaveChangesAsync();
        }

        var preview = await planner.GetClearPreviewAsync(
            new DateOnly(2026, 1, 3), new DateOnly(2026, 1, 9), CancellationToken.None);
        preview.Status.Should().Be(StatusCodes.Status200OK);
        preview.Result!.GroceryMatches.Should().ContainSingle(match => match.OccurrenceId == occurrence.Id);

        var cleared = await planner.ClearWeekAsync(
            new ClearMealPlannerWeekRequest(
                preview.Result.Start,
                preview.Result.End,
                preview.Result.Plan.Days.Select(day => new MealPlanDayVersionRequest(day.Date, day.Version)).ToArray(),
                RemoveGroceryContributions: true,
                ExpectedGroceryListVersion: preview.Result.GroceryListVersion),
            CancellationToken.None);
        cleared.Status.Should().Be(StatusCodes.Status200OK);

        await using (var db = CreateContext())
        {
            var contributions = await db.GroceryContributions.AsNoTracking().ToDictionaryAsync(item => item.Id);
            contributions[plannerContributionId].State.Should().Be(GroceryContributionState.Cancelled);
            contributions[unrelatedContributionId].State.Should().Be(GroceryContributionState.Outstanding);

            var unavailableDay = await db.MealPlanDays.SingleAsync(item =>
                item.OwnerUserId == ownerId && item.Date == new DateOnly(2026, 1, 6));
            unavailableDay.Occurrences.Add(new MealPlanRecipeOccurrence
            {
                OwnerUserId = ownerId,
                DayId = unavailableDay.Id,
                RecipeId = Guid.CreateVersion7(),
                LastKnownRecipeName = "Old recipe name",
                Position = 0,
                CreatedAtUtc = DateTime.UtcNow,
                UpdatedAtUtc = DateTime.UtcNow
            });
            await db.SaveChangesAsync();

            var unavailable = await planner.GetRangeAsync(
                unavailableDay.Date, unavailableDay.Date, CancellationToken.None);
            unavailable.Days.Single().Occurrences.Single().Name.Should().Be("Old recipe name");
            unavailable.Days.Single().Occurrences.Single().IsAvailable.Should().BeFalse();
        }
    }

    public async Task DisposeAsync() => await _database.DisposeAsync();

    private AppDbContext CreateContext() => new(_options);

    private static User CreateUser(Guid id) => new()
    {
        Id = id,
        Email = $"{id:N}@example.test",
        PasswordHash = "test-hash",
        CreatedAtUtc = DateTime.UtcNow
    };

    private static GroceryRecipeAddition CreateAddition(
        Guid id,
        Guid ownerId,
        Guid listId,
        Guid recipeId,
        Guid? occurrenceId) => new()
    {
        Id = id,
        GroceryListId = listId,
        OwnerUserId = ownerId,
        RecipeId = recipeId,
        MealPlanRecipeOccurrenceId = occurrenceId,
        RecipeNameSnapshot = "Tomato Soup",
        AddedAtUtc = DateTime.UtcNow
    };

    private static GroceryContribution CreateContribution(
        Guid id,
        Guid ownerId,
        Guid listId,
        Guid itemId,
        Guid additionId,
        Guid recipeId) => new()
    {
        Id = id,
        GroceryListId = listId,
        GroceryItemId = itemId,
        OwnerUserId = ownerId,
        Origin = GroceryContributionOrigin.Recipe,
        RecipeAdditionId = additionId,
        SourceRecipeId = recipeId,
        InterpretedAmount = 1m,
        Dimension = QuantityDimension.Mass,
        State = GroceryContributionState.Outstanding,
        CreatedAtUtc = DateTime.UtcNow
    };

    private sealed class TestDbContextFactory(DbContextOptions<AppDbContext> options)
        : IDbContextFactory<AppDbContext>
    {
        public AppDbContext CreateDbContext() => new(options);

        public Task<AppDbContext> CreateDbContextAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(CreateDbContext());
    }

    private sealed record TestCurrentUser(Guid UserId) : ICurrentUser;
}
