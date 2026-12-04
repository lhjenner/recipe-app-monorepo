using System.Text.RegularExpressions;
using RecipeApp.Api.Ingredients;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Recipes;

public enum RecipeNutritionCompleteness
{
    Complete,
    Partial,
    Unknown
}

public sealed record RecipeNutritionLineCalculation(
    Guid RecipeStepItemId,
    Guid IngredientId,
    string IngredientName,
    decimal? Grams,
    decimal? EnergyKcal,
    decimal? EnergyKj,
    string? UnresolvedReason,
    bool IsIncluded,
    bool HasStaleResolution);

public sealed record RecipeNutritionCalculation(
    decimal? YieldServings,
    decimal? RequestedServings,
    decimal KnownSubtotalKcal,
    decimal KnownSubtotalKj,
    decimal? EnergyPerServingKcal,
    decimal? EnergyPerServingKj,
    decimal? ConsumedEnergyKcal,
    decimal? ConsumedEnergyKj,
    RecipeNutritionCompleteness Completeness,
    RecipeNutritionCompleteness LineCompleteness,
    IReadOnlyList<RecipeNutritionLineCalculation> Lines);

public static partial class RecipeNutritionCalculator
{
    private const int PersistedEnergyScale = 6;

    public static RecipeNutritionCalculation Calculate(
        Recipe recipe,
        IReadOnlyDictionary<Guid, RecipeNutritionResolution> resolutions,
        decimal? confirmedYieldServings,
        decimal? requestedServings)
    {
        if (confirmedYieldServings is <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(confirmedYieldServings));
        }

        if (requestedServings is <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(requestedServings));
        }

        var lines = new List<RecipeNutritionLineCalculation>();
        var knownEnergyKcal = 0m;
        var hasUnresolvedLines = false;
        var hasKnownLines = false;

        foreach (var item in recipe.Steps
            .OrderBy(step => step.Position)
            .SelectMany(step => step.Items.OrderBy(stepItem => stepItem.Position))
            .Where(stepItem => stepItem.Kind == RecipeStepItemKind.Ingredient))
        {
            resolutions.TryGetValue(item.Id, out var savedResolution);
            var sourceFingerprint = RecipeNutritionSourceFingerprint.ForLine(item);
            var hasStaleResolution = savedResolution is not null
                && !string.Equals(
                    savedResolution.SourceFingerprint,
                    sourceFingerprint,
                    StringComparison.Ordinal);
            var resolution = hasStaleResolution ? null : savedResolution;

            var line = CalculateLine(item, resolution, hasStaleResolution);
            lines.Add(line);
            if (line.UnresolvedReason is not null)
            {
                hasUnresolvedLines = true;
            }
            else if (line.IsIncluded && line.EnergyKcal is not null)
            {
                hasKnownLines = true;
                try
                {
                    knownEnergyKcal += line.EnergyKcal.Value;
                }
                catch (OverflowException)
                {
                    hasUnresolvedLines = true;
                    lines[^1] = line with
                    {
                        EnergyKcal = null,
                        EnergyKj = null,
                        UnresolvedReason = "The calculated energy exceeds the supported range."
                    };
                }
            }
        }

        var normalizedSubtotal = NormalizeEnergy(knownEnergyKcal);
        var yieldServings = RecipeNutritionYield.FromSource(recipe.ServingsText) ?? confirmedYieldServings;
        var hasYield = yieldServings is > 0;
        var energyPerServing = hasYield
            ? knownEnergyKcal / yieldServings!.Value
            : (decimal?)null;
        var consumedEnergy = hasYield && requestedServings is > 0
            ? energyPerServing!.Value * requestedServings.Value
            : (decimal?)null;
        var completeness = !hasYield
            ? RecipeNutritionCompleteness.Unknown
            : hasUnresolvedLines
                ? RecipeNutritionCompleteness.Partial
                : RecipeNutritionCompleteness.Complete;
        var lineCompleteness = hasUnresolvedLines
            ? hasKnownLines
                ? RecipeNutritionCompleteness.Partial
                : RecipeNutritionCompleteness.Unknown
            : RecipeNutritionCompleteness.Complete;

        return new RecipeNutritionCalculation(
            yieldServings,
            requestedServings,
            normalizedSubtotal,
            NormalizeEnergy(knownEnergyKcal * 4.184m),
            energyPerServing is null ? null : NormalizeEnergy(energyPerServing.Value),
            energyPerServing is null ? null : NormalizeEnergy(energyPerServing.Value * 4.184m),
            consumedEnergy is null ? null : NormalizeEnergy(consumedEnergy.Value),
            consumedEnergy is null ? null : NormalizeEnergy(consumedEnergy.Value * 4.184m),
            completeness,
            lineCompleteness,
            lines);
    }

    public static decimal NormalizeEnergy(decimal energy) =>
        decimal.Round(energy, PersistedEnergyScale, MidpointRounding.AwayFromZero);

    public static decimal RoundForDisplay(decimal energy) =>
        decimal.Round(energy, 1, MidpointRounding.AwayFromZero);

    private static RecipeNutritionLineCalculation CalculateLine(
        RecipeStepItem item,
        RecipeNutritionResolution? resolution,
        bool hasStaleResolution)
    {
        var ingredient = item.Ingredient;
        var ingredientId = item.IngredientId ?? Guid.Empty;
        var ingredientName = ingredient?.Name ?? item.Text;
        if (ingredient is null)
        {
            return UnresolvedLine(
                item,
                ingredientId,
                ingredientName,
                "The Ingredient source is unavailable.",
                hasStaleResolution);
        }

        if (resolution?.IsIncluded == false)
        {
            return new(
                item.Id,
                ingredientId,
                ingredientName,
                null,
                null,
                null,
                null,
                false,
                hasStaleResolution);
        }

        if (resolution?.IsIncluded != true && IsAmbiguousSource(item))
        {
            return UnresolvedLine(
                item,
                ingredientId,
                ingredientName,
                "This optional or alternative Ingredient needs an explicit inclusion decision.",
                hasStaleResolution);
        }

        var amountText = resolution?.QuantityText ?? item.QuantityText;
        var unitText = resolution?.UnitText ?? item.UnitText;
        var conversion = resolution?.Grams is not null
            ? IngredientNutritionConversion.FromGrams(
                resolution.Grams.Value,
                ingredient.Nutrition?.EnergyKcal)
            : RecipeNutritionLineConverter.ConvertQuantity(amountText, unitText, ingredient);
        if (conversion.Status != IngredientConversionStatus.Known
            || conversion.Grams is null
            || conversion.EnergyKcal is null
            || conversion.EnergyKj is null)
        {
            return UnresolvedLine(
                item,
                ingredientId,
                ingredientName,
                conversion.UnresolvedReason ?? "This Ingredient line cannot be converted to energy.",
                hasStaleResolution);
        }

        return new(
            item.Id,
            ingredientId,
            ingredientName,
            conversion.Grams,
            conversion.EnergyKcal.Value,
            conversion.EnergyKj.Value,
            null,
            true,
            hasStaleResolution);
    }

    private static bool IsAmbiguousSource(RecipeStepItem item)
    {
        var source = string.Join(' ', item.Text, item.QuantityText, item.UnitText, item.NotesText);
        return AmbiguousTerm().IsMatch(source);
    }

    private static RecipeNutritionLineCalculation UnresolvedLine(
        RecipeStepItem item,
        Guid ingredientId,
        string ingredientName,
        string reason,
        bool hasStaleResolution) =>
        new(item.Id, ingredientId, ingredientName, null, null, null, reason, true, hasStaleResolution);

    [GeneratedRegex(@"\b(optional|to taste|as needed|as desired)\b|\bor\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex AmbiguousTerm();
}
