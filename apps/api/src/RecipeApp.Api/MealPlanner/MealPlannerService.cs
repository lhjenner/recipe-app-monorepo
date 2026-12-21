using Microsoft.EntityFrameworkCore;
using Npgsql;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.MealPlanner;

public sealed partial class MealPlannerService(
    IDbContextFactory<AppDbContext> dbFactory,
    ICurrentUser currentUser,
    TimeProvider timeProvider) : IMealPlannerService
{
    private readonly Guid _ownerId = currentUser.UserId;

    public async Task<MealPlannerRangeResponse> GetRangeAsync(
        DateOnly from,
        DateOnly to,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        return await ReadRangeAsync(db, from, to, cancellationToken);
    }

    public async Task<MealPlannerPreferenceResponse> GetPreferenceAsync(CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var preference = await db.MealPlannerPreferences.AsNoTracking()
            .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId, cancellationToken);
        return preference is null
            ? new MealPlannerPreferenceResponse(MealPlannerWeekday.Saturday, 0)
            : new MealPlannerPreferenceResponse(preference.WeekStart, preference.Version);
    }

    public async Task<(MealPlannerPreferenceResponse? Result, int Status)> UpdatePreferenceAsync(
        UpdateMealPlannerPreferenceRequest request,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var preference = await db.MealPlannerPreferences
            .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId, cancellationToken);
        var now = timeProvider.GetUtcNow().UtcDateTime;

        if (preference is null)
        {
            if (request.Version is not null && request.Version != 0)
                return (null, StatusCodes.Status409Conflict);
            preference = new MealPlannerPreference
            {
                OwnerUserId = _ownerId,
                WeekStart = request.WeekStart,
                CreatedAtUtc = now,
                UpdatedAtUtc = now
            };
            db.MealPlannerPreferences.Add(preference);
        }
        else
        {
            if (request.Version is null || preference.Version != request.Version)
                return (null, StatusCodes.Status409Conflict);
            preference.WeekStart = request.WeekStart;
            preference.UpdatedAtUtc = now;
        }

        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return (new MealPlannerPreferenceResponse(preference.WeekStart, preference.Version),
                StatusCodes.Status200OK);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict);
        }
        catch (DbUpdateException exception) when (IsUniqueConflict(exception))
        {
            return (null, StatusCodes.Status409Conflict);
        }
    }

    private MealPlanDay NewDay(DateOnly date)
    {
        var now = timeProvider.GetUtcNow().UtcDateTime;
        return new MealPlanDay
        {
            OwnerUserId = _ownerId,
            Date = date,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
    }

    private static bool CheckDayVersion(MealPlanDay? day, uint? expectedVersion) =>
        day is null
            ? expectedVersion is null or 0
            : expectedVersion is not null && day.Version == expectedVersion;

    private static void TouchDay(MealPlanDay day, DateTime now) => day.UpdatedAtUtc = now;

    private static bool IsUniqueConflict(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "IX_MealPlanDays_OwnerUserId_Date"
            or "IX_MealPlanRecipeOccurrences_Day_MealType_Position"
                or "IX_MealPlannerPreferences_OwnerUserId"
        };

    private async Task<MealPlanDayResponse?> ReadDayAsync(
        AppDbContext db,
        DateOnly date,
        CancellationToken cancellationToken)
    {
        var range = await ReadRangeAsync(db, date, date, cancellationToken);
        return range.Days.Single();
    }

    private async Task<MealPlannerRangeResponse> ReadRangeAsync(
        AppDbContext db,
        DateOnly from,
        DateOnly to,
        CancellationToken cancellationToken)
    {
        var days = await db.MealPlanDays.AsNoTracking()
            .Include(item => item.Occurrences)
            .Where(item => item.OwnerUserId == _ownerId && item.Date >= from && item.Date <= to)
            .ToListAsync(cancellationToken);

        var dayByDate = days.ToDictionary(item => item.Date);
        var recipeIds = days.SelectMany(item => item.Occurrences)
            .Select(item => item.RecipeId)
            .Distinct()
            .ToArray();
        var recipes = await db.Recipes.AsNoTracking()
            .Where(recipe => recipe.OwnerUserId == _ownerId && recipeIds.Contains(recipe.Id))
            .ToDictionaryAsync(recipe => recipe.Id, cancellationToken);

        var responses = new List<MealPlanDayResponse>();
        for (var date = from; date <= to; date = date.AddDays(1))
        {
            if (!dayByDate.TryGetValue(date, out var day))
            {
                responses.Add(new MealPlanDayResponse(null, date, null, null, []));
                continue;
            }

            var occurrences = day.Occurrences
                .OrderBy(item => item.MealType == MealPlanMealType.Lunch ? 0 : 1)
                .ThenBy(item => item.Position)
                .Select(item =>
                {
                    if (!recipes.TryGetValue(item.RecipeId, out var recipe))
                        return new MealPlanRecipeOccurrenceResponse(
                        item.Id, item.RecipeId, item.LastKnownRecipeName, false, false, item.MealType, item.Position);
                    return new MealPlanRecipeOccurrenceResponse(
                        item.Id, item.RecipeId, recipe.Name, recipe.IsArchived, true, item.MealType, item.Position);
                })
                .ToList();
            responses.Add(new MealPlanDayResponse(day.Id, day.Date, day.Note, day.Version, occurrences));
        }
        return new MealPlannerRangeResponse(from, to, responses);
    }
}
