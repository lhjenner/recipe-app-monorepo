using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Grocery;

internal static class GroceryRecipeQuantityRules
{
    public static bool TryCapturePreviousDemand(Dictionary<GroceryItem, decimal> items, GroceryItem item)
    {
        if (items.ContainsKey(item)) return true;
        if (!TryGetRecipeDemand(item, out var demand)) return false;
        items.Add(item, demand);
        return true;
    }

    public static bool TryGetRecipeDemand(GroceryItem item, out decimal recipeDemand)
    {
        try
        {
            var recipeContributions = item.Contributions
                .Where(contribution => contribution.Origin == GroceryContributionOrigin.Recipe
                    && contribution.State == GroceryContributionState.Outstanding
                    && !contribution.IsRestoredRecipeAssociation)
                .ToArray();

            if (item.Dimension == QuantityDimension.Count)
            {
                var countContributions = recipeContributions
                    .Where(contribution => contribution.Dimension == QuantityDimension.Count
                        && contribution.InterpretedAmount is not null
                        && string.Equals(contribution.CountLabel, item.CountLabel, StringComparison.Ordinal));
                if (!GroceryCountRequirement.Sum(countContributions).TryCeiling(out recipeDemand))
                {
                    return false;
                }
            }
            else
            {
                var hasRecipeSuggestion = recipeContributions.Length > 0;
                recipeDemand = hasRecipeSuggestion ? 1m : 0m;
            }

            return true;
        }
        catch (OverflowException)
        {
            recipeDemand = 0;
            return false;
        }
    }

    public static bool TryRecalculate(GroceryItem item, decimal previousRecipeDemand, out decimal outstandingQuantity)
    {
        try
        {
            if (!TryGetRecipeDemand(item, out var recipeDemand))
            {
                outstandingQuantity = 0;
                return false;
            }

            var manualDemand = item.Contributions
                .Where(contribution => contribution.State == GroceryContributionState.Outstanding
                    && contribution.Origin == GroceryContributionOrigin.Manual)
                .Sum(contribution => contribution.ManualPurchaseIncrement ?? 0m);
            var currentRecipeTarget = Math.Max(0,
                item.OutstandingPurchaseQuantity - manualDemand - item.RestoredPurchaseQuantity);
            var recipeTarget = recipeDemand == 0 ? 0
                : Math.Max(item.Dimension == QuantityDimension.Count && item.RestoredPurchaseQuantity == 0 ? 1 : 0,
                    checked(currentRecipeTarget + recipeDemand - previousRecipeDemand));
            outstandingQuantity = checked(recipeTarget + manualDemand + item.RestoredPurchaseQuantity);
            return GroceryDecimalContract.CanRepresent(outstandingQuantity);
        }
        catch (OverflowException)
        {
            outstandingQuantity = 0;
            return false;
        }
    }
}
