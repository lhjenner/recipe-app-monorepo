using RecipeApp.Api.Grocery;

namespace RecipeApp.Api.Ingredients;

internal static class IngredientCountUnitCatalog
{
    public static bool TryNormalize(string? value, out string canonicalUnit)
    {
        canonicalUnit = string.Empty;
        var normalized = string.Join(' ', (value ?? string.Empty)
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
            .ToLowerInvariant();
        if (QuantityUnitCatalog.TryGet(normalized, out var definition, out _)
            && definition.Dimension == QuantityDimension.Count)
        {
            canonicalUnit = definition.CountLabel!;
            return true;
        }

        canonicalUnit = normalized switch
        {
            "bar" or "bars" => "bar",
            "avocado" or "avocados" => "avocado",
            _ => string.Empty
        };
        return canonicalUnit.Length > 0;
    }
}
