using RecipeApp.Api.Grocery;

namespace RecipeApp.Api.Ingredients;

public enum IngredientConversionStatus
{
    Known,
    Unresolved
}

public sealed record IngredientServingMetadata(
    decimal? RecommendedServingGrams,
    string? RecommendedServingLabel,
    decimal? CountPerServing,
    string? CountUnit,
    decimal? GramsPerMl,
    string? ServingSource,
    bool IsAveragePortion,
    decimal? RecommendedServingMl = null);

public sealed record IngredientConversionResult(
    IngredientConversionStatus Status,
    decimal? Grams,
    decimal? EnergyKcal,
    decimal? EnergyKj,
    string? UnresolvedReason);

public static class IngredientNutritionConversion
{
    public static IngredientConversionResult FromGrams(decimal grams, decimal? energyKcalPer100g)
    {
        if (grams <= 0)
        {
            return Unresolved("The gram quantity must be positive.");
        }

        if (energyKcalPer100g is null)
        {
            return Unresolved("Ingredient nutrition is unknown.");
        }

        return FromKnownGrams(grams, energyKcalPer100g.Value);
    }

    public static IngredientConversionResult FromServing(
        string quantity,
        decimal? energyKcalPer100g,
        IngredientServingMetadata metadata)
    {
        var servingGrams = GetServingGrams(metadata);
        if (servingGrams is null)
        {
            return Unresolved(metadata.RecommendedServingMl is not null
                ? "The Ingredient density is missing."
                : "A recommended serving weight is missing.");
        }

        var interpreted = QuantityInterpreter.Interpret(quantity, "item");
        if (interpreted.Status != QuantityInterpretationStatus.Known || interpreted.Amount is null)
        {
            return Unresolved(interpreted.UnresolvedReason ?? "The serving quantity is invalid.");
        }

        return FromGrams(
            interpreted.Amount.Value * servingGrams.Value,
            energyKcalPer100g);
    }

    public static IngredientConversionResult FromCount(
        string quantity,
        string countUnit,
        decimal? energyKcalPer100g,
        IngredientServingMetadata metadata)
    {
        var servingGrams = GetServingGrams(metadata);
        if (servingGrams is null
            || metadata.CountPerServing is null
            || metadata.CountUnit is null)
        {
            return Unresolved(metadata.RecommendedServingMl is not null && metadata.GramsPerMl is null
                ? "The Ingredient density is missing."
                : "A matching count-to-serving conversion is missing.");
        }

        if (!IngredientCountUnitCatalog.TryNormalize(countUnit, out var requestedCountUnit))
        {
            return Unresolved("The count unit is not supported.");
        }

        if (!IngredientCountUnitCatalog.TryNormalize(metadata.CountUnit, out var savedCountUnit)
            || savedCountUnit != requestedCountUnit)
        {
            return Unresolved("The count unit does not match the saved serving conversion.");
        }

        var interpreted = QuantityInterpreter.Interpret(quantity, "item");
        if (interpreted.Status != QuantityInterpretationStatus.Known || interpreted.Amount is null)
        {
            return Unresolved(interpreted.UnresolvedReason ?? "The count quantity is invalid.");
        }

        var grams = interpreted.Amount.Value
            * servingGrams.Value
            / metadata.CountPerServing.Value;
        return FromGrams(grams, energyKcalPer100g);
    }

    public static IngredientConversionResult FromVolume(
        string quantity,
        string unit,
        decimal? energyKcalPer100g,
        IngredientServingMetadata metadata)
    {
        if (metadata.GramsPerMl is null)
        {
            return Unresolved("The Ingredient density is missing.");
        }

        var interpreted = QuantityInterpreter.Interpret(quantity, unit);
        if (interpreted.Status != QuantityInterpretationStatus.Known
            || interpreted.Dimension != QuantityDimension.Volume
            || interpreted.Amount is null)
        {
            return Unresolved(interpreted.UnresolvedReason ?? "The volume unit is invalid.");
        }

        var grams = interpreted.Amount.Value * metadata.GramsPerMl.Value;
        return FromGrams(grams, energyKcalPer100g);
    }

    private static IngredientConversionResult FromKnownGrams(decimal grams, decimal kcalPer100g)
    {
        var kcal = grams / 100m * kcalPer100g;
        var kj = kcal * 4.184m;
        return new(
            IngredientConversionStatus.Known,
            grams,
            kcal,
            kj,
            null);
    }

    private static decimal? GetServingGrams(IngredientServingMetadata metadata) =>
        metadata.RecommendedServingGrams
        ?? (metadata.RecommendedServingMl is decimal volume && metadata.GramsPerMl is decimal density
            ? volume * density
            : null);

    private static IngredientConversionResult Unresolved(string reason) =>
        new(IngredientConversionStatus.Unresolved, null, null, null, reason);
}
