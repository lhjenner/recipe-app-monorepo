using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Grocery;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.MealPlanner;

public sealed partial class MealPlannerService
{
    public async Task<(MealPlannerClearPreviewResponse? Result, int Status)> GetClearPreviewAsync(
        DateOnly start,
        DateOnly end,
        CancellationToken cancellationToken)
    {
        if (!IsValidWeek(start, end))
            return (null, StatusCodes.Status400BadRequest);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var plan = await ReadRangeAsync(db, start, end, cancellationToken);
        var groceryList = await db.GroceryLists.AsNoTracking()
            .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId, cancellationToken);
        if (groceryList is null)
            return (new MealPlannerClearPreviewResponse(start, end, plan, null, []),
                StatusCodes.Status200OK);

        var occurrences = plan.Days.SelectMany(day => day.Occurrences).ToDictionary(item => item.Id);
        var occurrenceIds = occurrences.Keys.ToArray();
        if (occurrenceIds.Length == 0)
            return (new MealPlannerClearPreviewResponse(start, end, plan, groceryList.Version, []),
                StatusCodes.Status200OK);

        var additions = await db.GroceryRecipeAdditions.AsNoTracking()
            .Where(item => item.OwnerUserId == _ownerId
                && item.GroceryListId == groceryList.Id
                && item.MealPlanRecipeOccurrenceId != null
                && occurrenceIds.Contains(item.MealPlanRecipeOccurrenceId.Value))
            .Select(item => new { item.Id, OccurrenceId = item.MealPlanRecipeOccurrenceId!.Value })
            .ToListAsync(cancellationToken);
        var additionIds = additions.Select(item => item.Id).ToArray();
        var outstandingCounts = await db.GroceryContributions.AsNoTracking()
            .Where(item => item.OwnerUserId == _ownerId
                && item.GroceryListId == groceryList.Id
                && item.State == GroceryContributionState.Outstanding
                && item.RecipeAdditionId != null
                && additionIds.Contains(item.RecipeAdditionId.Value))
            .GroupBy(item => item.RecipeAdditionId)
            .Select(group => new { AdditionId = group.Key!.Value, Count = group.Count() })
            .ToListAsync(cancellationToken);
        var countsByAddition = outstandingCounts.ToDictionary(item => item.AdditionId, item => item.Count);
        var matches = additions
            .Where(item => countsByAddition.ContainsKey(item.Id) && occurrences.ContainsKey(item.OccurrenceId))
            .GroupBy(item => item.OccurrenceId)
            .Select(group =>
            {
                var occurrence = occurrences[group.Key];
                return new MealPlannerGroceryRemovalMatch(
                    occurrence.Id,
                    occurrence.RecipeId,
                    occurrence.Name,
                    group.Sum(item => countsByAddition[item.Id]));
            })
            .OrderBy(item => item.RecipeName, StringComparer.Ordinal)
            .ToArray();

        return (new MealPlannerClearPreviewResponse(start, end, plan, groceryList.Version, matches),
            StatusCodes.Status200OK);
    }

    public async Task<(MealPlannerRangeResponse? Result, int Status, string? Error)> ClearWeekAsync(
        ClearMealPlannerWeekRequest request,
        CancellationToken cancellationToken)
    {
        if (!IsValidWeek(request.Start, request.End)
            || request.ExpectedDays is null
            || request.ExpectedDays.Count != 7
            || request.ExpectedDays.Select(item => item.Date).Distinct().Count() != 7)
            return (null, StatusCodes.Status400BadRequest,
                "A clear range must contain exactly seven consecutive dates.");

        var dates = Enumerable.Range(0, 7).Select(index => request.Start.AddDays(index)).ToArray();
        if (dates.Any(date => !request.ExpectedDays.Any(item => item.Date == date)))
            return (null, StatusCodes.Status400BadRequest,
                "Expected day versions must cover the selected week.");

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await LockPlannerWeekAsync(db, request.Start, request.End, cancellationToken);
            var days = await db.MealPlanDays.Include(item => item.Occurrences)
                .Where(item => item.OwnerUserId == _ownerId && dates.Contains(item.Date))
                .ToDictionaryAsync(item => item.Date, cancellationToken);
            foreach (var date in dates)
            {
                var expected = request.ExpectedDays.Single(item => item.Date == date).Version;
                if (!CheckDayVersion(days.TryGetValue(date, out var day) ? day : null, expected))
                    return (null, StatusCodes.Status409Conflict,
                        "A planner day changed. Refresh the selected week before clearing it.");
            }

            var insertedDays = new List<MealPlanDay>();
            foreach (var date in dates)
            {
                if (days.ContainsKey(date))
                    continue;
                var day = NewDay(date);
                db.MealPlanDays.Add(day);
                days.Add(date, day);
                insertedDays.Add(day);
            }
            if (insertedDays.Count > 0)
                await db.SaveChangesAsync(cancellationToken);

            var now = timeProvider.GetUtcNow().UtcDateTime;
            if (request.RemoveGroceryContributions)
            {
                var groceryList = await db.GroceryLists
                    .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId, cancellationToken);
                if (groceryList?.Version != request.ExpectedGroceryListVersion)
                    return (null, StatusCodes.Status409Conflict,
                        "The Grocery List changed. Review the clear-week action again.");

                if (groceryList is not null)
                {
                    var occurrenceIds = days.Values.SelectMany(day => day.Occurrences)
                        .Select(item => item.Id)
                        .ToArray();
                    var additionIds = await db.GroceryRecipeAdditions
                        .Where(item => item.OwnerUserId == _ownerId
                            && item.GroceryListId == groceryList.Id
                            && item.MealPlanRecipeOccurrenceId != null
                            && occurrenceIds.Contains(item.MealPlanRecipeOccurrenceId.Value))
                        .Select(item => item.Id)
                        .ToArrayAsync(cancellationToken);
                    var contributions = await db.GroceryContributions
                        .Include(item => item.GroceryItem)
                            .ThenInclude(item => item!.Contributions)
                        .Where(item => item.OwnerUserId == _ownerId
                            && item.GroceryListId == groceryList.Id
                            && item.State == GroceryContributionState.Outstanding
                            && item.RecipeAdditionId != null
                            && additionIds.Contains(item.RecipeAdditionId.Value))
                        .ToListAsync(cancellationToken);
                    var removalError = GroceryRecipeContributionRemoval.CancelOutstanding(
                        contributions, now, out var affectedItems);
                    if (removalError is not null)
                        return (null, StatusCodes.Status409Conflict, removalError);
                    if (affectedItems.Count > 0)
                        GroceryMutationPersistence.TouchList(db, groceryList, now);
                }
            }

            foreach (var day in days.Values)
            {
                day.Note = null;
                db.MealPlanRecipeOccurrences.RemoveRange(day.Occurrences);
                TouchDay(day, now);
            }
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (await ReadRangeAsync(db, request.Start, request.End, cancellationToken),
                StatusCodes.Status200OK, null);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict,
                "The planner or Grocery List changed. Review the clear-week action again.");
        }
        catch (DbUpdateException exception) when (IsUniqueConflict(exception))
        {
            return (null, StatusCodes.Status409Conflict,
                "A planner day was created elsewhere. Refresh the selected week before clearing it.");
        }
    }

    private static bool IsValidWeek(DateOnly start, DateOnly end) =>
        end.DayNumber - start.DayNumber == 6;

    private async Task LockPlannerWeekAsync(
        AppDbContext db,
        DateOnly start,
        DateOnly end,
        CancellationToken cancellationToken)
    {
        await db.MealPlanDays
            .FromSqlInterpolated($"""
                SELECT *, xmin FROM "MealPlanDays"
                WHERE "OwnerUserId" = {_ownerId}
                    AND "Date" >= {start}
                    AND "Date" <= {end}
                FOR UPDATE
                """)
            .ToListAsync(cancellationToken);

        await db.MealPlanRecipeOccurrences
            .FromSqlInterpolated($"""
                SELECT *, xmin FROM "MealPlanRecipeOccurrences"
                WHERE "OwnerUserId" = {_ownerId}
                    AND "DayId" IN (
                        SELECT "Id" FROM "MealPlanDays"
                        WHERE "OwnerUserId" = {_ownerId}
                            AND "Date" >= {start}
                            AND "Date" <= {end}
                    )
                FOR UPDATE
                """)
            .ToListAsync(cancellationToken);
    }
}
