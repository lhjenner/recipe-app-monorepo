using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Grocery;

internal static class GroceryCommonItemPromotionSupport
{
    public const string CommandType = "common-items-add";

    public static Dictionary<string, string[]> Validate(GroceryCommonItemsAddCommand? command)
    {
        var errors = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        if (command is null || command.CommandId == Guid.Empty)
        {
            errors["commandId"] = ["A command ID is required."];
        }

        if (command?.Items is null || command.Items.Count == 0)
        {
            errors["items"] = ["Select at least one Common item."];
        }
        else if (command.Items.Any(item => item.Id == Guid.Empty)
            || command.Items.Select(item => item.Id).Distinct().Count() != command.Items.Count)
        {
            errors["items"] = ["Selected Common item IDs must be valid and unique."];
        }

        if (command?.ReviewedDuplicates is null || command.SkippedItemIds is null)
        {
            errors["reviewedDuplicates"] = ["A duplicate-review decision is required."];
        }
        else if (command.SkippedItemIds.Distinct().Count() != command.SkippedItemIds.Count)
        {
            errors["skippedItemIds"] = ["Skipped Common item IDs must be unique."];
        }

        return errors;
    }

    public static async Task<GroceryWriteOutcome?> FindReplayAsync(
        AppDbContext database,
        GroceryList list,
        Guid ownerId,
        GroceryCommonItemsAddCommand command,
        string fingerprint,
        CancellationToken cancellationToken)
    {
        var receipt = await database.GroceryCommandReceipts
            .AsNoTracking()
            .SingleOrDefaultAsync(item => item.OwnerUserId == ownerId
                && item.GroceryListId == list.Id
                && item.CommandId == command.CommandId,
                cancellationToken);
        if (receipt is null)
        {
            return null;
        }

        return receipt.CommandType == CommandType && receipt.RequestFingerprint == fingerprint
            ? Success(receipt)
            : Conflict("This command ID was already used with different content.");
    }

    public static GroceryWriteOutcome Success(GroceryCommandReceipt receipt)
    {
        var response = JsonSerializer.Deserialize<GroceryCommandReceiptResponse>(receipt.ResultJson);
        return response is null
            ? Conflict("The saved grocery command receipt is invalid.")
            : new GroceryWriteOutcome(response, StatusCodes.Status201Created);
    }

    public static bool IsOwnerListConflict(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "IX_GroceryLists_OwnerUserId"
        };

    public static bool IsGroceryLineConflict(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "IX_GroceryItems_ActivePurchaseLineKey"
        };

    public static GroceryWriteOutcome Invalid(Dictionary<string, string[]> errors) =>
        new(null, StatusCodes.Status400BadRequest, "Validation failed", Errors: errors);

    public static GroceryWriteOutcome Conflict(string detail) =>
        new(null, StatusCodes.Status409Conflict, "Conflict", detail);
}
