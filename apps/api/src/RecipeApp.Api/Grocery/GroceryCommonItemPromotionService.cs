using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Ingredients;
using RecipeApp.Api.Infrastructure.Persistence;
using static RecipeApp.Api.Grocery.GroceryCommonItemPromotionSupport;

namespace RecipeApp.Api.Grocery;

public sealed class GroceryCommonItemPromotionService(
    IDbContextFactory<AppDbContext> databaseFactory,
    ICurrentUser currentUser,
    TimeProvider timeProvider)
{
    public async Task<GroceryWriteOutcome> AddCommonItemsAsync(
        GroceryCommonItemsAddCommand command,
        CancellationToken cancellationToken)
    {
        var errors = Validate(command);
        if (errors.Count > 0)
        {
            return Invalid(errors);
        }

        var ownerId = currentUser.UserId;
        var fingerprint = GroceryCommandFingerprint.Compute(CommandType, command);
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var list = await database.GroceryLists
            .SingleOrDefaultAsync(item => item.OwnerUserId == ownerId, cancellationToken);
        if (list is not null)
        {
            var replay = await FindReplayAsync(database, list, ownerId, command, fingerprint, cancellationToken);
            if (replay is not null)
            {
                return replay;
            }
        }

        var requestedIds = command.Items.Select(item => item.Id).ToArray();
        var savedItems = await database.GrocerySavedItems
            .Where(item => item.OwnerUserId == ownerId
                && item.Kind == GrocerySavedItemKind.Common
                && requestedIds.Contains(item.Id))
            .ToDictionaryAsync(item => item.Id, cancellationToken);
        if (savedItems.Count != requestedIds.Length)
        {
            return await RecoverAsync(new GroceryWriteOutcome(null, StatusCodes.Status404NotFound));
        }

        if (command.Items.Any(selection => savedItems[selection.Id].Version != selection.ExpectedVersion))
        {
            return await RecoverAsync(
                Conflict("One or more Common items changed. Reload them and review the addition again."));
        }

        if (list is not null && list.Version != command.ExpectedListVersion)
        {
            return await RecoverAsync(Conflict("The grocery list changed. Reload it and review the addition again."));
        }
        if (list is null && command.ExpectedListVersion != 0)
        {
            return await RecoverAsync(Conflict("The grocery list changed. Reload it and review the addition again."));
        }

        foreach (var selection in command.Items
            .Where(item => !command.SkippedItemIds.Contains(item.Id))
            .OrderBy(item => item.Id))
        {
            var touchedCount = await database.GrocerySavedItems
                .Where(item => item.Id == selection.Id
                    && item.OwnerUserId == ownerId
                    && item.Kind == GrocerySavedItemKind.Common
                    && item.Version == selection.ExpectedVersion)
                .ExecuteUpdateAsync(
                    setters => setters.SetProperty(item => item.UpdatedAtUtc, now),
                    cancellationToken);
            if (touchedCount != 1)
            {
                return await RecoverAsync(
                    Conflict("One or more Common items changed. Reload them and review the addition again."));
            }
        }

        var manualCommand = new GroceryManualEntryCommand(
            command.CommandId,
            command.ExpectedListVersion,
            command.Items.Select(selection =>
            {
                var saved = savedItems[selection.Id];
                return new GroceryManualEntryRequest(
                    saved.NameSnapshot,
                    null,
                    saved.Quantity,
                    "item",
                    saved.IngredientId);
            }).ToArray(),
            []);
        var prepared = await GroceryManualEntryPreparation.PrepareAsync(
            database, ownerId, manualCommand, now, cancellationToken);
        if (prepared.IsNotFound)
        {
            return new GroceryWriteOutcome(null, StatusCodes.Status404NotFound);
        }

        if (prepared.Errors.Count > 0)
        {
            return Invalid(prepared.Errors);
        }

        var activeItems = list is null
            ? []
            : await database.GroceryItems
                .Include(item => item.Contributions)
                .Where(item => item.OwnerUserId == ownerId
                    && item.GroceryListId == list.Id
                    && item.State == GroceryItemState.Outstanding)
                .ToListAsync(cancellationToken);
        var duplicateReviews = GroceryManualEntryProcessor.BuildDuplicateReviews(
            prepared.Entries, activeItems);
        var submittedReviews = command.ReviewedDuplicates ?? [];
        if (!duplicateReviews.SequenceEqual(submittedReviews.OrderBy(review => review.EntryIndex)))
        {
            return await RecoverAsync(new GroceryWriteOutcome(
                null,
                StatusCodes.Status409Conflict,
                "Review duplicate grocery items",
                "One or more entries match an outstanding item. Review the current quantities before adding them.",
                DuplicateReviews: duplicateReviews));
        }

        var duplicateIds = duplicateReviews
            .Select(review => command.Items[review.EntryIndex].Id)
            .ToHashSet();
        var skippedIds = command.SkippedItemIds ?? [];
        if (skippedIds.Any(id => !duplicateIds.Contains(id)))
        {
            return Invalid(new Dictionary<string, string[]>
            {
                ["skippedItemIds"] = ["Only items in the current duplicate review can be skipped."]
            });
        }

        if (list is null)
        {
            list = new GroceryList
            {
                OwnerUserId = ownerId,
                CreatedAtUtc = now,
                UpdatedAtUtc = now
            };
            database.GroceryLists.Add(list);
            try
            {
                await database.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateException exception) when (IsOwnerListConflict(exception))
            {
                return await RecoverAsync(Conflict(
                    "The grocery list was created elsewhere. Reload it and review the addition again."));
            }
        }

        var acceptedEntries = prepared.Entries
            .Where(entry => !skippedIds.Contains(command.Items[entry.Index].Id))
            .ToArray();
        var acceptedReviews = duplicateReviews
            .Where(review => !skippedIds.Contains(command.Items[review.EntryIndex].Id))
            .ToArray();
        var resultIds = GroceryManualEntryProcessor.ApplyEntries(
            database, list, acceptedEntries, activeItems, acceptedReviews, now);
        GroceryMutationPersistence.TouchList(database, list, now);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return await RecoverAsync(Conflict(
                "The grocery list changed during this save. Reload and review the addition again."));
        }
        catch (DbUpdateException exception) when (IsGroceryLineConflict(exception))
        {
            return await RecoverAsync(Conflict(
                "A matching grocery line changed during this save. Reload and review the addition again."));
        }

        var receipt = GroceryMutationPersistence.CreateReceipt(
            list, ownerId, command.CommandId, CommandType, fingerprint, resultIds, now);
        database.GroceryCommandReceipts.Add(receipt);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return await RecoverAsync(Conflict(
                "The grocery list changed during this save. Reload and review the addition again."));
        }
        catch (DbUpdateException exception) when (GroceryMutationPersistence.IsReceiptConflict(exception))
        {
            return await RecoverAsync(Conflict(
                "The grocery list changed during this save. Reload and review the addition again."));
        }

        return Success(receipt);

        async Task<GroceryWriteOutcome> RecoverAsync(GroceryWriteOutcome fallback)
        {
            var committed = await GroceryMutationPersistence.FindReceiptAfterRollbackAsync(
                databaseFactory, transaction, ownerId, command.CommandId, cancellationToken);
            if (committed is null)
            {
                return fallback;
            }

            return committed.CommandType == CommandType && committed.RequestFingerprint == fingerprint
                ? Success(committed)
                : Conflict("This command ID was already used with different content.");
        }
    }

}
