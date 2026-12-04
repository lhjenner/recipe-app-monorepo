using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Recipes;

internal static class RecipeNutritionSettingsResponseBuilder
{
    internal static RecipeNutritionSettingsResponse Build(
        Recipe recipe,
        RecipeNutritionSetting? setting,
        IReadOnlyDictionary<Guid, RecipeNutritionResolution> resolutions)
    {
        var sourceYield = RecipeNutritionYield.FromSource(recipe.ServingsText);
        var hasStaleYield = sourceYield is null && setting?.YieldServings is not null
            && !string.Equals(
                setting.YieldSourceFingerprint,
                RecipeNutritionSourceFingerprint.ForYield(recipe.ServingsText),
                StringComparison.Ordinal);
        var effectiveYield = hasStaleYield ? null : setting?.YieldServings;
        var calculation = RecipeNutritionCalculator.Calculate(recipe, resolutions, effectiveYield, null);
        var lines = calculation.Lines.Select(line =>
        {
            resolutions.TryGetValue(line.RecipeStepItemId, out var resolution);
            var item = recipe.Steps.SelectMany(step => step.Items)
                .Single(source => source.Id == line.RecipeStepItemId);
            return new RecipeNutritionLineResponse(
                line.RecipeStepItemId,
                line.IngredientId,
                line.IngredientName,
                item.QuantityText,
                item.UnitText,
                resolution?.QuantityText,
                resolution?.UnitText,
                resolution?.Grams,
                resolution?.IsIncluded,
                resolution?.Reason,
                RecipeNutritionSourceFingerprint.ForLine(item),
                line.HasStaleResolution,
                line.Grams,
                line.EnergyKcal,
                line.EnergyKj,
                line.UnresolvedReason);
        }).ToArray();

        return new RecipeNutritionSettingsResponse(
            recipe.Id,
            RecipeNutritionSourceFingerprint.ForRecipe(recipe),
            recipe.Version,
            setting?.Version ?? 0,
            recipe.ServingsText,
            calculation.YieldServings ?? setting?.YieldServings,
            hasStaleYield,
            sourceYield is not null,
            calculation.KnownSubtotalKcal,
            calculation.KnownSubtotalKj,
            calculation.EnergyPerServingKcal,
            calculation.EnergyPerServingKj,
            calculation.Completeness,
            calculation.LineCompleteness,
            lines);
    }
}
