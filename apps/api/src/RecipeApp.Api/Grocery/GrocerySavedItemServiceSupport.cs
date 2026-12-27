using Microsoft.EntityFrameworkCore;
using Npgsql;
using RecipeApp.Api.Ingredients;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Grocery;

internal static class GrocerySavedItemServiceSupport
{
    public static Dictionary<string, string[]> ValidateCreate(Guid commandId, string? name, int quantity)
    {
        var errors = ValidationErrors(commandId, quantity);
        var cleanName = name is null ? string.Empty : IngredientWriteValidator.Clean(name);
        if (cleanName.Length == 0)
        {
            errors["name"] = ["Name is required."];
        }
        else if (cleanName.Length > 200)
        {
            errors["name"] = ["Name must be 200 characters or fewer."];
        }

        return errors;
    }

    public static Dictionary<string, string[]> ValidationErrors(Guid commandId, int quantity)
    {
        var errors = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        if (commandId == Guid.Empty)
        {
            errors["commandId"] = ["A command ID is required."];
        }

        if (!IsQuantityValid(quantity))
        {
            errors["quantity"] = ["Quantity must be a whole number between 1 and 9,999."];
        }

        return errors;
    }

    public static bool IsQuantityValid(int quantity) => quantity is >= 1 and <= 9999;

    public static GrocerySavedItemResponse ToResponse(GrocerySavedItem item) =>
        new(item.Id, item.IngredientId, item.NameSnapshot, item.Quantity, item.Version);

    public static bool IsDuplicateName(DbUpdateException exception) =>
        exception.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "IX_GrocerySavedItems_OwnerUserId_Kind_NormalizedName"
        };

    public static GrocerySavedItemOutcome Invalid(Dictionary<string, string[]> errors) =>
        new(null, StatusCodes.Status400BadRequest, "Validation failed", Errors: errors);

    public static GrocerySavedItemOutcome NotFound() =>
        new(null, StatusCodes.Status404NotFound);

    public static GrocerySavedItemOutcome Conflict(string detail) =>
        new(null, StatusCodes.Status409Conflict, "Conflict", detail);
}
