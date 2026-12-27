using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Grocery;

public sealed class GrocerySavedItemService(
    IDbContextFactory<AppDbContext> databaseFactory,
    ICurrentUser currentUser,
    TimeProvider timeProvider)
{
    private const string UpdateCommandType = "common-item-update";
    private const string DeleteCommandType = "common-item-delete";

    public async Task<IReadOnlyList<GrocerySavedItemResponse>> GetCommonItemsAsync(
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        return await database.GrocerySavedItems
            .AsNoTracking()
            .Where(item => item.OwnerUserId == currentUser.UserId
                && item.Kind == GrocerySavedItemKind.Common)
            .OrderBy(item => item.NormalizedName)
            .ThenBy(item => item.Id)
            .Select(item => new GrocerySavedItemResponse(
                item.Id,
                item.IngredientId,
                item.NameSnapshot,
                item.Quantity,
                item.Version))
            .ToArrayAsync(cancellationToken);
    }

    public async Task<GrocerySavedItemOutcome> UpdateCommonItemAsync(
        Guid id,
        GrocerySavedItemQuantityRequest request,
        CancellationToken cancellationToken)
    {
        if (request.CommandId == Guid.Empty || !GrocerySavedItemServiceSupport.IsQuantityValid(request.Quantity))
        {
            return GrocerySavedItemServiceSupport.Invalid(
                GrocerySavedItemServiceSupport.ValidationErrors(request.CommandId, request.Quantity));
        }

        var ownerId = currentUser.UserId;
        var fingerprint = GroceryCommandFingerprint.Compute(UpdateCommandType, new { itemId = id, request });
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var replay = await GrocerySavedItemMutationPersistence.FindReplayAsync(
            database, ownerId, request.CommandId, UpdateCommandType, fingerprint, cancellationToken);
        if (replay is not null)
        {
            return replay;
        }

        var item = await FindCommonItemAsync(database, id, cancellationToken);
        if (item is null)
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory, transaction, ownerId, request.CommandId, UpdateCommandType, fingerprint,
                GrocerySavedItemServiceSupport.NotFound(), cancellationToken);
        }

        if (item.Version != request.ExpectedItemVersion)
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory, transaction, ownerId, request.CommandId, UpdateCommandType, fingerprint,
                GrocerySavedItemServiceSupport.Conflict(
                    "This Common item changed. Reload it and review the quantity again."),
                cancellationToken);
        }

        item.Quantity = request.Quantity;
        item.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            var outcome = new GrocerySavedItemOutcome(
                GrocerySavedItemServiceSupport.ToResponse(item), StatusCodes.Status200OK);
            database.GrocerySavedItemCommandReceipts.Add(GrocerySavedItemMutationPersistence.CreateReceipt(
                ownerId, request.CommandId, UpdateCommandType, fingerprint, outcome,
                timeProvider.GetUtcNow().UtcDateTime));
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return outcome;
        }
        catch (DbUpdateConcurrencyException)
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory,
                transaction,
                ownerId,
                request.CommandId,
                UpdateCommandType,
                fingerprint,
                GrocerySavedItemServiceSupport.Conflict(
                    "This Common item changed during the update. Reload it and try again."),
                cancellationToken);
        }
        catch (DbUpdateException exception) when (GrocerySavedItemMutationPersistence.IsReceiptConflict(exception))
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory,
                transaction,
                ownerId,
                request.CommandId,
                UpdateCommandType,
                fingerprint,
                GrocerySavedItemServiceSupport.Conflict("This command ID was already used with different content."),
                cancellationToken);
        }
    }

    public async Task<GrocerySavedItemOutcome> DeleteCommonItemAsync(
        Guid id,
        Guid commandId,
        uint expectedItemVersion,
        CancellationToken cancellationToken)
    {
        if (commandId == Guid.Empty)
        {
            return GrocerySavedItemServiceSupport.Invalid(new Dictionary<string, string[]>
            {
                ["commandId"] = ["A command ID is required."]
            });
        }

        var ownerId = currentUser.UserId;
        var fingerprint = GroceryCommandFingerprint.Compute(
            DeleteCommandType, new { itemId = id, commandId, expectedItemVersion });
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var replay = await GrocerySavedItemMutationPersistence.FindReplayAsync(
            database, ownerId, commandId, DeleteCommandType, fingerprint, cancellationToken);
        if (replay is not null)
        {
            return replay;
        }

        var item = await FindCommonItemAsync(database, id, cancellationToken);
        if (item is null)
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory, transaction, ownerId, commandId, DeleteCommandType, fingerprint,
                GrocerySavedItemServiceSupport.NotFound(), cancellationToken);
        }

        if (item.Version != expectedItemVersion)
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory, transaction, ownerId, commandId, DeleteCommandType, fingerprint,
                GrocerySavedItemServiceSupport.Conflict("This Common item changed. Reload it before deleting it."),
                cancellationToken);
        }

        database.GrocerySavedItems.Remove(item);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            var outcome = new GrocerySavedItemOutcome(null, StatusCodes.Status204NoContent);
            database.GrocerySavedItemCommandReceipts.Add(GrocerySavedItemMutationPersistence.CreateReceipt(
                ownerId, commandId, DeleteCommandType, fingerprint, outcome,
                timeProvider.GetUtcNow().UtcDateTime));
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return outcome;
        }
        catch (DbUpdateConcurrencyException)
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory,
                transaction,
                ownerId,
                commandId,
                DeleteCommandType,
                fingerprint,
                GrocerySavedItemServiceSupport.Conflict(
                    "This Common item changed during deletion. Reload it and try again."),
                cancellationToken);
        }
        catch (DbUpdateException exception) when (GrocerySavedItemMutationPersistence.IsReceiptConflict(exception))
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory,
                transaction,
                ownerId,
                commandId,
                DeleteCommandType,
                fingerprint,
                GrocerySavedItemServiceSupport.Conflict("This command ID was already used with different content."),
                cancellationToken);
        }
    }

    private Task<GrocerySavedItem?> FindCommonItemAsync(
        AppDbContext database,
        Guid id,
        CancellationToken cancellationToken) =>
        database.GrocerySavedItems.SingleOrDefaultAsync(item =>
                item.Id == id
                && item.OwnerUserId == currentUser.UserId
                && item.Kind == GrocerySavedItemKind.Common,
            cancellationToken);

}
