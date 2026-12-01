using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Diary;

public sealed class DiaryService(
    IDbContextFactory<AppDbContext> dbFactory,
    ICurrentUser currentUser,
    TimeProvider timeProvider) : IDiaryService
{
    private readonly Guid _ownerId = currentUser.UserId;

    public async Task<(DiaryProfileListResponse? Result, Dictionary<string, string[]>? Errors)> ListAsync(
        bool includeArchived,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var profiles = await db.DiaryProfiles.AsNoTracking()
            .Where(profile => profile.OwnerUserId == _ownerId)
            .Where(profile => includeArchived || profile.ArchivedAtUtc == null)
            .OrderBy(profile => profile.DisplayName)
            .Select(profile => new DiaryProfileResponse(
                profile.Id, profile.DisplayName, profile.ArchivedAtUtc, profile.Version))
            .ToListAsync(cancellationToken);
        return (new DiaryProfileListResponse(profiles), null);
    }

    public async Task<(DiaryProfileResponse? Result, int Status, Dictionary<string, string[]>? Errors)> CreateAsync(
        CreateDiaryProfileRequest request,
        CancellationToken cancellationToken)
    {
        var nameErrors = ValidateProfileName(request.DisplayName);
        if (nameErrors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, nameErrors);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var displayName = ToTitleCase(request.DisplayName);
        var normalized = Normalize(displayName);
        if (await db.DiaryProfiles.AnyAsync(profile =>
                profile.OwnerUserId == _ownerId && profile.NormalizedName == normalized, cancellationToken))
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["displayName"] = ["A profile with this name already exists."] });

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var profile = new DiaryProfile
        {
            OwnerUserId = _ownerId,
            DisplayName = displayName,
            NormalizedName = normalized,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        db.DiaryProfiles.Add(profile);
        await SaveAsync(db, cancellationToken);
        return (ToProfile(profile), StatusCodes.Status201Created, null);
    }

    public async Task<(DiaryProfileResponse? Result, int Status, Dictionary<string, string[]>? Errors)> RenameAsync(
        Guid id,
        RenameDiaryProfileRequest request,
        CancellationToken cancellationToken)
    {
        var nameErrors = ValidateProfileName(request.DisplayName);
        if (nameErrors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, nameErrors);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var profile = await db.DiaryProfiles
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerUserId == _ownerId, cancellationToken);
        if (profile is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (profile.Version != request.Version)
            return (null, StatusCodes.Status409Conflict, null);

        var displayName = ToTitleCase(request.DisplayName);
        var normalized = Normalize(displayName);
        if (await db.DiaryProfiles.AnyAsync(item =>
                item.OwnerUserId == _ownerId && item.Id != id && item.NormalizedName == normalized, cancellationToken))
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["displayName"] = ["A profile with this name already exists."] });

        profile.DisplayName = displayName;
        profile.NormalizedName = normalized;
        profile.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        try
        {
            await SaveAsync(db, cancellationToken);
            return (ToProfile(profile), StatusCodes.Status200OK, null);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict, null);
        }
    }

    public async Task<(bool Success, int Status)> ArchiveAsync(Guid id, CancellationToken cancellationToken) =>
        await SetArchivedAsync(id, true, cancellationToken);

    public async Task<(bool Success, int Status)> RestoreAsync(Guid id, CancellationToken cancellationToken) =>
        await SetArchivedAsync(id, false, cancellationToken);

    private async Task<(bool Success, int Status)> SetArchivedAsync(
        Guid id,
        bool archived,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var profile = await db.DiaryProfiles
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerUserId == _ownerId, cancellationToken);
        if (profile is null)
            return (false, StatusCodes.Status404NotFound);
        if (archived == (profile.ArchivedAtUtc is not null))
            return (true, StatusCodes.Status204NoContent);

        profile.ArchivedAtUtc = archived ? timeProvider.GetUtcNow().UtcDateTime : null;
        profile.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        try
        {
            await SaveAsync(db, cancellationToken);
            return (true, StatusCodes.Status204NoContent);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (false, StatusCodes.Status409Conflict);
        }
    }

    public async Task<DiaryDayResponse?> GetDayAsync(
        Guid profileId,
        DateOnly date,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var profile = await db.DiaryProfiles.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == profileId && item.OwnerUserId == _ownerId, cancellationToken);
        if (profile is null)
            return null;

        var meals = await db.DiaryMeals.AsNoTracking()
            .Include(meal => meal.Entries)
            .Where(meal => meal.ProfileId == profileId
                && meal.OwnerUserId == _ownerId
                && meal.DiaryDate == date)
            .OrderBy(meal => meal.LocalTime)
            .ThenBy(meal => meal.Id)
            .ToListAsync(cancellationToken);

        var mealResponses = meals.Select((meal, index) =>
            ToMeal(meal, index + 1)).ToList();
        var weight = await db.WeightRecords.AsNoTracking()
            .SingleOrDefaultAsync(item =>
                item.ProfileId == profileId
                && item.OwnerUserId == _ownerId
                && item.Date == date,
                cancellationToken);
        return new DiaryDayResponse(profileId, date, weight?.WeightKg, weight?.Version,
            mealResponses);
    }

    public async Task<(DiaryMealResponse? Result, int Status, Dictionary<string, string[]>? Errors)> CreateMealAsync(
        Guid profileId,
        CreateDiaryMealRequest request,
        CancellationToken cancellationToken)
    {
        var errors = ValidateMealDate(request.DiaryDate);
        if (request.Entries.Count == 0)
            errors["entries"] = ["A saved meal must contain at least one entry."];
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var profile = await db.DiaryProfiles
            .SingleOrDefaultAsync(item => item.Id == profileId && item.OwnerUserId == _ownerId, cancellationToken);
        if (profile is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (profile.ArchivedAtUtc is not null)
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["profile"] = ["Restore the profile before adding records."] });

        if (request.CommandId is Guid replayCommandId)
        {
            var receipt = await db.DiaryCommandReceipts.AsNoTracking()
                .SingleOrDefaultAsync(item =>
                    item.OwnerUserId == _ownerId
                    && item.ProfileId == profileId
                    && item.CommandId == replayCommandId,
                    cancellationToken);
            if (receipt is not null)
            {
                var replayed = JsonSerializer.Deserialize<DiaryMealResponse>(receipt.ResultJson);
                return replayed is null
                    ? (null, StatusCodes.Status409Conflict, null)
                    : (replayed, StatusCodes.Status201Created, null);
            }
        }

        var entryErrors = await ValidateEntriesAsync(db, request.Entries, cancellationToken);
        if (entryErrors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, entryErrors);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var meal = new DiaryMeal
        {
            OwnerUserId = _ownerId,
            ProfileId = profileId,
            DiaryDate = request.DiaryDate,
            LocalTime = request.LocalTime,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        db.DiaryMeals.Add(meal);
        foreach (var entryRequest in request.Entries)
        {
            db.DiaryEntries.Add(ToEntry(meal, entryRequest, now));
        }

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            await db.Entry(meal).Collection(item => item.Entries).LoadAsync(cancellationToken);
            var ordered = await db.DiaryMeals.AsNoTracking()
                .Where(item => item.ProfileId == profileId
                    && item.OwnerUserId == _ownerId
                    && item.DiaryDate == request.DiaryDate)
                .OrderBy(item => item.LocalTime)
                .ThenBy(item => item.Id)
                .ToListAsync(cancellationToken);
            var mealNumber = ordered.FindIndex(item => item.Id == meal.Id) + 1;
            var response = ToMeal(meal, mealNumber);

            if (request.CommandId is Guid commandId)
            {
                db.DiaryCommandReceipts.Add(new DiaryCommandReceipt
                {
                    OwnerUserId = _ownerId,
                    CommandId = commandId,
                    ProfileId = profileId,
                    ResultJson = JsonSerializer.Serialize(response),
                    CreatedAtUtc = now
                });
                await db.SaveChangesAsync(cancellationToken);
            }
            await transaction.CommitAsync(cancellationToken);
            return (response, StatusCodes.Status201Created, null);
        }
        catch (DbUpdateException)
        {
            await transaction.RollbackAsync(cancellationToken);
            throw;
        }
    }

    public async Task<(DiaryMealResponse? Result, int Status, Dictionary<string, string[]>? Errors)> UpdateMealAsync(
        Guid mealId,
        UpdateDiaryMealRequest request,
        CancellationToken cancellationToken)
    {
        var errors = ValidateMealDate(request.DiaryDate);
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meal = await db.DiaryMeals.Include(item => item.Entries)
            .Include(item => item.Profile)
            .SingleOrDefaultAsync(item => item.Id == mealId && item.OwnerUserId == _ownerId, cancellationToken);
        if (meal is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (meal.Profile?.ArchivedAtUtc is not null)
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["profile"] = ["Restore the profile before editing records."] });
        if (meal.Version != request.Version)
            return (null, StatusCodes.Status409Conflict, null);

        meal.DiaryDate = request.DiaryDate;
        meal.LocalTime = request.LocalTime;
        meal.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            var ordered = await db.DiaryMeals.AsNoTracking()
                .Where(item => item.ProfileId == meal.ProfileId
                    && item.OwnerUserId == _ownerId
                    && item.DiaryDate == meal.DiaryDate)
                .OrderBy(item => item.LocalTime)
                .ThenBy(item => item.Id)
                .ToListAsync(cancellationToken);
            var number = ordered.FindIndex(item => item.Id == meal.Id) + 1;
            return (ToMeal(meal, number), StatusCodes.Status200OK, null);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict, null);
        }
    }

    public async Task<(bool Success, int Status)> DeleteMealAsync(
        Guid mealId,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meal = await db.DiaryMeals.Include(item => item.Profile)
            .SingleOrDefaultAsync(item => item.Id == mealId && item.OwnerUserId == _ownerId, cancellationToken);
        if (meal is null)
            return (false, StatusCodes.Status404NotFound);
        if (meal.Profile?.ArchivedAtUtc is not null)
            return (false, StatusCodes.Status409Conflict);
        db.DiaryMeals.Remove(meal);
        await db.SaveChangesAsync(cancellationToken);
        return (true, StatusCodes.Status204NoContent);
    }

    private static DiaryProfileResponse ToProfile(DiaryProfile profile) =>
        new(profile.Id, profile.DisplayName, profile.ArchivedAtUtc, profile.Version);

    private static DiaryEntryResponse ToEntry(DiaryEntry entry) =>
        new(entry.Id, entry.Kind, entry.IngredientId, entry.RecipeId,
            entry.DisplayDescription, entry.RequestedAmountJson, entry.EnergySnapshotJson,
            entry.Completeness, entry.CalculationSnapshotJson, entry.Version);

    private static DiaryMealResponse ToMeal(DiaryMeal meal, int mealNumber) =>
        new(meal.Id, meal.DiaryDate, meal.LocalTime, mealNumber, meal.Version,
            meal.Entries.OrderBy(entry => entry.Id).Select(ToEntry).ToList());

    private static DiaryEntry ToEntry(DiaryMeal meal, DiaryEntryWriteRequest request, DateTime now) =>
        new()
        {
            OwnerUserId = meal.OwnerUserId,
            MealId = meal.Id,
            Meal = meal,
            Kind = request.Kind,
            IngredientId = request.IngredientId,
            RecipeId = request.RecipeId,
            DisplayDescription = request.DisplayDescription.Trim(),
            RequestedAmountJson = request.RequestedAmountJson,
            EnergySnapshotJson = request.EnergySnapshotJson,
            Completeness = request.Completeness,
            CalculationSnapshotJson = request.CalculationSnapshotJson,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };

    private static Dictionary<string, string[]> ValidateProfileName(string? name)
    {
        var errors = new Dictionary<string, string[]>();
        var trimmed = name?.Trim();
        if (string.IsNullOrWhiteSpace(trimmed))
            errors["displayName"] = ["Profile name is required."];
        else if (trimmed.Length > 200)
            errors["displayName"] = ["Profile name must be at most 200 characters."];
        return errors;
    }

    private Dictionary<string, string[]> ValidateMealDate(DateOnly date)
    {
        var errors = new Dictionary<string, string[]>();
        var today = GetAucklandToday();
        if (date > today)
            errors["diaryDate"] = ["Diary dates cannot be in the future."];
        return errors;
    }

    private Dictionary<string, string[]> ValidateWeightDate(DateOnly date)
    {
        var errors = new Dictionary<string, string[]>();
        if (date > GetAucklandToday())
            errors["date"] = ["Weight dates cannot be in the future."];
        return errors;
    }

    private async Task<Dictionary<string, string[]>> ValidateEntriesAsync(
        AppDbContext db,
        IReadOnlyList<DiaryEntryWriteRequest> entries,
        CancellationToken cancellationToken)
    {
        var errors = new Dictionary<string, string[]>();
        for (var index = 0; index < entries.Count; index++)
        {
            var entry = entries[index];
            var prefix = $"entries[{index}]";
            var description = entry.DisplayDescription?.Trim();
            if (string.IsNullOrWhiteSpace(description))
                errors[$"{prefix}.displayDescription"] = ["Description is required."];
            else if (description.Length > 200)
                errors[$"{prefix}.displayDescription"] = ["Description must be at most 200 characters."];

            if (entry.Kind is DiaryEntryKind.Ingredient)
            {
                if (entry.IngredientId is null)
                    errors[$"{prefix}.ingredientId"] = ["Ingredient ID is required."];
                else if (!await db.Ingredients.AnyAsync(item =>
                    item.Id == entry.IngredientId && item.OwnerUserId == _ownerId, cancellationToken))
                    errors[$"{prefix}.ingredientId"] = ["Ingredient was not found."];
                if (entry.RecipeId is not null)
                    errors[$"{prefix}.recipeId"] = ["Ingredient entries cannot reference a Recipe."];
            }
            else if (entry.Kind is DiaryEntryKind.Recipe)
            {
                if (entry.RecipeId is null)
                    errors[$"{prefix}.recipeId"] = ["Recipe ID is required."];
                else if (!await db.Recipes.AnyAsync(item =>
                    item.Id == entry.RecipeId && item.OwnerUserId == _ownerId, cancellationToken))
                    errors[$"{prefix}.recipeId"] = ["Recipe was not found."];
                if (entry.IngredientId is not null)
                    errors[$"{prefix}.ingredientId"] = ["Recipe entries cannot reference an Ingredient."];
            }
            else
            {
                if (entry.IngredientId is not null || entry.RecipeId is not null)
                    errors[$"{prefix}.kind"] = ["Free-text entries cannot reference a source."];
            }

            foreach (var (field, value) in new[]
                     {
                         ($"{prefix}.requestedAmountJson", entry.RequestedAmountJson),
                         ($"{prefix}.energySnapshotJson", entry.EnergySnapshotJson),
                         ($"{prefix}.calculationSnapshotJson", entry.CalculationSnapshotJson)
                     })
            {
                if (value is not null && !IsValidJson(value))
                    errors[field] = ["Value must be valid JSON."];
            }
        }
        return errors;
    }

    private static bool IsValidJson(string value)
    {
        try
        {
            using var document = JsonDocument.Parse(value);
            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static string Normalize(string value) =>
        value.Trim().ToLowerInvariant();

    private static string ToTitleCase(string value)
    {
        var trimmed = value.Trim();
        return CultureInfo.InvariantCulture.TextInfo
            .ToTitleCase(trimmed.ToLowerInvariant());
    }

    private async Task SaveAsync(AppDbContext db, CancellationToken cancellationToken)
    {
        await db.SaveChangesAsync(cancellationToken);
    }

    private DateOnly GetAucklandToday()
    {
        var utc = timeProvider.GetUtcNow().UtcDateTime;
        TimeZoneInfo timeZone;
        if (TimeZoneInfo.TryFindSystemTimeZoneById("Pacific/Auckland", out var iana))
            timeZone = iana;
        else if (TimeZoneInfo.TryFindSystemTimeZoneById("New Zealand Standard Time", out var windows))
            timeZone = windows;
        else
            timeZone = TimeZoneInfo.Utc;
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(utc, timeZone));
    }

    public async Task<(DiaryEntryResponse? Result, int Status, Dictionary<string, string[]>? Errors)> AddEntryAsync(
        Guid mealId,
        DiaryEntryWriteRequest request,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meal = await db.DiaryMeals.Include(item => item.Profile)
            .Include(item => item.Entries)
            .SingleOrDefaultAsync(item => item.Id == mealId && item.OwnerUserId == _ownerId, cancellationToken);
        if (meal is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (meal.Profile?.ArchivedAtUtc is not null)
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["profile"] = ["Restore the profile before editing records."] });
        var errors = await ValidateEntriesAsync(db, [request], cancellationToken);
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var entry = ToEntry(meal, request, now);
        db.DiaryEntries.Add(entry);
        await db.SaveChangesAsync(cancellationToken);
        return (ToEntry(entry), StatusCodes.Status201Created, null);
    }

    public async Task<(DiaryEntryResponse? Result, int Status, Dictionary<string, string[]>? Errors)> UpdateEntryAsync(
        Guid entryId,
        DiaryEntryWriteRequest request,
        uint? version,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var entry = await db.DiaryEntries.Include(item => item.Meal)!
            .ThenInclude(meal => meal!.Profile)
            .SingleOrDefaultAsync(item => item.Id == entryId && item.OwnerUserId == _ownerId, cancellationToken);
        if (entry is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (entry.Meal?.Profile?.ArchivedAtUtc is not null)
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["profile"] = ["Restore the profile before editing records."] });
        if (version is not null && entry.Version != version)
            return (null, StatusCodes.Status409Conflict, null);
        var errors = await ValidateEntriesAsync(db, [request], cancellationToken);
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        entry.Kind = request.Kind;
        entry.IngredientId = request.IngredientId;
        entry.RecipeId = request.RecipeId;
        entry.DisplayDescription = request.DisplayDescription.Trim();
        entry.RequestedAmountJson = request.RequestedAmountJson;
        entry.EnergySnapshotJson = request.EnergySnapshotJson;
        entry.Completeness = request.Completeness;
        entry.CalculationSnapshotJson = request.CalculationSnapshotJson;
        entry.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return (ToEntry(entry), StatusCodes.Status200OK, null);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict, null);
        }
    }

    public async Task<(bool Success, int Status)> DeleteEntryAsync(
        Guid entryId,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var entry = await db.DiaryEntries.Include(item => item.Meal)!
            .ThenInclude(meal => meal!.Profile)
            .SingleOrDefaultAsync(item => item.Id == entryId && item.OwnerUserId == _ownerId, cancellationToken);
        if (entry is null)
            return (false, StatusCodes.Status404NotFound);
        if (entry.Meal?.Profile?.ArchivedAtUtc is not null)
            return (false, StatusCodes.Status409Conflict);
        db.DiaryEntries.Remove(entry);
        await db.SaveChangesAsync(cancellationToken);
        return (true, StatusCodes.Status204NoContent);
    }

    public async Task<(DiaryWeightResponse? Result, int Status, Dictionary<string, string[]>? Errors)> SetWeightAsync(
        Guid profileId,
        DateOnly date,
        UpdateDiaryWeightRequest request,
        CancellationToken cancellationToken)
    {
        var errors = ValidateWeightDate(date);
        if (request.WeightKg <= 0 || request.WeightKg > 999.999m)
            errors["weightKg"] = ["Weight must be greater than zero and at most 999.999 kg."];
        if (decimal.Round(request.WeightKg, 3) != request.WeightKg)
            errors["weightKg"] = ["Weight may use at most three decimal places."];
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var profile = await db.DiaryProfiles
            .SingleOrDefaultAsync(item => item.Id == profileId && item.OwnerUserId == _ownerId, cancellationToken);
        if (profile is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (profile.ArchivedAtUtc is not null)
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["profile"] = ["Restore the profile before editing records."] });

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var weight = await db.WeightRecords
            .SingleOrDefaultAsync(item =>
                item.ProfileId == profileId
                && item.OwnerUserId == _ownerId
                && item.Date == date,
                cancellationToken);
        if (weight is null)
        {
            weight = new WeightRecord
            {
                OwnerUserId = _ownerId,
                ProfileId = profileId,
                Date = date,
                WeightKg = request.WeightKg,
                CreatedAtUtc = now,
                UpdatedAtUtc = now
            };
            db.WeightRecords.Add(weight);
        }
        else
        {
            if (request.Version is not null && weight.Version != request.Version)
                return (null, StatusCodes.Status409Conflict, null);
            weight.WeightKg = request.WeightKg;
            weight.UpdatedAtUtc = now;
        }
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return (new DiaryWeightResponse(weight.Id, weight.Date, weight.WeightKg, weight.Version),
                StatusCodes.Status200OK, null);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict, null);
        }
    }

    public async Task<(bool Success, int Status)> DeleteWeightAsync(
        Guid profileId,
        DateOnly date,
        uint? version,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var weight = await db.WeightRecords.Include(item => item.Profile)
            .SingleOrDefaultAsync(item =>
                item.ProfileId == profileId
                && item.OwnerUserId == _ownerId
                && item.Date == date,
                cancellationToken);
        if (weight is null)
            return (false, StatusCodes.Status404NotFound);
        if (weight.Profile?.ArchivedAtUtc is not null)
            return (false, StatusCodes.Status409Conflict);
        if (version is not null && weight.Version != version)
            return (false, StatusCodes.Status409Conflict);
        db.WeightRecords.Remove(weight);
        await db.SaveChangesAsync(cancellationToken);
        return (true, StatusCodes.Status204NoContent);
    }
}
