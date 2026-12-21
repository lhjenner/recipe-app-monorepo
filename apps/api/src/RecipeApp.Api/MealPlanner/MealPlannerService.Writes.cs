using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.MealPlanner;

public sealed partial class MealPlannerService
{
    public async Task<(MealPlanDayResponse? Result, int Status)> AddRecipeAsync(
        DateOnly date,
        AddMealPlanRecipeRequest request,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await db.Recipes.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == request.RecipeId
                && item.OwnerUserId == _ownerId
                && !item.IsArchived,
                cancellationToken);
        if (recipe is null)
            return (null, StatusCodes.Status404NotFound);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var day = await db.MealPlanDays.Include(item => item.Occurrences)
                .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId && item.Date == date,
                    cancellationToken);
            if (!CheckDayVersion(day, request.ExpectedVersion))
                return (null, StatusCodes.Status409Conflict);
            if (day is null)
            {
                day = NewDay(date);
                db.MealPlanDays.Add(day);
            }

            var now = timeProvider.GetUtcNow().UtcDateTime;
            day.Occurrences.Add(new MealPlanRecipeOccurrence
            {
                OwnerUserId = _ownerId,
                DayId = day.Id,
                RecipeId = recipe.Id,
                LastKnownRecipeName = recipe.Name,
                MealType = request.MealType,
                Position = day.Occurrences
                    .Where(item => item.MealType == request.MealType)
                    .Select(item => item.Position)
                    .DefaultIfEmpty(-1)
                    .Max() + 1,
                CreatedAtUtc = now,
                UpdatedAtUtc = now
            });
            TouchDay(day, now);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (await ReadDayAsync(db, date, cancellationToken), StatusCodes.Status200OK);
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

    public async Task<(MealPlannerRangeResponse? Result, int Status)> MoveRecipeAsync(
        MoveMealPlanRecipeRequest request,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var occurrence = await db.MealPlanRecipeOccurrences
                .Include(item => item.Day)
                    .ThenInclude(day => day!.Occurrences)
                .SingleOrDefaultAsync(item => item.Id == request.OccurrenceId && item.OwnerUserId == _ownerId,
                    cancellationToken);
            if (occurrence?.Day is not { } sourceDay)
                return (null, StatusCodes.Status404NotFound);
            if (!CheckDayVersion(sourceDay, request.SourceVersion))
                return (null, StatusCodes.Status409Conflict);
            if (sourceDay.Date == request.TargetDate
                && occurrence.MealType == request.TargetMealType)
                return (await ReadRangeAsync(db, request.TargetDate, request.TargetDate, cancellationToken),
                    StatusCodes.Status200OK);

            var targetDay = await db.MealPlanDays.Include(item => item.Occurrences)
                .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId && item.Date == request.TargetDate,
                    cancellationToken);
            if (!CheckDayVersion(targetDay, request.TargetVersion))
                return (null, StatusCodes.Status409Conflict);
            if (targetDay is not null
                && targetDay.Occurrences.Any(item => item.MealType == request.TargetMealType))
                return (null, StatusCodes.Status409Conflict);

            if (sourceDay.Date == request.TargetDate)
                targetDay = sourceDay;
            targetDay ??= NewDay(request.TargetDate);
            if (db.Entry(targetDay).State == EntityState.Detached)
                db.MealPlanDays.Add(targetDay);

            sourceDay.Occurrences.Remove(occurrence);
            var remaining = sourceDay.Occurrences
                .Where(item => item.MealType == occurrence.MealType)
                .OrderBy(item => item.Position)
                .ToArray();
            for (var index = 0; index < remaining.Length; index++)
                remaining[index].Position = -(index + 1);
            occurrence.DayId = targetDay.Id;
            occurrence.Day = targetDay;
            occurrence.MealType = request.TargetMealType;
            occurrence.Position = targetDay.Occurrences
                .Count(item => item.MealType == request.TargetMealType);
            occurrence.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
            targetDay.Occurrences.Add(occurrence);
            await db.SaveChangesAsync(cancellationToken);
            for (var index = 0; index < remaining.Length; index++)
                remaining[index].Position = index;
            TouchDay(sourceDay, occurrence.UpdatedAtUtc);
            TouchDay(targetDay, occurrence.UpdatedAtUtc);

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

    public async Task<(MealPlanDayResponse? Result, int Status)> RemoveRecipeAsync(
        DateOnly date,
        RemoveMealPlanRecipeRequest request,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var day = await db.MealPlanDays.Include(item => item.Occurrences)
                .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId && item.Date == date,
                    cancellationToken);
            if (!CheckDayVersion(day, request.ExpectedVersion))
                return (null, StatusCodes.Status409Conflict);
            if (day is null)
                return (null, StatusCodes.Status404NotFound);

            var occurrence = day.Occurrences.SingleOrDefault(item => item.Id == request.OccurrenceId);
            if (occurrence is null)
                return (null, StatusCodes.Status404NotFound);

            db.MealPlanRecipeOccurrences.Remove(occurrence);
            var remaining = day.Occurrences.Where(item => item.Id != occurrence.Id)
                .Where(item => item.MealType == occurrence.MealType)
                .OrderBy(item => item.Position)
                .ToArray();
            for (var index = 0; index < remaining.Length; index++)
                remaining[index].Position = -(index + 1);
            await db.SaveChangesAsync(cancellationToken);
            for (var index = 0; index < remaining.Length; index++)
                remaining[index].Position = index;
            TouchDay(day, timeProvider.GetUtcNow().UtcDateTime);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (await ReadDayAsync(db, date, cancellationToken), StatusCodes.Status200OK);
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

    public async Task<(MealPlanDayResponse? Result, int Status)> UpdateNoteAsync(
        DateOnly date,
        UpdateMealPlanNoteRequest request,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var day = await db.MealPlanDays.Include(item => item.Occurrences)
                .SingleOrDefaultAsync(item => item.OwnerUserId == _ownerId && item.Date == date,
                    cancellationToken);
            if (!CheckDayVersion(day, request.ExpectedVersion))
                return (null, StatusCodes.Status409Conflict);
            if (day is null)
            {
                day = NewDay(date);
                db.MealPlanDays.Add(day);
            }
            day.Note = string.IsNullOrWhiteSpace(request.Note) ? null : request.Note;
            TouchDay(day, timeProvider.GetUtcNow().UtcDateTime);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (await ReadDayAsync(db, date, cancellationToken), StatusCodes.Status200OK);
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
}
