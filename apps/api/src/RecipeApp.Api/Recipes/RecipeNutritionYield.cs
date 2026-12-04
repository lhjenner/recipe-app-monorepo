using RecipeApp.Api.Grocery;

namespace RecipeApp.Api.Recipes;

internal static class RecipeNutritionYield
{
    internal static decimal? FromSource(string? servingsText)
    {
        var interpreted = QuantityInterpreter.Interpret(servingsText, "item");
        return interpreted.Status == QuantityInterpretationStatus.Known
            && interpreted.Amount is > 0 and <= 100_000
            && decimal.Round(interpreted.Amount.Value, 3) == interpreted.Amount.Value
                ? interpreted.Amount
                : null;
    }
}
