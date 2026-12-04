using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Recipes;

public sealed class RecipeNutritionSettingsService(
    IDbContextFactory<AppDbContext> databaseFactory,
    ICurrentUser currentUser,
    TimeProvider timeProvider) : IRecipeNutritionSettingsService
{
    public async Task<RecipeNutritionSettingsResponse?> GetAsync(
        Guid recipeId,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await LoadRecipeAsync(database, recipeId, cancellationToken);
        if (recipe is null)
        {
            return null;
        }

        var setting = await database.RecipeNutritionSettings
            .AsNoTracking()
            .SingleOrDefaultAsync(
                item => item.RecipeId == recipe.Id && item.OwnerUserId == currentUser.UserId,
                cancellationToken);
        var resolutions = await database.RecipeNutritionResolutions
            .AsNoTracking()
            .Where(item => item.RecipeId == recipe.Id && item.OwnerUserId == currentUser.UserId)
            .ToDictionaryAsync(item => item.RecipeStepItemId, cancellationToken);
        return RecipeNutritionSettingsResponseBuilder.Build(recipe, setting, resolutions);
    }

    public async Task<RecipeNutritionSettingsWriteOutcome> UpdateAsync(
        Guid recipeId,
        UpdateRecipeNutritionSettingsRequest request,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(
            IsolationLevel.Serializable,
            cancellationToken);

        var recipe = await LoadRecipeAsync(database, recipeId, cancellationToken);
        if (recipe is null)
        {
            return new(null, StatusCodes.Status404NotFound);
        }

        var currentFingerprint = RecipeNutritionSourceFingerprint.ForRecipe(recipe);
        if (recipe.Version != request.RecipeVersion
            || !string.Equals(currentFingerprint, request.SourceFingerprint, StringComparison.Ordinal))
        {
            return new(null, StatusCodes.Status409Conflict);
        }

        var setting = await database.RecipeNutritionSettings
            .SingleOrDefaultAsync(
                item => item.RecipeId == recipe.Id && item.OwnerUserId == currentUser.UserId,
                cancellationToken);
        if ((setting?.Version ?? 0) != request.SettingsVersion)
        {
            return new(null, StatusCodes.Status409Conflict);
        }

        var errors = RecipeNutritionSettingsRequestValidator.Validate(recipe, request);
        if (errors.Count > 0)
        {
            return new(null, StatusCodes.Status400BadRequest, errors);
        }

        if (setting is null)
        {
            setting = new RecipeNutritionSetting
            {
                RecipeId = recipe.Id,
                OwnerUserId = currentUser.UserId,
                UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime
            };
            database.RecipeNutritionSettings.Add(setting);
        }

        setting.YieldServings = request.YieldServings;
        setting.YieldSourceFingerprint = request.YieldServings is null
            ? null
            : RecipeNutritionSourceFingerprint.ForYield(recipe.ServingsText);
        setting.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;

        var currentResolutions = await database.RecipeNutritionResolutions
            .Where(item => item.RecipeId == recipe.Id && item.OwnerUserId == currentUser.UserId)
            .ToDictionaryAsync(item => item.RecipeStepItemId, cancellationToken);
        var submittedLineIds = request.Lines
            .Where(HasResolution)
            .Select(line => line.RecipeStepItemId)
            .ToHashSet();
        foreach (var existing in currentResolutions.Values)
        {
            if (!submittedLineIds.Contains(existing.RecipeStepItemId))
            {
                database.RecipeNutritionResolutions.Remove(existing);
            }
        }
        foreach (var line in request.Lines)
        {
            if (!HasResolution(line))
            {
                continue;
            }

            var sourceItem = recipe.Steps
                .SelectMany(step => step.Items)
                .Single(item => item.Id == line.RecipeStepItemId);
            if (!currentResolutions.TryGetValue(line.RecipeStepItemId, out var resolution))
            {
                resolution = new RecipeNutritionResolution
                {
                    RecipeId = recipe.Id,
                    RecipeStepItemId = sourceItem.Id,
                    OwnerUserId = currentUser.UserId,
                    SourceFingerprint = RecipeNutritionSourceFingerprint.ForLine(sourceItem)
                };
                database.RecipeNutritionResolutions.Add(resolution);
            }
            resolution.QuantityText = RecipeNutritionSettingsRequestValidator.NullIfWhiteSpace(line.QuantityText);
            resolution.UnitText = RecipeNutritionSettingsRequestValidator.NullIfWhiteSpace(line.UnitText);
            resolution.Grams = line.Grams;
            resolution.IsIncluded = line.IsIncluded;
            resolution.Reason = RecipeNutritionSettingsRequestValidator.NullIfWhiteSpace(line.Reason)?.Trim();
            resolution.SourceFingerprint = RecipeNutritionSourceFingerprint.ForLine(sourceItem);
        }

        try
        {
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return new(null, StatusCodes.Status409Conflict);
        }
        catch (DbUpdateException exception) when (IsWriteConflict(exception))
        {
            return new(null, StatusCodes.Status409Conflict);
        }
        catch (PostgresException exception) when (IsWriteConflict(exception))
        {
            return new(null, StatusCodes.Status409Conflict);
        }

        var savedResolutions = await database.RecipeNutritionResolutions
            .AsNoTracking()
            .Where(item => item.RecipeId == recipe.Id && item.OwnerUserId == currentUser.UserId)
            .ToDictionaryAsync(item => item.RecipeStepItemId, cancellationToken);
        return new(
            RecipeNutritionSettingsResponseBuilder.Build(recipe, setting, savedResolutions),
            StatusCodes.Status200OK);
    }

    private async Task<Infrastructure.Persistence.Recipe?> LoadRecipeAsync(
        AppDbContext database,
        Guid recipeId,
        CancellationToken cancellationToken) =>
        await database.Recipes
            .Where(item => item.Id == recipeId
                && item.OwnerUserId == currentUser.UserId
                && !item.IsArchived)
            .Include(item => item.Steps)
                .ThenInclude(step => step.Items)
                    .ThenInclude(stepItem => stepItem.Ingredient)
            .AsSplitQuery()
            .SingleOrDefaultAsync(cancellationToken);

    private static bool HasResolution(UpdateRecipeNutritionLineRequest line) =>
        line.QuantityText is not null
        || line.UnitText is not null
        || line.Grams is not null
        || line.IsIncluded is not null
        || line.Reason is not null;

    private static bool IsWriteConflict(DbUpdateException exception) =>
        exception.InnerException is PostgresException postgresException
        && IsWriteConflict(postgresException);

    private static bool IsWriteConflict(PostgresException exception) =>
        exception.SqlState is PostgresErrorCodes.UniqueViolation
            or PostgresErrorCodes.SerializationFailure
            or PostgresErrorCodes.DeadlockDetected;
}
