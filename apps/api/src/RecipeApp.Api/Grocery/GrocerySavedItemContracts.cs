namespace RecipeApp.Api.Grocery;

public sealed record GrocerySavedItemResponse(
    Guid Id,
    Guid? IngredientId,
    string Name,
    int Quantity,
    uint Version);

public sealed record GrocerySavedItemCreateRequest(
    Guid CommandId,
    string? Name,
    int Quantity = 1,
    Guid? IngredientId = null);

public sealed record GrocerySavedItemQuantityRequest(
    Guid CommandId,
    uint ExpectedItemVersion,
    int Quantity);

public sealed record GrocerySavedItemSelection(Guid Id, uint ExpectedVersion);

public sealed record GroceryCommonItemsAddCommand(
    Guid CommandId,
    uint ExpectedListVersion,
    IReadOnlyList<GrocerySavedItemSelection> Items,
    IReadOnlyList<GroceryDuplicateReview> ReviewedDuplicates,
    IReadOnlyList<Guid> SkippedItemIds);

public sealed record GroceryPendingItemsAddCommand(
    Guid CommandId,
    uint ExpectedListVersion,
    IReadOnlyList<GrocerySavedItemSelection> Items,
    IReadOnlyList<GroceryDuplicateReview> ReviewedDuplicates,
    IReadOnlyList<Guid> SkippedItemIds);

public sealed record GrocerySavedItemOutcome(
    GrocerySavedItemResponse? Item,
    int StatusCode,
    string? Title = null,
    string? Detail = null,
    Dictionary<string, string[]>? Errors = null);
