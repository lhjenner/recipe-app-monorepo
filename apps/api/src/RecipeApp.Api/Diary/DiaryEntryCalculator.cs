using System.Text.Json;
using System.Text.Json.Nodes;
using RecipeApp.Api.Grocery;
using RecipeApp.Api.Infrastructure.Persistence;
using RecipeApp.Api.Ingredients;
using RecipeApp.Api.Recipes;

namespace RecipeApp.Api.Diary;

public sealed record DiaryEntryCalculation(
    string Completeness,
    string RequestedAmountJson,
    string EnergySnapshotJson,
    string CalculationSnapshotJson);

public static partial class DiaryEntryCalculator
{
    private const decimal KilojoulesPerKilocalorie = 4.184m;

    public static Dictionary<string, string[]> ValidateAndCalculate(
        DiaryEntryWriteRequest request,
        Ingredient? ingredient,
        Recipe? recipe,
        RecipeNutritionSetting? setting,
        IReadOnlyDictionary<Guid, RecipeNutritionResolution>? resolutions)
    {
        var errors = new Dictionary<string, string[]>();
        var root = ParseJsonObject(request.RequestedAmountJson, "requestedAmountJson", errors);
        if (root is null)
        {
            return errors;
        }

        if (request.Kind == DiaryEntryKind.Ingredient)
        {
            CalculateIngredient(request, root, ingredient, errors);
        }
        else if (request.Kind == DiaryEntryKind.Recipe)
        {
            CalculateRecipe(request, root, recipe, setting, resolutions, errors);
        }
        else
        {
            CalculateFreeText(request, root, errors);
        }

        return errors;
    }

    private static JsonObject? ParseJsonObject(
        string json,
        string field,
        Dictionary<string, string[]> errors)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            if (document.RootElement.ValueKind != JsonValueKind.Object)
            {
                AddError(errors, field, "Must be a JSON object.");
                return null;
            }
            return JsonNode.Parse(json)?.AsObject();
        }
        catch (JsonException)
        {
            AddError(errors, field, "Must be valid JSON.");
            return null;
        }
    }

    private static void CalculateIngredient(
        DiaryEntryWriteRequest request,
        JsonObject amount,
        Ingredient? ingredient,
        Dictionary<string, string[]> errors)
    {
        if (ingredient is null)
        {
            AddError(errors, "ingredientId", "The Ingredient source is unavailable.");
            return;
        }

        var metadata = new IngredientServingMetadata(
            ingredient.RecommendedServingGrams,
            ingredient.RecommendedServingLabel,
            ingredient.CountPerServing,
            ingredient.CountUnit,
            ingredient.GramsPerMl,
            ingredient.ServingSource,
            ingredient.IsAveragePortion,
            ingredient.RecommendedServingMl);

        if (amount.ContainsManualUnitPair())
        {
            AddError(errors, "energy", "Provide one authoritative manual value: kcal or kJ, not both.");
            return;
        }

        IngredientConversionResult conversion;
        var basis = amount.GetString("basis");
        if (basis == "grams")
        {
            var grams = amount.GetDecimal("grams");
            conversion = grams is > 0
                && grams.Value <= 100_000
                && decimal.Round(grams.Value, 3) == grams.Value
                ? IngredientNutritionConversion.FromGrams(grams.Value, ingredient.Nutrition?.EnergyKcal)
                : new IngredientConversionResult(
                    IngredientConversionStatus.Unresolved,
                    null,
                    null,
                    null,
                    "Gram quantity must be positive, at most 100000, and use at most three decimal places.");
        }
        else if (basis == "servings")
        {
            var servings = amount.GetString("servings");
            conversion = IngredientNutritionConversion.FromServing(
                servings ?? string.Empty, ingredient.Nutrition?.EnergyKcal, metadata);
        }
        else if (basis == "units")
        {
            var units = amount.GetString("units") ?? string.Empty;
            var quantity = QuantityInterpreter.Interpret(units, "item");
            if (quantity.Status != QuantityInterpretationStatus.Known
                || quantity.Amount is null
                || quantity.Amount.Value > 100_000
                || decimal.Round(quantity.Amount.Value, 3) != quantity.Amount.Value)
            {
                AddError(errors, "requestedAmountJson",
                    "Unit quantity must be positive, at most 100000, and use at most three decimal places.");
                return;
            }
            conversion = IngredientNutritionConversion.FromCount(
                units, metadata.CountUnit ?? string.Empty, ingredient.Nutrition?.EnergyKcal, metadata);
        }
        else
        {
            AddError(errors, "requestedAmountJson", "Use 'grams', 'servings' or 'units' as the Ingredient amount basis.");
            return;
        }

        ApplyManualOverride(request, amount, conversion.Status == IngredientConversionStatus.Known
            ? conversion.EnergyKcal
            : null, out var snapshot, out var completeness, out var overrideError);
        if (overrideError is not null)
        {
            AddError(errors, "energy", overrideError);
            return;
        }

        if (conversion.Status == IngredientConversionStatus.Unresolved && overrideError is null
            && !amount.HasManualEnergy())
        {
            completeness = "Unknown";
        }
        else if (conversion.Status == IngredientConversionStatus.Unresolved)
        {
            completeness = "Unknown";
        }
        else
        {
            completeness = "Complete";
        }

        SetCalculatedJson(request, amount, snapshot, completeness,
            new
            {
                version = "prd06-v1",
                source = new
                {
                    kind = "ingredient",
                    id = ingredient.Id,
                    name = ingredient.Name,
                    version = ingredient.Version,
                    nutritionPer100G = ingredient.Nutrition?.EnergyKcal,
                    serving = metadata,
                },
                grams = conversion.Grams,
                unresolvedReason = conversion.UnresolvedReason
            });
    }

    private static void CalculateRecipe(
        DiaryEntryWriteRequest request,
        JsonObject amount,
        Recipe? recipe,
        RecipeNutritionSetting? setting,
        IReadOnlyDictionary<Guid, RecipeNutritionResolution>? resolutions,
        Dictionary<string, string[]> errors)
    {
        if (recipe is null)
        {
            AddError(errors, "recipeId", "The Recipe source is unavailable.");
            return;
        }

        var servings = amount.GetDecimal("servings");
        if (servings is null or <= 0)
        {
            AddError(errors, "requestedAmountJson", "Recipe servings must be positive.");
            return;
        }
        if (servings.Value > 100_000 || decimal.Round(servings.Value, 3) != servings.Value)
        {
            AddError(errors, "requestedAmountJson", "Recipe servings must use at most three decimal places and be at most 100000.");
            return;
        }
        if (amount.ContainsManualUnitPair())
        {
            AddError(errors, "energy", "Provide one authoritative manual value: kcal or kJ, not both.");
            return;
        }

        var calculation = RecipeNutritionCalculator.Calculate(
            recipe,
            resolutions ?? new Dictionary<Guid, RecipeNutritionResolution>(),
            setting?.YieldServings,
            servings);
        ApplyManualOverride(request, amount,
            calculation.ConsumedEnergyKcal,
            out var snapshot,
            out var completeness,
            out var overrideError);
        if (overrideError is not null)
        {
            AddError(errors, "energy", overrideError);
            return;
        }

        if (!amount.HasManualEnergy())
        {
            completeness = calculation.Completeness.ToString();
        }

        SetCalculatedJson(request, amount, snapshot, completeness,
            new
            {
                version = "prd06-v1",
                source = new
                {
                    kind = "recipe",
                    id = recipe.Id,
                    name = recipe.Name,
                    version = recipe.Version,
                    servingsText = recipe.ServingsText,
                    confirmedYield = setting?.YieldServings
                },
                yieldServings = calculation.YieldServings,
                requestedServings = servings,
                knownSubtotalKcal = calculation.KnownSubtotalKcal,
                lineCompleteness = calculation.LineCompleteness.ToString(),
                lines = calculation.Lines
            });
    }

    private static void CalculateFreeText(
        DiaryEntryWriteRequest request,
        JsonObject amount,
        Dictionary<string, string[]> errors)
    {
        if (amount.ContainsManualUnitPair())
        {
            AddError(errors, "energy", "Provide one authoritative manual value: kcal or kJ, not both.");
            return;
        }
        var manual = amount.GetManualEnergy();
        if (manual is null)
        {
            SetCalculatedJson(request, amount, null, "Unknown",
                new { version = "prd06-v1", source = new { kind = "freeText" } });
            return;
        }

        if (manual.Value.Value is < 0)
        {
            AddError(errors, "energy", "Manual energy must be nonnegative.");
            return;
        }

        var kcal = manual.Value.Unit == "kj"
            ? manual.Value.Value / KilojoulesPerKilocalorie
            : manual.Value.Value;
        kcal = RecipeNutritionCalculator.NormalizeEnergy(kcal);
        var energy = JsonSerializer.Serialize(new
        {
            kcal,
            kj = RecipeNutritionCalculator.NormalizeEnergy(kcal * KilojoulesPerKilocalorie),
            authoritativeUnit = manual.Value.Unit,
            authoritativeValue = manual.Value.Value,
            label = "Manual"
        });
        SetCalculatedJson(request, amount, energy, "Complete",
            new
            {
                version = "prd06-v1",
                source = new { kind = "freeText" },
                manual = new
                {
                    unit = manual.Value.Unit,
                    value = manual.Value.Value
                }
            });
    }

    private static void ApplyManualOverride(
        DiaryEntryWriteRequest request,
        JsonObject amount,
        decimal? calculatedKcal,
        out string? energySnapshot,
        out string completeness,
        out string? error)
    {
        energySnapshot = null;
        completeness = "Complete";
        error = null;

        var manual = amount.GetManualEnergy();
        if (manual is null)
        {
            if (calculatedKcal is null)
            {
                completeness = "Unknown";
                return;
            }

            var kcal = RecipeNutritionCalculator.NormalizeEnergy(calculatedKcal.Value);
            energySnapshot = JsonSerializer.Serialize(new
            {
                kcal,
                kj = RecipeNutritionCalculator.NormalizeEnergy(kcal * KilojoulesPerKilocalorie),
                authoritativeUnit = "kcal",
                authoritativeValue = kcal,
                label = "Calculated"
            });
            return;
        }

        if (manual.Value.Value is < 0)
        {
            error = "Manual energy must be nonnegative.";
            return;
        }

        var manualKcal = manual.Value.Unit == "kj"
            ? manual.Value.Value / KilojoulesPerKilocalorie
            : manual.Value.Value;
        manualKcal = RecipeNutritionCalculator.NormalizeEnergy(manualKcal);
        energySnapshot = JsonSerializer.Serialize(new
        {
            kcal = manualKcal,
            kj = RecipeNutritionCalculator.NormalizeEnergy(manualKcal * KilojoulesPerKilocalorie),
            authoritativeUnit = manual.Value.Unit,
            authoritativeValue = manual.Value.Value,
            label = "Manual/Estimated"
        });
        completeness = "Complete";
    }

    private static void SetCalculatedJson(
        DiaryEntryWriteRequest request,
        JsonObject amount,
        string? energySnapshot,
        string completeness,
        object calculationSnapshot)
    {
        request.RequestedAmountJson = JsonSerializer.Serialize(amount);
        request.EnergySnapshotJson = energySnapshot;
        request.Completeness = completeness;
        request.CalculationSnapshotJson = JsonSerializer.Serialize(calculationSnapshot);
    }

    private static void AddError(
        Dictionary<string, string[]> errors,
        string field,
        string message)
    {
        errors[field] = [message];
    }
}

internal static class DiaryJsonExtensions
{
    public static string? GetString(this JsonObject value, string name) =>
        value.TryGetPropertyValue(name, out var node) && node is JsonValue jsonValue
            && jsonValue.TryGetValue(out string? stringValue)
                ? stringValue
            : null;

    public static decimal? GetDecimal(this JsonObject value, string name)
    {
        if (!value.TryGetPropertyValue(name, out var node) || node is null)
        {
            return null;
        }

        return node is JsonValue jsonValue
            && jsonValue.TryGetValue(out decimal decimalValue)
                ? decimalValue
                : null;
    }

    public static bool HasManualEnergy(this JsonObject value) =>
        value.GetManualEnergy().HasValue;

    public static bool ContainsManualUnitPair(this JsonObject value) =>
        value.GetDecimal("manualKcal").HasValue
        && value.GetDecimal("manualKj").HasValue;

    public static (string Unit, decimal Value)? GetManualEnergy(this JsonObject value)
    {
        var kcal = value.GetDecimal("manualKcal");
        if (kcal is not null)
        {
            return ("kcal", kcal.Value);
        }

        var kj = value.GetDecimal("manualKj");
        return kj is null ? null : ("kj", kj.Value);
    }
}
