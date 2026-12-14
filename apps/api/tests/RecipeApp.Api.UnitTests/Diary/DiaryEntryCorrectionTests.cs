using System.Text.Json;
using FluentAssertions;
using RecipeApp.Api.Diary;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.UnitTests.Diary;

public sealed class DiaryEntryCorrectionTests
{
    [Fact]
    public void Volume_serving_corrections_use_captured_volume_and_density()
    {
        var source = new Ingredient
        {
            Id = Guid.CreateVersion7(), OwnerUserId = Guid.CreateVersion7(), Name = "Milk", NormalizedName = "milk",
            Nutrition = new NutritionPer100g { EnergyKcal = 100 }, RecommendedServingMl = 100, GramsPerMl = 0.9m
        };
        var recorded = new DiaryEntryWriteRequest(DiaryEntryKind.Ingredient, source.Id, null,
            "Milk", """{"basis":"servings","servings":"1"}""");
        DiaryEntryCalculator.ValidateAndCalculate(recorded, source, null, null, null).Should().BeEmpty();
        var original = FromWrite(recorded);
        source.GramsPerMl = 1;
        var correction = recorded with { RequestedAmountJson = """{"basis":"servings","servings":"2"}""" };
        DiaryEntryCalculator.ValidateHistoricalCorrection(correction, original).Should().BeEmpty();
        Kcal(correction).Should().Be(180);
    }

    [Theory]
    [InlineData("""{"basis":"units","units":"1"}""", 44)]
    [InlineData("""{"basis":"servings","servings":"2"}""", 176)]
    [InlineData("""{"basis":"grams","grams":100}""", 100)]
    public void Ingredient_corrections_use_captured_energy_and_conversion_metadata(string amount, decimal expected)
    {
        var source = new Ingredient
        {
            Id = Guid.CreateVersion7(), OwnerUserId = Guid.CreateVersion7(), Name = "Toast", NormalizedName = "toast",
            Version = 3, Nutrition = new NutritionPer100g { EnergyKcal = 100 },
            RecommendedServingGrams = 88, CountPerServing = 2, CountUnit = "slice"
        };
        var recorded = new DiaryEntryWriteRequest(DiaryEntryKind.Ingredient, source.Id, null,
            "Toast", """{"basis":"units","units":"0.5"}""");
        DiaryEntryCalculator.ValidateAndCalculate(recorded, source, null, null, null).Should().BeEmpty();
        var original = FromWrite(recorded);
        source.Nutrition.EnergyKcal = 900;
        source.RecommendedServingGrams = 100;
        source.CountPerServing = 1;
        var correction = recorded with { RequestedAmountJson = amount };
        DiaryEntryCalculator.ValidateHistoricalCorrection(correction, original).Should().BeEmpty();
        Kcal(correction).Should().Be(expected);
        using var snapshot = JsonDocument.Parse(correction.CalculationSnapshotJson);
        snapshot.RootElement.GetProperty("source").GetProperty("version").GetUInt32().Should().Be(3);
        snapshot.RootElement.GetProperty("source").GetProperty("nutritionPer100G").GetDecimal().Should().Be(100);
    }

    [Theory]
    [InlineData("Complete")]
    [InlineData("Partial")]
    public void Recipe_corrections_scale_captured_subtotal_and_preserve_completeness(string completeness)
    {
        var original = RecipeEntry(2, completeness);
        var correction = new DiaryEntryWriteRequest(original.Kind, null, original.RecipeId, "Soup", """{"servings":2}""");
        DiaryEntryCalculator.ValidateHistoricalCorrection(correction, original).Should().BeEmpty();
        Kcal(correction).Should().Be(100);
        correction.Completeness.Should().Be(completeness);
        using var snapshot = JsonDocument.Parse(correction.CalculationSnapshotJson);
        snapshot.RootElement.GetProperty("requestedServings").GetDecimal().Should().Be(2);
        snapshot.RootElement.GetProperty("lines").GetArrayLength().Should().Be(1);
    }

    [Fact]
    public void Unknown_recipe_yield_stays_unknown_instead_of_becoming_zero()
    {
        var original = RecipeEntry(null, "Complete");
        var correction = new DiaryEntryWriteRequest(original.Kind, null, original.RecipeId, "Soup", """{"servings":2}""");
        DiaryEntryCalculator.ValidateHistoricalCorrection(correction, original).Should().BeEmpty();
        correction.EnergySnapshotJson.Should().BeNull();
        correction.Completeness.Should().Be("Unknown");
    }

    [Fact]
    public void An_explicit_manual_total_is_not_scaled_when_servings_change()
    {
        var original = RecipeEntry(2, "Partial");
        var correction = new DiaryEntryWriteRequest(original.Kind, null, original.RecipeId,
            "Soup", """{"servings":2,"manualKcal":75}""");
        DiaryEntryCalculator.ValidateHistoricalCorrection(correction, original).Should().BeEmpty();
        Kcal(correction).Should().Be(75);
        correction.Completeness.Should().Be("Complete");
    }

    [Fact]
    public void Missing_captured_basis_is_an_explicit_error_not_a_live_source_fallback()
    {
        var original = RecipeEntry(2, "Complete");
        original.CalculationSnapshotJson = "{}";
        var correction = new DiaryEntryWriteRequest(original.Kind, null, original.RecipeId, "Soup", """{"servings":2}""");
        DiaryEntryCalculator.ValidateHistoricalCorrection(correction, original)
            .Should().ContainKey("calculationSnapshotJson");
        correction.EnergySnapshotJson.Should().BeNull();
    }

    private static DiaryEntry RecipeEntry(decimal? yield, string completeness)
    {
        var id = Guid.CreateVersion7();
        return new DiaryEntry
        {
            Kind = DiaryEntryKind.Recipe, RecipeId = id, DisplayDescription = "Soup",
            RequestedAmountJson = """{"servings":1}""",
            CalculationSnapshotJson = JsonSerializer.Serialize(new
            {
                version = "prd06-v1", source = new { id, kind = "recipe", name = "Old Soup", version = 3 },
                yieldServings = yield, knownSubtotalKcal = 100, lineCompleteness = completeness,
                requestedServings = 1, lines = new[] { new { IngredientName = "Captured Ingredient", EnergyKcal = 100 } }
            })
        };
    }

    private static DiaryEntry FromWrite(DiaryEntryWriteRequest entry) => new()
    {
        Kind = entry.Kind, IngredientId = entry.IngredientId, RecipeId = entry.RecipeId,
        DisplayDescription = entry.DisplayDescription, RequestedAmountJson = entry.RequestedAmountJson,
        EnergySnapshotJson = entry.EnergySnapshotJson, CalculationSnapshotJson = entry.CalculationSnapshotJson,
        Completeness = entry.Completeness
    };

    private static decimal Kcal(DiaryEntryWriteRequest entry)
    {
        using var snapshot = JsonDocument.Parse(entry.EnergySnapshotJson!);
        return snapshot.RootElement.GetProperty("kcal").GetDecimal();
    }
}
