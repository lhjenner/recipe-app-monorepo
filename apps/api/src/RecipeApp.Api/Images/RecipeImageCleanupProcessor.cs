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
        var initialAttemptCutoff = now.AddMinutes(-1);
        var twoMinuteRetryCutoff = now.AddMinutes(-2);
        var fourMinuteRetryCutoff = now.AddMinutes(-4);
        var eightMinuteRetryCutoff = now.AddMinutes(-8);
        var sixteenMinuteRetryCutoff = now.AddMinutes(-16);
        var thirtyTwoMinuteRetryCutoff = now.AddMinutes(-32);
        var sixtyMinuteRetryCutoff = now.AddMinutes(-60);
        var records = await database.RecipeImageCleanupRecords
            .Where(row => (row.StorageScope == storage.Scope || row.StorageScope == null)
                && ((row.LastAttemptAtUtc == null && row.CreatedAtUtc < initialAttemptCutoff)
                    || (row.LastAttemptAtUtc != null && row.Attempts <= 0 && row.LastAttemptAtUtc < now)
                    || (row.LastAttemptAtUtc != null && row.Attempts == 1 && row.LastAttemptAtUtc < twoMinuteRetryCutoff)
                    || (row.LastAttemptAtUtc != null && row.Attempts == 2 && row.LastAttemptAtUtc < fourMinuteRetryCutoff)
                    || (row.LastAttemptAtUtc != null && row.Attempts == 3 && row.LastAttemptAtUtc < eightMinuteRetryCutoff)
                    || (row.LastAttemptAtUtc != null && row.Attempts == 4 && row.LastAttemptAtUtc < sixteenMinuteRetryCutoff)
                    || (row.LastAttemptAtUtc != null && row.Attempts == 5 && row.LastAttemptAtUtc < thirtyTwoMinuteRetryCutoff)
                    || (row.LastAttemptAtUtc != null && row.Attempts >= 6 && row.LastAttemptAtUtc < sixtyMinuteRetryCutoff)))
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
}
