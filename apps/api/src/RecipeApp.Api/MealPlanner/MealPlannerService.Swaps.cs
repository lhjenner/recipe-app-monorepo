using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.MealPlanner;

public sealed partial class MealPlannerService
{
    public async Task<(MealPlannerRangeResponse? Result, int Status)> SwapDaysAsync(
        SwapMealPlanDaysRequest request,
        CancellationToken cancellationToken)
    {
        if (request.SourceDate == request.TargetDate)
            return (await GetRangeAsync(request.SourceDate, request.SourceDate, cancellationToken),
                StatusCodes.Status200OK);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var source = await db.MealPlanDays.Include(item => item.Occurrences)
                .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId && item.Date == request.SourceDate,
                    cancellationToken);
            var target = await db.MealPlanDays.Include(item => item.Occurrences)
                .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId && item.Date == request.TargetDate,
                    cancellationToken);
            if (!CheckDayVersion(source, request.SourceVersion)
                || !CheckDayVersion(target, request.TargetVersion))
                return (null, StatusCodes.Status409Conflict);

            StageDayPositions(source, target);
            await db.SaveChangesAsync(cancellationToken);
            var now = timeProvider.GetUtcNow().UtcDateTime;
            (source, target) = SwapDayData(db, source, target, request.SourceDate, request.TargetDate, now);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            var from = request.SourceDate <= request.TargetDate ? request.SourceDate : request.TargetDate;
            var to = request.SourceDate <= request.TargetDate ? request.TargetDate : request.SourceDate;
            return (await ReadRangeAsync(db, from, to, cancellationToken), StatusCodes.Status200OK);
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

    public async Task<(MealPlannerRangeResponse? Result, int Status)> SwapRecipesAsync(
        SwapMealPlanRecipesRequest request,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var occurrences = await db.MealPlanRecipeOccurrences
                .Include(item => item.Day)
                .Where(item => item.OwnerUserId == _ownerId
                    && (item.Id == request.SourceOccurrenceId || item.Id == request.TargetOccurrenceId))
                .ToListAsync(cancellationToken);
            var source = occurrences.SingleOrDefault(item => item.Id == request.SourceOccurrenceId);
            var target = occurrences.SingleOrDefault(item => item.Id == request.TargetOccurrenceId);
            if (source is null || target is null)
                return (null, StatusCodes.Status404NotFound);
            if (source.Id == target.Id)
            {
                var date = source.Day!.Date;
                return (await ReadRangeAsync(db, date, date, cancellationToken), StatusCodes.Status200OK);
            }
            if (!CheckDayVersion(source.Day, request.SourceVersion)
                || !CheckDayVersion(target.Day, request.TargetVersion))
                return (null, StatusCodes.Status409Conflict);

            var sourceDay = source.Day!;
            var targetDay = target.Day!;
            var sourcePosition = source.Position;
            var targetPosition = target.Position;
            var sourceMealType = source.MealType;
            var targetMealType = target.MealType;
            source.Position = -1;
            target.Position = -2;
            await db.SaveChangesAsync(cancellationToken);

            source.DayId = targetDay.Id;
            source.Position = targetPosition;
            source.MealType = targetMealType;
            target.DayId = sourceDay.Id;
            target.Position = sourcePosition;
            target.MealType = sourceMealType;
            source.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
            target.UpdatedAtUtc = source.UpdatedAtUtc;
            TouchDay(sourceDay, source.UpdatedAtUtc);
            if (targetDay.Id != sourceDay.Id)
                TouchDay(targetDay, source.UpdatedAtUtc);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            var from = sourceDay.Date <= targetDay.Date ? sourceDay.Date : targetDay.Date;
            var to = sourceDay.Date <= targetDay.Date ? targetDay.Date : sourceDay.Date;
            return (await ReadRangeAsync(db, from, to, cancellationToken), StatusCodes.Status200OK);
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

    public async Task<(MealPlannerRangeResponse? Result, int Status)> SwapNotesAsync(
        SwapMealPlanNotesRequest request,
        CancellationToken cancellationToken)
    {
        if (request.SourceDate == request.TargetDate)
            return (await GetRangeAsync(request.SourceDate, request.SourceDate, cancellationToken),
                StatusCodes.Status200OK);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var source = await db.MealPlanDays
                .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId && item.Date == request.SourceDate,
                    cancellationToken);
            var target = await db.MealPlanDays
                .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId && item.Date == request.TargetDate,
                    cancellationToken);
            if (!CheckDayVersion(source, request.SourceVersion)
                || !CheckDayVersion(target, request.TargetVersion))
                return (null, StatusCodes.Status409Conflict);

            var now = timeProvider.GetUtcNow().UtcDateTime;
            var sourceNote = source?.Note;
            if (source is null)
            {
                source = NewDay(request.SourceDate);
                db.MealPlanDays.Add(source);
            }
            if (target is null)
            {
                target = NewDay(request.TargetDate);
                db.MealPlanDays.Add(target);
            }
            source.Note = target.Note;
            target.Note = sourceNote;
            TouchDay(source, now);
            TouchDay(target, now);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            var from = request.SourceDate <= request.TargetDate ? request.SourceDate : request.TargetDate;
            var to = request.SourceDate <= request.TargetDate ? request.TargetDate : request.SourceDate;
            return (await ReadRangeAsync(db, from, to, cancellationToken), StatusCodes.Status200OK);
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

    private static void StageDayPositions(MealPlanDay? source, MealPlanDay? target)
    {
        SetTemporaryPositions(source?.Occurrences);
        SetTemporaryPositions(target?.Occurrences);
    }

    private static void SetTemporaryPositions(IEnumerable<MealPlanRecipeOccurrence>? occurrences)
    {
        if (occurrences is null)
            return;
        var index = 0;
        foreach (var occurrence in occurrences.OrderBy(item => item.Position))
            occurrence.Position = -(++index);
    }

    private (MealPlanDay Source, MealPlanDay Target) SwapDayData(
        AppDbContext db,
        MealPlanDay? source,
        MealPlanDay? target,
        DateOnly sourceDate,
        DateOnly targetDate,
        DateTime now)
    {
        var sourceNote = source?.Note;
        var targetNote = target?.Note;
        var sourceOccurrences = source?.Occurrences.ToList() ?? [];
        var targetOccurrences = target?.Occurrences.ToList() ?? [];
        source ??= NewDay(sourceDate);
        target ??= NewDay(targetDate);
        if (db.Entry(source).State == EntityState.Detached)
            db.MealPlanDays.Add(source);
        if (db.Entry(target).State == EntityState.Detached)
            db.MealPlanDays.Add(target);

        foreach (var occurrence in sourceOccurrences)
            source.Occurrences.Remove(occurrence);
        foreach (var occurrence in targetOccurrences)
            target.Occurrences.Remove(occurrence);

        MoveOccurrences(targetOccurrences, source, now);
        MoveOccurrences(sourceOccurrences, target, now);
        source.Note = targetNote;
        target.Note = sourceNote;
        TouchDay(source, now);
        TouchDay(target, now);
        return (source, target);
    }

    private static void MoveOccurrences(
        IReadOnlyList<MealPlanRecipeOccurrence> occurrences,
        MealPlanDay destination,
        DateTime now)
    {
        foreach (var mealType in new[] { MealPlanMealType.Lunch, MealPlanMealType.Dinner })
        {
            var mealOccurrences = occurrences
                .Where(item => item.MealType == mealType)
                .OrderBy(item => item.Position)
                .ToArray();
            for (var index = 0; index < mealOccurrences.Length; index++)
            {
                var occurrence = mealOccurrences[index];
                occurrence.DayId = destination.Id;
                occurrence.Day = destination;
                occurrence.Position = index;
                occurrence.UpdatedAtUtc = now;
                destination.Occurrences.Add(occurrence);
            }
        }
    }
}
