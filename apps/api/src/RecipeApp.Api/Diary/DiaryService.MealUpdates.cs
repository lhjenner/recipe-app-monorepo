using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Diary;

public sealed partial class DiaryService
{
    public async Task<(DiaryMealResponse? Result, int Status, Dictionary<string, string[]>? Errors)> UpdateMealAsync(
        Guid mealId, UpdateDiaryMealRequest request, CancellationToken cancellationToken)
    {
        var errors = ValidateMealDate(request.DiaryDate);
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meal = await db.DiaryMeals.Include(item => item.Entries).Include(item => item.Profile)
            .SingleOrDefaultAsync(item => item.Id == mealId && item.OwnerUserId == _ownerId, cancellationToken);
        if (meal is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (meal.Profile?.ArchivedAtUtc is not null)
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["profile"] = ["Restore the profile before editing records."] });
        if (meal.Version != request.Version)
            return (null, StatusCodes.Status409Conflict, null);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        if (request.Entries is not null)
        {
            var (status, entryErrors) = await UpdateMealEntriesAsync(db, meal, request.Entries, now, cancellationToken);
            if (status != StatusCodes.Status200OK)
                return (null, status, entryErrors);
        }
        meal.DiaryDate = request.DiaryDate;
        meal.LocalTime = request.LocalTime;
        TouchMeal(db, meal, now);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            var ordered = await db.DiaryMeals.AsNoTracking()
                .Where(item => item.ProfileId == meal.ProfileId && item.OwnerUserId == _ownerId && item.DiaryDate == meal.DiaryDate)
                .OrderBy(item => item.LocalTime).ThenBy(item => item.Id).ToListAsync(cancellationToken);
            var response = ToMeal(meal, ordered.FindIndex(item => item.Id == meal.Id) + 1);
            await transaction.CommitAsync(cancellationToken);
            return (response, StatusCodes.Status200OK, null);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict, null);
        }
    }

    private async Task<(int Status, Dictionary<string, string[]>? Errors)> UpdateMealEntriesAsync(
        AppDbContext db, DiaryMeal meal, IReadOnlyList<DiaryMealEntryUpdateRequest> updates,
        DateTime now, CancellationToken cancellationToken)
    {
        if (updates.Count == 0 || updates.Any(item => item is null || item.Entry is null))
            return (StatusCodes.Status400BadRequest, new() { ["entries"] = ["Provide at least one valid entry."] });
        var existing = meal.Entries.ToDictionary(entry => entry.Id);
        var ids = updates.Select(item => item.Id).OfType<Guid>().ToArray();
        if (ids.Distinct().Count() != ids.Length || ids.Any(id => !existing.ContainsKey(id)))
            return (StatusCodes.Status400BadRequest, new() { ["entries"] = ["Entry IDs must be unique and belong to this meal."] });

        var errors = new Dictionary<string, string[]>();
        for (var index = 0; index < updates.Count; index++)
        {
            var update = updates[index];
            var original = update.Id is Guid id ? existing[id] : null;
            if (original is not null && original.Version != update.Entry.Version)
                return (StatusCodes.Status409Conflict, null);
            if (!Enum.IsDefined(update.Entry.Kind))
            {
                errors[$"entries[{index}].entry.kind"] = ["Choose a valid food type."];
                continue;
            }
            if (string.IsNullOrWhiteSpace(update.Entry.DisplayDescription) || update.Entry.DisplayDescription.Trim().Length > 200)
                errors[$"entries[{index}].entry.displayDescription"] = ["Provide a description of at most 200 characters."];
            Dictionary<string, string[]> validation;
            if (original is not null && HasSameNutritionInputs(original, update.Entry))
            {
                update.Entry.EnergySnapshotJson = original.EnergySnapshotJson;
                update.Entry.CalculationSnapshotJson = original.CalculationSnapshotJson;
                update.Entry.Completeness = original.Completeness;
                continue;
            }
            if (original is not null && HasSameSource(original, update.Entry))
                validation = DiaryEntryCalculator.ValidateHistoricalCorrection(update.Entry, original);
            else
                validation = await ValidateEntriesAsync(db, [update.Entry], cancellationToken);
            foreach (var (field, messages) in validation)
                errors[field.StartsWith("entries[0]", StringComparison.Ordinal)
                    ? field.Replace("entries[0]", $"entries[{index}].entry", StringComparison.Ordinal)
                    : $"entries[{index}].entry.{field}"] = messages;
        }
        if (errors.Count > 0)
            return (StatusCodes.Status400BadRequest, errors);

        foreach (var removed in existing.Values.Where(entry => !ids.Contains(entry.Id)))
        {
            meal.Entries.Remove(removed);
            db.DiaryEntries.Remove(removed);
        }
        foreach (var update in updates)
        {
            if (update.Id is Guid id)
            {
                if (!IsUnchangedEntry(existing[id], update.Entry))
                    ApplyEntryWrite(existing[id], update.Entry, now);
            }
            else
                db.DiaryEntries.Add(ToEntry(meal, update.Entry, now));
        }
        return (StatusCodes.Status200OK, null);
    }

    private static bool IsUnchangedEntry(DiaryEntry original, DiaryEntryWriteRequest update) =>
        HasSameNutritionInputs(original, update)
        && string.Equals(original.DisplayDescription.Trim(), update.DisplayDescription?.Trim(), StringComparison.OrdinalIgnoreCase);

    private static bool HasSameNutritionInputs(DiaryEntry original, DiaryEntryWriteRequest update) =>
        HasSameSource(original, update) && original.RequestedAmountJson == update.RequestedAmountJson;

    private static bool HasSameSource(DiaryEntry original, DiaryEntryWriteRequest update) =>
        original.Kind == update.Kind && original.IngredientId == update.IngredientId && original.RecipeId == update.RecipeId;

    private static void ApplyEntryWrite(DiaryEntry entry, DiaryEntryWriteRequest request, DateTime now)
    {
        entry.Kind = request.Kind;
        entry.IngredientId = request.IngredientId;
        entry.RecipeId = request.RecipeId;
        entry.DisplayDescription = request.DisplayDescription.Trim();
        entry.RequestedAmountJson = request.RequestedAmountJson;
        entry.EnergySnapshotJson = request.EnergySnapshotJson;
        entry.Completeness = request.Completeness;
        entry.CalculationSnapshotJson = request.CalculationSnapshotJson;
        entry.UpdatedAtUtc = now;
    }

    private static void TouchMeal(AppDbContext db, DiaryMeal meal, DateTime now)
    {
        meal.UpdatedAtUtc = now;
        db.Entry(meal).Property(item => item.UpdatedAtUtc).IsModified = true;
    }
}
