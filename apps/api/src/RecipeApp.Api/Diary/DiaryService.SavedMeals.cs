using Microsoft.EntityFrameworkCore;
using Npgsql;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Diary;

public sealed partial class DiaryService
{
    public async Task<(IReadOnlyList<SavedMealResponse> Result, Dictionary<string, string[]>? Errors)>
        ListSavedMealsAsync(CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meals = await db.SavedMeals.AsNoTracking()
            .Where(meal => meal.OwnerUserId == _ownerId)
            .Include(meal => meal.Items).OrderBy(meal => meal.Name)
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
            OwnerUserId = _ownerId, Name = name, NormalizedName = Normalize(name),
            CreatedAtUtc = now, UpdatedAtUtc = now
        };
        db.SavedMeals.Add(meal);
        AddSavedMealItems(db, meal, request);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return (ToSavedMeal(meal), StatusCodes.Status201Created, null);
        }
        catch (DbUpdateException exception) when (IsDuplicateSavedMealName(exception))
        {
            return (null, StatusCodes.Status409Conflict, DuplicateSavedMealName());
        }
    }

    public async Task<(SavedMealResponse? Result, int Status, Dictionary<string, string[]>? Errors)>
        UpdateSavedMealAsync(Guid id, SavedMealWriteRequest request, CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meal = await db.SavedMeals.Include(item => item.Items)
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerUserId == _ownerId, cancellationToken);
        if (meal is null)
            return (null, StatusCodes.Status404NotFound, null);
        if (request.Version is null || meal.Version != request.Version)
            return (null, StatusCodes.Status409Conflict, null);
        var errors = await ValidateSavedMealAsync(db, request, id, cancellationToken);
        if (errors.Count > 0)
            return (null, StatusCodes.Status400BadRequest, errors);

        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            var name = ToTitleCase(request.Name);
            meal.Name = name;
            meal.NormalizedName = Normalize(name);
            meal.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
            db.Entry(meal).Property(item => item.UpdatedAtUtc).IsModified = true;
            db.SavedMealItems.RemoveRange(meal.Items);
            // Release the unique item positions before inserting their replacements, within one transaction.
            await db.SaveChangesAsync(cancellationToken);
            AddSavedMealItems(db, meal, request);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return (ToSavedMeal(meal), StatusCodes.Status200OK, null);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (null, StatusCodes.Status409Conflict, null);
        }
        catch (DbUpdateException exception) when (IsDuplicateSavedMealName(exception))
        {
            return (null, StatusCodes.Status409Conflict, DuplicateSavedMealName());
        }
    }

    public async Task<(bool Success, int Status)> DeleteSavedMealAsync(
        Guid id, uint? version, CancellationToken cancellationToken)
    {
        await using var db = await dbFactory.CreateDbContextAsync(cancellationToken);
        var meal = await db.SavedMeals
            .SingleOrDefaultAsync(item => item.Id == id && item.OwnerUserId == _ownerId, cancellationToken);
        if (meal is null)
            return (false, StatusCodes.Status404NotFound);
        if (version is null || version != meal.Version)
            return (false, StatusCodes.Status409Conflict);
        db.SavedMeals.Remove(meal);
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            return (true, StatusCodes.Status204NoContent);
        }
        catch (DbUpdateConcurrencyException)
        {
            return (false, StatusCodes.Status409Conflict);
        }
    }

    private async Task<Dictionary<string, string[]>> ValidateSavedMealAsync(
        AppDbContext db, SavedMealWriteRequest request, Guid? excludedId, CancellationToken cancellationToken)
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
            if (await db.SavedMeals.AnyAsync(meal => meal.OwnerUserId == _ownerId
                && meal.NormalizedName == normalized
                && (!excludedId.HasValue || meal.Id != excludedId.Value), cancellationToken))
                errors["name"] = ["A saved meal with this name already exists."];
        }
        if (request.Items is null || request.Items.Count < 2)
            errors["items"] = ["A saved meal must contain at least two items."];
        if (request.Items is null)
            return errors;
        for (var index = 0; index < request.Items.Count; index++)
        {
            var item = request.Items[index];
            if (item is null)
            {
                errors[$"items[{index}]"] = ["An item is required."];
                continue;
            }
            if (!Enum.IsDefined(item.Kind))
            {
                errors[$"items[{index}].kind"] = ["Choose an Ingredient, Recipe or free-text item."];
                continue;
            }
            var entry = new DiaryEntryWriteRequest(item.Kind, item.IngredientId,
                item.RecipeId, item.DisplayDescription, item.RequestedAmountJson);
            var entryErrors = await ValidateEntriesAsync(db, [entry], cancellationToken);
            foreach (var (field, messages) in entryErrors)
                errors[$"items[{index}].{field.Replace("entries[0].", "")}"] = messages;
        }
        return errors;
    }

    private void AddSavedMealItems(AppDbContext db, SavedMeal meal, SavedMealWriteRequest request)
    {
        for (var index = 0; index < request.Items.Count; index++)
        {
            var item = request.Items[index];
            db.SavedMealItems.Add(new SavedMealItem
            {
                OwnerUserId = _ownerId, SavedMealId = meal.Id, SavedMeal = meal,
                Position = index, Kind = item.Kind, IngredientId = item.IngredientId,
                RecipeId = item.RecipeId, DisplayDescription = ToTitleCase(item.DisplayDescription),
                RequestedAmountJson = item.RequestedAmountJson
            });
        }
    }

    private static bool IsDuplicateSavedMealName(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "IX_SavedMeals_OwnerUserId_NormalizedName"
        };

    private static Dictionary<string, string[]> DuplicateSavedMealName() =>
        new() { ["name"] = ["A saved meal with this name already exists."] };

    private static SavedMealResponse ToSavedMeal(SavedMeal meal) =>
        new(meal.Id, meal.Name, meal.Version, meal.Items.OrderBy(item => item.Position)
            .Select(item => new SavedMealItemResponse(item.Id, item.Kind, item.IngredientId,
                item.RecipeId, item.DisplayDescription, item.RequestedAmountJson, item.Position)).ToList());
}
