using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Diary;

public sealed class DiaryService(
    IDbContextFactory<AppDbContext> dbFactory,
    ICurrentUser currentUser,
    TimeProvider timeProvider,
    IDiaryWeightService weightService) : IDiaryService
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
        var weight = await weightService.GetDayWeightAsync(profileId, date, cancellationToken);
        if (weight is null)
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
        return new DiaryDayResponse(
            profileId,
            date,
            weight.WeightKg,
            weight.WeightVersion,
            weight.Average,
            weight.PreviousAverage,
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
                else
                {
                    var ingredient = await db.Ingredients
                        .AsNoTracking()
                        .SingleOrDefaultAsync(item =>
                            item.Id == entry.IngredientId
                            && item.OwnerUserId == _ownerId
                            && item.ArchivedAtUtc == null,
                            cancellationToken);
                    if (ingredient is null)
                    {
                        errors[$"{prefix}.ingredientId"] = ["Ingredient was not found."];
                    }
                    else
                    {
                        var calculationErrors = DiaryEntryCalculator.ValidateAndCalculate(
                            entry,
                            ingredient,
                            null,
                            null,
                            null);
                        foreach (var (field, messages) in calculationErrors)
                            errors[$"{prefix}.{field}"] = messages;
                    }
                }
                if (entry.RecipeId is not null)
                    errors[$"{prefix}.recipeId"] = ["Ingredient entries cannot reference a Recipe."];
            }
            else if (entry.Kind is DiaryEntryKind.Recipe)
            {
                if (entry.RecipeId is null)
                    errors[$"{prefix}.recipeId"] = ["Recipe ID is required."];
                else
                {
                    var recipe = await db.Recipes
                        .Where(item =>
                            item.Id == entry.RecipeId
                            && item.OwnerUserId == _ownerId
                            && !item.IsArchived)
                        .Include(item => item.Steps)
                            .ThenInclude(step => step.Items)
                                .ThenInclude(stepItem => stepItem.Ingredient)
                        .AsSplitQuery()
                        .SingleOrDefaultAsync(cancellationToken);
                    if (recipe is null)
                    {
                        errors[$"{prefix}.recipeId"] = ["Recipe was not found."];
                    }
                    else
                    {
                        var setting = await db.RecipeNutritionSettings
                            .AsNoTracking()
                            .SingleOrDefaultAsync(item =>
                                item.RecipeId == recipe.Id
                                && item.OwnerUserId == _ownerId,
                                cancellationToken);
                        var resolutions = await db.RecipeNutritionResolutions
                            .AsNoTracking()
                            .Where(item =>
                                item.RecipeId == recipe.Id
                                && item.OwnerUserId == _ownerId)
                            .ToDictionaryAsync(item => item.RecipeStepItemId, cancellationToken);
                        var calculationErrors = DiaryEntryCalculator.ValidateAndCalculate(
                            entry,
                            null,
                            recipe,
                            setting,
                            resolutions);
                        foreach (var (field, messages) in calculationErrors)
                            errors[$"{prefix}.{field}"] = messages;
                    }
                }
                if (entry.IngredientId is not null)
                    errors[$"{prefix}.ingredientId"] = ["Recipe entries cannot reference an Ingredient."];
            }
            else
            {
                if (entry.IngredientId is not null || entry.RecipeId is not null)
                    errors[$"{prefix}.kind"] = ["Free-text entries cannot reference a source."];
                var calculationErrors = DiaryEntryCalculator.ValidateAndCalculate(
                    entry,
                    null,
                    null,
                    null,
                    null);
                foreach (var (field, messages) in calculationErrors)
                    errors[$"{prefix}.{field}"] = messages;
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

    public async Task<(IReadOnlyList<SavedMealResponse> Result, Dictionary<string, string[]>? Errors)>
        ListSavedMealsAsync(CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meals = await db.SavedMeals
            .AsNoTracking()
            .Where(meal => meal.OwnerUserId == _ownerId)
            .Include(meal => meal.Items)
            .OrderBy(meal => meal.Name)
            .ToListAsync(cancellationToken);
        return (meals.Select(ToSavedMeal).ToList(), null);
    }

    public async Task<(SavedMealResponse? Result, int Status, Dictionary<string, string[]>? Errors)>
        CreateSavedMealAsync(SavedMealWriteRequest request, CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var errors = await ValidateSavedMealAsync(db, request, null, cancellationToken);
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var name = ToTitleCase(request.Name);
        var meal = new SavedMeal
        {
            OwnerUserId = _ownerId,
            Name = name,
            NormalizedName = Normalize(name),
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        db.SavedMeals.Add(meal);
        await AddSavedMealItemsAsync(db, meal, request, now);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            await db.Entry(meal).Collection(item => item.Items).LoadAsync(cancellationToken);
            return (ToSavedMeal(meal), StatusCodes.Status201Created, null);
        }
        catch (DbUpdateException)
        {
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["name"] = ["A saved meal with this name already exists."] });
        }
    }

    public async Task<(SavedMealResponse? Result, int Status, Dictionary<string, string[]>? Errors)>
        UpdateSavedMealAsync(Guid id, SavedMealWriteRequest request, CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meal = await db.SavedMeals
            .Include(item => item.Items)
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerUserId == _ownerId, cancellationToken);
        if (meal is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (request.Version is not null && meal.Version != request.Version)
            return (null, StatusCodes.Status409Conflict, null);

        var errors = await ValidateSavedMealAsync(db, request, id, cancellationToken);
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        var name = ToTitleCase(request.Name);
        meal.Name = name;
        meal.NormalizedName = Normalize(name);
        meal.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        db.SavedMealItems.RemoveRange(meal.Items);
        await db.SaveChangesAsync(cancellationToken);
        await AddSavedMealItemsAsync(db, meal, request, meal.UpdatedAtUtc);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            await db.Entry(meal).Collection(item => item.Items).LoadAsync(cancellationToken);
            return (ToSavedMeal(meal), StatusCodes.Status200OK, null);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict, null);
        }
        catch (DbUpdateException)
        {
            return (null, StatusCodes.Status409Conflict,
                new Dictionary<string, string[]> { ["name"] = ["A saved meal with this name already exists."] });
        }
    }

    public async Task<(bool Success, int Status)> DeleteSavedMealAsync(
        Guid id,
        CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meal = await db.SavedMeals
            .Include(item => item.Items)
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerUserId == _ownerId, cancellationToken);
        if (meal is null)
            return (false, StatusCodes.Status404NotFound);
        db.SavedMeals.Remove(meal);
        await db.SaveChangesAsync(cancellationToken);
        return (true, StatusCodes.Status204NoContent);
    }

    private async Task<Dictionary<string, string[]>> ValidateSavedMealAsync(
        AppDbContext db,
        SavedMealWriteRequest request,
        Guid? excludedId,
        CancellationToken cancellationToken)
    {
        var errors = new Dictionary<string, string[]>();
        var name = request.Name?.Trim();
        if (string.IsNullOrWhiteSpace(name))
            errors["name"] = ["Saved meal name is required."];
        else if (name.Length > 200)
            errors["name"] = ["Saved meal name must be at most 200 characters."];
        else
        {
            var normalized = Normalize(name);
            var duplicate = await db.SavedMeals.AnyAsync(meal =>
                meal.OwnerUserId == _ownerId
                && meal.NormalizedName == normalized
                && (!excludedId.HasValue || meal.Id != excludedId.Value),
                cancellationToken);
            if (duplicate)
                errors["name"] = ["A saved meal with this name already exists."];
        }

        if (request.Items.Count == 0)
            errors["items"] = ["A saved meal must contain at least one item."];

        for (var index = 0; index < request.Items.Count; index++)
        {
            var item = request.Items[index];
            var entry = new DiaryEntryWriteRequest(
                item.Kind,
                item.IngredientId,
                item.RecipeId,
                item.DisplayDescription,
                item.RequestedAmountJson);
            var entryErrors = await ValidateEntriesAsync(db, [entry], cancellationToken);
            foreach (var (field, messages) in entryErrors)
                errors[$"items[{index}].{field}"] = messages;
        }
        return errors;
    }

    private async Task AddSavedMealItemsAsync(
        AppDbContext db,
        SavedMeal meal,
        SavedMealWriteRequest request,
        DateTime now)
    {
        for (var index = 0; index < request.Items.Count; index++)
        {
            var item = request.Items[index];
            db.SavedMealItems.Add(new SavedMealItem
            {
                OwnerUserId = _ownerId,
                SavedMealId = meal.Id,
                SavedMeal = meal,
                Position = index,
                Kind = item.Kind,
                IngredientId = item.IngredientId,
                RecipeId = item.RecipeId,
                DisplayDescription = item.DisplayDescription.Trim(),
                RequestedAmountJson = item.RequestedAmountJson
            });
        }
    }

    private static SavedMealResponse ToSavedMeal(SavedMeal meal) =>
        new(
            meal.Id,
            meal.Name,
            meal.Version,
            meal.Items
                .OrderBy(item => item.Position)
                .Select(item => new SavedMealItemResponse(
                    item.Id,
                    item.Kind,
                    item.IngredientId,
                    item.RecipeId,
                    item.DisplayDescription,
                    item.RequestedAmountJson,
                    item.Position))
                .ToList());

}
