using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Grocery;

internal static class GroceryRecipeContributionRemoval
{
    public static string? CancelOutstanding(
        IEnumerable<GroceryContribution> contributions,
        DateTime nowUtc,
        out IReadOnlyCollection<GroceryItem> affectedItems)
    {
        var demandByItem = new Dictionary<GroceryItem, decimal>();
        foreach (var contribution in contributions)
        {
            if (contribution.GroceryItem is not { } item)
            {
                affectedItems = [];
                return "A grocery contribution has no associated item.";
            }
            if (!GroceryRecipeQuantityRules.TryCapturePreviousDemand(demandByItem, item))
            {
                affectedItems = [];
                return "The consolidated purchase target exceeds the supported range.";
            }
            contribution.State = GroceryContributionState.Cancelled;
        }

        foreach (var (item, previousDemand) in demandByItem)
        {
            if (!GroceryRecipeQuantityRules.TryRecalculate(item, previousDemand, out var quantity))
            {
                affectedItems = [];
                return "The consolidated purchase target exceeds the supported range.";
            }

            item.OutstandingPurchaseQuantity = quantity;
            item.State = quantity > 0
                ? GroceryItemState.Outstanding
                : GroceryItemState.Cancelled;
            item.UpdatedAtUtc = nowUtc;
        }

        affectedItems = demandByItem.Keys.ToArray();
        return null;
    }
}
