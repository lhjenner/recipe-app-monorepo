using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Images;

public sealed class RecipeImageCleanupProcessor(
    IDbContextFactory<AppDbContext> databaseFactory,
    IPrivateObjectMigrationStorage storage,
    TimeProvider timeProvider,
    ILogger<RecipeImageCleanupProcessor> logger) : IRecipeImageCleanupProcessor
{
    private const int BatchSize = 20;

    public async Task<bool> IsPendingAsync(string objectKey, CancellationToken cancellationToken)
    {
        await ProcessAsync(objectKey, cancellationToken);
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        return await database.RecipeImageCleanupRecords
            .AnyAsync(row => row.ObjectKey == objectKey
                && (row.StorageScope == storage.Scope || row.StorageScope == null), cancellationToken);
    }

    public async Task ProcessBatchAsync(CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var records = await database.RecipeImageCleanupRecords
            .Where(row => (row.StorageScope == storage.Scope || row.StorageScope == null)
                && (row.LastAttemptAtUtc == null
                    ? row.CreatedAtUtc < now.AddMinutes(-1)
                    : row.LastAttemptAtUtc < now.AddMinutes(-RetryDelay(row.Attempts))))
            .OrderBy(row => row.CreatedAtUtc)
            .Take(BatchSize)
            .Select(row => row.ObjectKey)
            .ToListAsync(cancellationToken);

        foreach (var objectKey in records)
        {
            await ProcessAsync(objectKey, cancellationToken);
        }
    }

    private async Task ProcessAsync(string objectKey, CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlInterpolatedAsync($"""
                SELECT "Id" FROM "RecipeImageCleanupRecords"
                WHERE "ObjectKey" = {objectKey}
                    AND ("StorageScope" = {storage.Scope} OR "StorageScope" IS NULL)
                FOR UPDATE
                """, cancellationToken);
        var record = await database.RecipeImageCleanupRecords
            .SingleOrDefaultAsync(row => row.ObjectKey == objectKey
                && (row.StorageScope == storage.Scope || row.StorageScope == null), cancellationToken);
        if (record is null)
        {
            await transaction.CommitAsync(cancellationToken);
            return;
        }

        record.StorageScope ??= storage.Scope;
        var referenced = await database.RecipeImages
            .AnyAsync(row => row.ObjectKey == objectKey, cancellationToken);
        if (referenced)
        {
            database.RecipeImageCleanupRecords.Remove(record);
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return;
        }

        try
        {
            await storage.DeleteAsync(objectKey, cancellationToken);
            database.RecipeImageCleanupRecords.Remove(record);
        }
        catch (Exception exception) when (exception is Amazon.Runtime.AmazonServiceException
            or IOException or HttpRequestException)
        {
            record.Attempts++;
            record.LastAttemptAtUtc = timeProvider.GetUtcNow().UtcDateTime;
            logger.LogWarning(exception,
                "Recipe photo cleanup remains pending for object {ObjectKey} in storage scope {StorageScope}.",
                objectKey, storage.Scope);
        }

        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    private static int RetryDelay(int attempts) =>
        attempts <= 0 ? 0 : Math.Min(60, 1 << Math.Min(attempts, 6));
}
