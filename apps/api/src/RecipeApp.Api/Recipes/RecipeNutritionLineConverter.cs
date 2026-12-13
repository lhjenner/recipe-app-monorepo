using System.Globalization;
using RecipeApp.Api.Grocery;
using RecipeApp.Api.Ingredients;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Recipes;

internal static class RecipeNutritionLineConverter
{
    internal static IngredientConversionResult ConvertQuantity(
        string? quantityText,
        string? unitText,
        Ingredient ingredient)
    {
        if (string.IsNullOrWhiteSpace(unitText))
        {
            return Unresolved("A unit is required; blank units are not treated as items.");
        }

        var interpreted = QuantityInterpreter.InterpretRecipe(quantityText, unitText);
        if (interpreted.Status != QuantityInterpretationStatus.Known
            || interpreted.Amount is null
            || interpreted.Dimension is null)
        {
            return Unresolved(interpreted.UnresolvedReason ?? "The quantity or unit is not supported.");
        }

        try
        {
            return interpreted.Dimension.Value switch
            {
                QuantityDimension.Mass => IngredientNutritionConversion.FromGrams(
                    interpreted.Amount.Value,
                    ingredient.Nutrition?.EnergyKcal),
                QuantityDimension.Volume => ingredient.GramsPerMl is null
                    ? Unresolved("The Ingredient density is missing.")
                    : IngredientNutritionConversion.FromGrams(
                        interpreted.Amount.Value * ingredient.GramsPerMl.Value,
                        ingredient.Nutrition?.EnergyKcal),
                QuantityDimension.Count when interpreted.CountLabel is not null =>
                    IngredientNutritionConversion.FromCount(
                        interpreted.Amount.Value.ToString(CultureInfo.InvariantCulture),
                        interpreted.CountLabel,
                        ingredient.Nutrition?.EnergyKcal,
                        ToServingMetadata(ingredient)),
                _ => Unresolved("The Ingredient quantity cannot be converted to grams.")
            };
        }
        catch (OverflowException)
        {
            return Unresolved("The Ingredient quantity exceeds the supported calculation range.");
        }
    }

    private static IngredientServingMetadata ToServingMetadata(Ingredient ingredient) =>
        new(
            ingredient.RecommendedServingGrams,
            ingredient.RecommendedServingLabel,
            ingredient.CountPerServing,
            ingredient.CountUnit,
            ingredient.GramsPerMl,
            ingredient.ServingSource,
            ingredient.IsAveragePortion,
            ingredient.RecommendedServingMl);

    private static IngredientConversionResult Unresolved(string reason) =>
        new(IngredientConversionStatus.Unresolved, null, null, null, reason);
}
