using RecipeApp.Api.Grocery;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Recipes;

internal static class RecipeNutritionSettingsRequestValidator
{
    internal static Dictionary<string, string[]> Validate(
        Recipe recipe,
        UpdateRecipeNutritionSettingsRequest request)
    {
        var errors = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        if (request.YieldServings is not null
            && (!IsWithinPrecision(request.YieldServings.Value, 3)
                || request.YieldServings <= 0
                || request.YieldServings > 100_000))
        {
            AddError(errors, nameof(request.YieldServings), "Yield must be positive, no greater than 100000, and have at most three decimal places.");
        }

        var availableItems = recipe.Steps
            .SelectMany(step => step.Items)
            .Where(item => item.Kind == RecipeStepItemKind.Ingredient)
            .ToDictionary(item => item.Id);
        var seen = new HashSet<Guid>();
        for (var index = 0; index < request.Lines.Count; index++)
        {
            var line = request.Lines[index];
            var field = $"Lines[{index}]";
            if (!seen.Add(line.RecipeStepItemId))
            {
                AddError(errors, $"{field}.RecipeStepItemId", "Each Ingredient line may be resolved only once.");
                continue;
            }

            if (!availableItems.TryGetValue(line.RecipeStepItemId, out var sourceItem))
            {
                AddError(errors, $"{field}.RecipeStepItemId", "The Ingredient line is not part of this Recipe.");
                continue;
            }

            var quantityText = NullIfWhiteSpace(line.QuantityText);
            var unitText = NullIfWhiteSpace(line.UnitText);
            var reason = NullIfWhiteSpace(line.Reason);
            var hasQuantity = quantityText is not null || unitText is not null;
            if ((quantityText is null) != (unitText is null))
            {
                AddError(errors, $"{field}.UnitText", "A resolved quantity and unit must be supplied together.");
            }
            if (line.Grams is not null && hasQuantity)
            {
                AddError(errors, $"{field}.Grams", "Specify either grams or a quantity and unit, not both.");
            }
            if (line.Grams is not null
                && (!IsWithinPrecision(line.Grams.Value, 3)
                    || line.Grams <= 0
                    || line.Grams > 100_000))
            {
                AddError(errors, $"{field}.Grams", "Grams must be positive, no greater than 100000, and have at most three decimal places.");
            }
            if (hasQuantity
                && (quantityText?.Length > 100
                    || unitText?.Length > 100
                    || string.IsNullOrWhiteSpace(unitText)
                    || QuantityInterpreter.InterpretRecipe(quantityText, unitText).Status
                        != QuantityInterpretationStatus.Known))
            {
                AddError(errors, $"{field}.QuantityText", "Enter a complete supported positive quantity and unit.");
            }

            var hasExplicitValue = line.Grams is not null || hasQuantity;
            var hasExplicitDecision = line.IsIncluded is not null;
            var hasAnyResolution = hasExplicitValue || hasExplicitDecision || reason is not null;
            if (hasAnyResolution && !hasExplicitDecision)
            {
                AddError(errors, $"{field}.IsIncluded", "Choose whether this line is included when adding a resolution.");
            }
            if (hasExplicitDecision && string.IsNullOrWhiteSpace(reason))
            {
                AddError(errors, $"{field}.Reason", "Explain the explicit inclusion or exclusion.");
            }
            if (reason?.Length > 500)
            {
                AddError(errors, $"{field}.Reason", "The resolution reason must be at most 500 characters.");
            }
            if (line.IsIncluded == false && hasExplicitValue)
            {
                AddError(errors, $"{field}.IsIncluded", "An excluded line cannot also have a resolved quantity.");
            }
            if (line.IsIncluded == true && !hasExplicitValue
                && (string.IsNullOrWhiteSpace(sourceItem.UnitText)
                    || QuantityInterpreter.InterpretRecipe(
                        sourceItem.QuantityText,
                        sourceItem.UnitText).Status != QuantityInterpretationStatus.Known))
            {
                AddError(errors, $"{field}.QuantityText", "An included line requires a supported source quantity or an explicit quantity and unit.");
            }
        }

        return errors.ToDictionary(pair => pair.Key, pair => pair.Value.ToArray(), StringComparer.Ordinal);
    }

    internal static string? NullIfWhiteSpace(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value;

    private static bool IsWithinPrecision(decimal value, int scale)
    {
        var bits = decimal.GetBits(value);
        var decimalScale = (bits[3] >> 16) & 0x7F;
        return decimalScale <= scale;
    }

    private static void AddError(
        IDictionary<string, List<string>> errors,
        string field,
        string message)
    {
        if (!errors.TryGetValue(field, out var messages))
        {
            messages = [];
            errors[field] = messages;
        }
        messages.Add(message);
    }
}
