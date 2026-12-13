using System.Text.Json;
using System.Text.Json.Nodes;
using RecipeApp.Api.Ingredients;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Diary;

public static partial class DiaryEntryCalculator
{
    public static Dictionary<string, string[]> ValidateHistoricalCorrection(
        DiaryEntryWriteRequest request, DiaryEntry original)
    {
        if (original.Kind == DiaryEntryKind.FreeText)
            return ValidateAndCalculate(request, null, null, null, null);

        var errors = new Dictionary<string, string[]>();
        var amount = ParseJsonObject(request.RequestedAmountJson, "requestedAmountJson", errors);
        var captured = ParseJsonObject(original.CalculationSnapshotJson, "calculationSnapshotJson", errors);
        if (amount is null || captured is null) return errors;
        if (captured.GetString("version") != "prd06-v1" || captured["source"] is not JsonObject source
            || !Guid.TryParse(source.GetString("id"), out var sourceId)
            || sourceId != (original.IngredientId ?? original.RecipeId))
        {
            AddError(errors, "calculationSnapshotJson", "The recorded nutrition basis is unavailable; remove and re-add this item to choose a new basis.");
            return errors;
        }
        if ((amount.ContainsKey("manualKcal") && amount.GetDecimal("manualKcal") is null)
            || (amount.ContainsKey("manualKj") && amount.GetDecimal("manualKj") is null))
        {
            AddError(errors, "energy", "Manual energy must be a nonnegative number.");
            return errors;
        }
        if (amount.ContainsManualUnitPair())
        {
            AddError(errors, "energy", "Provide one authoritative manual value: kcal or kJ, not both.");
            return errors;
        }
        if (original.Kind == DiaryEntryKind.Ingredient)
        {
            try
            {
                var ingredient = source.Deserialize<CapturedIngredient>(new JsonSerializerOptions(JsonSerializerDefaults.Web));
                if (ingredient is null || ingredient.Serving is null || string.IsNullOrWhiteSpace(ingredient.Name))
                    AddError(errors, "calculationSnapshotJson", "The recorded Ingredient conversion data is unavailable.");
                else
                {
                    var serving = ingredient.Serving;
                    CalculateIngredient(request, amount, new Ingredient
                    {
                        Id = sourceId, OwnerUserId = original.OwnerUserId, Name = ingredient.Name,
                        NormalizedName = ingredient.Name.ToLowerInvariant(), Version = ingredient.Version,
                        Nutrition = ingredient.NutritionPer100G is decimal kcal ? new NutritionPer100g { EnergyKcal = kcal } : null,
                        RecommendedServingGrams = serving.RecommendedServingGrams,
                        RecommendedServingMl = serving.RecommendedServingMl,
                        RecommendedServingLabel = serving.RecommendedServingLabel,
                        CountPerServing = serving.CountPerServing, CountUnit = serving.CountUnit,
                        GramsPerMl = serving.GramsPerMl, ServingSource = serving.ServingSource,
                        IsAveragePortion = serving.IsAveragePortion
                    }, errors);
                }
            }
            catch (JsonException)
            {
                AddError(errors, "calculationSnapshotJson", "The recorded Ingredient conversion data is invalid.");
            }
        }
        else
            CorrectRecipe(request, amount, captured, errors);
        return errors;
    }

    private static void CorrectRecipe(DiaryEntryWriteRequest request, JsonObject amount, JsonObject captured,
        Dictionary<string, string[]> errors)
    {
        var servings = amount.GetDecimal("servings");
        if (servings is null or <= 0 or > 100_000 || decimal.Round(servings.Value, 3) != servings.Value)
        {
            AddError(errors, "requestedAmountJson", "Recipe servings must be positive, use at most three decimal places and be at most 100000.");
            return;
        }
        var subtotal = captured.GetDecimal("knownSubtotalKcal");
        var yield = captured.GetDecimal("yieldServings");
        var lines = captured.GetString("lineCompleteness");
        if (subtotal is null or < 0 || !captured.ContainsKey("yieldServings")
            || (captured["yieldServings"] is not null && yield is null or <= 0)
            || lines is not ("Complete" or "Partial" or "Unknown"))
        {
            AddError(errors, "calculationSnapshotJson", "The recorded Recipe calculation data is invalid.");
            return;
        }
        decimal? energy;
        try
        {
            energy = yield is > 0 ? subtotal.Value / yield.Value * servings.Value : null;
        }
        catch (OverflowException)
        {
            AddError(errors, "requestedAmountJson", "The corrected energy exceeds the supported range.");
            return;
        }
        ApplyManualOverride(request, amount, energy,
            out var snapshot, out var completeness, out var error);
        if (error is not null)
        {
            AddError(errors, "energy", error);
            return;
        }
        if (!amount.HasManualEnergy())
            completeness = yield is > 0 ? lines == "Complete" ? "Complete" : "Partial" : "Unknown";
        captured["requestedServings"] = servings.Value;
        SetCalculatedJson(request, amount, snapshot, completeness, captured);
    }

    private sealed record CapturedIngredient(
        string Name, uint Version, decimal? NutritionPer100G, IngredientServingMetadata? Serving);
}
