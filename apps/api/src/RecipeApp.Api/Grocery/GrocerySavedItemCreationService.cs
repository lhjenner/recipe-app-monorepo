using Microsoft.EntityFrameworkCore;
using Npgsql;
using RecipeApp.Api.Ingredients;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Grocery;

public sealed class GrocerySavedItemCreationService(
    IDbContextFactory<AppDbContext> databaseFactory,
    ICurrentUser currentUser,
    TimeProvider timeProvider)
{
    private const string CommonCommandType = "common-item-create";
    private const string PendingCommandType = "pending-item-create";

    public async Task<GrocerySavedItemOutcome> CreateCommonItemAsync(
        GrocerySavedItemCreateRequest request,
        CancellationToken cancellationToken)
        => await CreateAsync(request, GrocerySavedItemKind.Common, CommonCommandType, cancellationToken);

    public async Task<GrocerySavedItemOutcome> CreatePendingItemAsync(
        GrocerySavedItemCreateRequest request,
        CancellationToken cancellationToken)
        => await CreateAsync(request, GrocerySavedItemKind.Pending, PendingCommandType, cancellationToken);

    private async Task<GrocerySavedItemOutcome> CreateAsync(
        GrocerySavedItemCreateRequest request,
        GrocerySavedItemKind kind,
        string commandType,
        CancellationToken cancellationToken)
    {
        var errors = GrocerySavedItemServiceSupport.ValidateCreate(
            request.CommandId, request.Name, request.Quantity);
        if (errors.Count > 0)
        {
            return GrocerySavedItemServiceSupport.Invalid(errors);
        }

        var ownerId = currentUser.UserId;
        var fingerprint = GroceryCommandFingerprint.Compute(commandType, request);
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var replay = await GrocerySavedItemMutationPersistence.FindReplayAsync(
            database, ownerId, request.CommandId, commandType, fingerprint, cancellationToken);
        if (replay is not null)
        {
            return replay;
        }

        var name = IngredientWriteValidator.Clean(request.Name!);
        Ingredient? ingredient = null;
        if (request.IngredientId is not null)
        {
            ingredient = await database.Ingredients
                .SingleOrDefaultAsync(item => item.Id == request.IngredientId && item.OwnerUserId == ownerId,
                    cancellationToken);
            if (ingredient is null)
            {
                return GrocerySavedItemServiceSupport.NotFound();
            }

            if (ingredient.ArchivedAtUtc is not null || ingredient.ExcludeFromGroceryList)
            {
                return GrocerySavedItemServiceSupport.Invalid(new Dictionary<string, string[]>
                {
                    ["ingredientId"] = ["Select an active Ingredient that can be added to a grocery list."]
                });
            }

            if (!string.Equals(
                    IngredientWriteValidator.Normalize(name),
                    ingredient.NormalizedName,
                    StringComparison.Ordinal))
            {
                return GrocerySavedItemServiceSupport.Invalid(new Dictionary<string, string[]>
                {
                    ["ingredientId"] = ["The selected Ingredient changed. Select it again."]
                });
            }

            name = ingredient.Name;
        }

        var normalizedName = IngredientWriteValidator.Normalize(name);
        var now = timeProvider.GetUtcNow().UtcDateTime;
        var item = new GrocerySavedItem
        {
            OwnerUserId = ownerId,
            Kind = kind,
            IngredientId = ingredient?.Id,
            NameSnapshot = name,
            NormalizedName = normalizedName,
            Quantity = request.Quantity,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };
        database.GrocerySavedItems.Add(item);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
            var outcome = new GrocerySavedItemOutcome(
                GrocerySavedItemServiceSupport.ToResponse(item), StatusCodes.Status201Created);
            database.GrocerySavedItemCommandReceipts.Add(GrocerySavedItemMutationPersistence.CreateReceipt(
                ownerId, request.CommandId, commandType, fingerprint, outcome,
                timeProvider.GetUtcNow().UtcDateTime));
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return outcome;
        }
        catch (DbUpdateException exception) when (GrocerySavedItemServiceSupport.IsDuplicateName(exception))
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory,
                transaction,
                ownerId,
                request.CommandId,
                commandType,
                fingerprint,
                GrocerySavedItemServiceSupport.Conflict(
                    kind == GrocerySavedItemKind.Common
                        ? "An item with this name already exists in Common Items."
                        : "An item with this name already exists in Pending Items."),
                cancellationToken);
        }
        catch (DbUpdateException exception) when (GrocerySavedItemMutationPersistence.IsReceiptConflict(exception))
        {
            return await GrocerySavedItemMutationPersistence.RecoverAfterRollbackAsync(
                databaseFactory,
                transaction,
                ownerId,
                request.CommandId,
                commandType,
                fingerprint,
                GrocerySavedItemServiceSupport.Conflict("This command ID was already used with different content."),
                cancellationToken);
        }
    }
}
