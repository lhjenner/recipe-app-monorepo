using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Images;

public sealed class RecipeImageWriteService(
    IDbContextFactory<AppDbContext> databaseFactory,
    ICurrentUser currentUser,
    IPrivateObjectMigrationStorage storage,
    TimeProvider timeProvider) : IRecipeImageWriteService
{
    public async Task<RecipeImageWriteOutcome> UploadAsync(
        Guid recipeId,
        uint version,
        IFormFile file,
        CancellationToken cancellationToken)
    {
        RecipeImagePayload payload;
        try
        {
            payload = await RecipeImagePayload.ReadAsync(file, cancellationToken);
        }
        catch (InvalidDataException exception)
        {
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status400BadRequest, "Invalid recipe photo", exception.Message);
        }

        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await database.Recipes
            .Include(row => row.Image)
            .SingleOrDefaultAsync(
                row => row.Id == recipeId && row.OwnerUserId == currentUser.UserId,
                cancellationToken);
        if (recipe is null)
            return RecipeImageWriteOutcome.Failure(404, "Recipe not found", "The recipe does not exist or is not accessible.");
        if (recipe.Version != version)
            return RecipeImageWriteOutcome.Failure(409, "Recipe photo conflict", "This recipe changed elsewhere. Reload it before changing the photo.");

        var objectKey = $"recipes/{currentUser.UserId:D}/{recipeId:D}/{Guid.CreateVersion7():D}";
        var reservation = await CreateCleanupRecordAsync(recipeId, objectKey, cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var locked = await LockReservationAsync(database, reservation.Id, cancellationToken);
        if (locked is null)
            throw new ImageStorageUnavailableException(
                new IOException("The photo staging reservation was already reconciled."),
                "The photo could not be staged. The saved photo remains unchanged; please retry.");

        try
        {
            await using var staged = new MemoryStream(payload.Bytes, writable: false);
            await storage.CreateOnlyAsync(objectKey, staged, payload.ContentType, cancellationToken);
        }
        catch (Exception exception) when (IsStorageFailure(exception))
        {
            throw new ImageStorageUnavailableException(
                exception,
                "The photo upload did not complete. The saved photo remains unchanged; staged-object cleanup is queued for retry.");
        }

        var oldKey = recipe.Image?.ObjectKey;
        database.Entry(recipe).Property(row => row.Version).OriginalValue = version;
        if (recipe.Image is not null)
            database.RecipeImages.Remove(recipe.Image);
        var image = payload.ToEntity(recipeId, objectKey);
        database.RecipeImages.Add(image);
        recipe.Image = image;
        recipe.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        database.RecipeImageCleanupRecords.Remove(locked);
        if (!string.IsNullOrWhiteSpace(oldKey) && oldKey != objectKey)
            database.RecipeImageCleanupRecords.Add(NewCleanupRecord(recipeId, oldKey));

        try
        {
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return RecipeImageWriteOutcome.Failure(
                409, "Recipe photo conflict", "This recipe changed elsewhere. The previous photo remains available.");
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception)
        {
            throw new ImageStorageUnavailableException(
                exception,
                "The save result is uncertain. Reload the recipe before retrying; staged-object cleanup will reconcile the outcome.");
        }

        await database.Entry(recipe).ReloadAsync(cancellationToken);
        return RecipeImageWriteOutcome.Success(
            new RecipeImageWriteResponse(
                recipeId, $"/api/recipes/{recipeId:D}/image",
                payload.Width, payload.Height, payload.Sha256, recipe.Version, oldKey is not null));
    }

    public async Task<RecipeImageWriteOutcome> DeleteAsync(
        Guid recipeId,
        uint version,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await database.Recipes
            .Include(row => row.Image)
            .SingleOrDefaultAsync(
                row => row.Id == recipeId && row.OwnerUserId == currentUser.UserId,
                cancellationToken);
        if (recipe is null)
            return RecipeImageWriteOutcome.Failure(404, "Recipe not found", "The recipe does not exist or is not accessible.");
        if (recipe.Version != version)
            return RecipeImageWriteOutcome.Failure(409, "Recipe photo conflict", "This recipe changed elsewhere. Reload it before changing the photo.");

        var oldKey = recipe.Image?.ObjectKey;
        if (oldKey is null)
            return RecipeImageWriteOutcome.Success(new RecipeImageWriteResponse(
                recipeId, $"/api/recipes/{recipeId:D}/image", 0, 0, string.Empty, recipe.Version));

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        database.Entry(recipe).Property(row => row.Version).OriginalValue = version;
        if (recipe.Image is not null)
            database.RecipeImages.Remove(recipe.Image);
        recipe.Image = null;
        recipe.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        database.RecipeImageCleanupRecords.Add(NewCleanupRecord(recipeId, oldKey));
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return RecipeImageWriteOutcome.Failure(
                409, "Recipe photo conflict", "This recipe changed elsewhere. Its current photo was preserved.");
        }

        await database.Entry(recipe).ReloadAsync(cancellationToken);
        return RecipeImageWriteOutcome.Success(new RecipeImageWriteResponse(
            recipeId, $"/api/recipes/{recipeId:D}/image", 0, 0, string.Empty,
            recipe.Version, true));
    }

    private async Task<RecipeImageCleanupRecord> CreateCleanupRecordAsync(
        Guid recipeId,
        string objectKey,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var record = NewCleanupRecord(recipeId, objectKey);
        database.RecipeImageCleanupRecords.Add(record);
        await database.SaveChangesAsync(cancellationToken);
        return record;
    }

    private static async Task<RecipeImageCleanupRecord?> LockReservationAsync(
        AppDbContext database,
        Guid recordId,
        CancellationToken cancellationToken)
    {
        await database.Database.ExecuteSqlInterpolatedAsync($"""
                SELECT "Id" FROM "RecipeImageCleanupRecords"
                WHERE "Id" = {recordId}
                FOR UPDATE
                """, cancellationToken);
        return await database.RecipeImageCleanupRecords
            .SingleOrDefaultAsync(row => row.Id == recordId, cancellationToken);
    }

    private RecipeImageCleanupRecord NewCleanupRecord(Guid recipeId, string objectKey) => new()
    {
        Id = Guid.CreateVersion7(),
        RecipeId = recipeId,
        OwnerUserId = currentUser.UserId,
        ObjectKey = objectKey,
        StorageScope = storage.Scope,
        CreatedAtUtc = timeProvider.GetUtcNow().UtcDateTime,
        Attempts = 0
    };

    private static bool IsStorageFailure(Exception exception) =>
        exception is Amazon.Runtime.AmazonServiceException or IOException or HttpRequestException;
}
