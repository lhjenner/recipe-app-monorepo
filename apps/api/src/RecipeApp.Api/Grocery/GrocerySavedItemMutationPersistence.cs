using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Grocery;

internal static class GrocerySavedItemMutationPersistence
{
    private const string ReceiptConflictConstraint = "IX_GrocerySavedItemCommandReceipts_Owner_Command";

    public static async Task<GrocerySavedItemOutcome?> FindReplayAsync(
        AppDbContext database,
        Guid ownerId,
        Guid commandId,
        string commandType,
        string fingerprint,
        CancellationToken cancellationToken)
    {
        var receipt = await database.GrocerySavedItemCommandReceipts
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.OwnerUserId == ownerId && item.CommandId == commandId,
                cancellationToken);
        return receipt is null ? null : ToOutcome(receipt, commandType, fingerprint);
    }

    public static GrocerySavedItemCommandReceipt CreateReceipt(
        Guid ownerId,
        Guid commandId,
        string commandType,
        string fingerprint,
        GrocerySavedItemOutcome outcome,
        DateTime nowUtc) =>
        new()
        {
            OwnerUserId = ownerId,
            CommandId = commandId,
            CommandType = commandType,
            RequestFingerprint = fingerprint,
            ResultJson = outcome.Item is null ? "{}" : JsonSerializer.Serialize(outcome.Item),
            StatusCode = outcome.StatusCode,
            CommittedAtUtc = nowUtc
        };

    public static async Task<GrocerySavedItemOutcome> RecoverAfterRollbackAsync(
        IDbContextFactory<AppDbContext> databaseFactory,
        IDbContextTransaction transaction,
        Guid ownerId,
        Guid commandId,
        string commandType,
        string fingerprint,
        GrocerySavedItemOutcome fallback,
        CancellationToken cancellationToken)
    {
        await transaction.RollbackAsync(cancellationToken);
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        return await FindReplayAsync(
                database, ownerId, commandId, commandType, fingerprint, cancellationToken)
            ?? fallback;
    }

    public static bool IsReceiptConflict(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: ReceiptConflictConstraint
        };

    private static GrocerySavedItemOutcome ToOutcome(
        GrocerySavedItemCommandReceipt receipt,
        string commandType,
        string fingerprint)
    {
        if (receipt.CommandType != commandType || receipt.RequestFingerprint != fingerprint)
        {
            return new(
                null,
                StatusCodes.Status409Conflict,
                "Conflict",
                "This command ID was already used with different content.");
        }

        var item = receipt.StatusCode == StatusCodes.Status204NoContent
            ? null
            : JsonSerializer.Deserialize<GrocerySavedItemResponse>(receipt.ResultJson);
        return new(item, receipt.StatusCode);
    }
}
