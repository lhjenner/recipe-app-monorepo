using FluentAssertions;
using RecipeApp.Api.Ingredients;

namespace RecipeApp.Api.UnitTests.Ingredients;

public sealed class IngredientNutritionConversionTests
{
    [Fact]
    public void Volume_serving_requires_density_and_uses_it_for_serving_and_count_conversion()
    {
        var metadata = new IngredientServingMetadata(
            null, null, 2, "slice", null, null, false, RecommendedServingMl: 100);

        var missingDensity = IngredientNutritionConversion.FromServing("1", 200, metadata);
        missingDensity.Status.Should().Be(IngredientConversionStatus.Unresolved);
        missingDensity.UnresolvedReason.Should().Contain("density");
        IngredientNutritionConversion.FromCount("1", "slice", 200, metadata)
            .UnresolvedReason.Should().Contain("density");

        var withDensity = metadata with { GramsPerMl = 0.9m };
        var serving = IngredientNutritionConversion.FromServing("1", 200, withDensity);
        var count = IngredientNutritionConversion.FromCount("1", "slice", 200, withDensity);
        serving.Grams.Should().Be(90);
        serving.EnergyKcal.Should().Be(180);
        count.Grams.Should().Be(45);
        count.EnergyKcal.Should().Be(90);
    }

    [Fact]
    public void Custard_serving_and_grams_are_equivalent()
    {
        var metadata = new IngredientServingMetadata(
            RecommendedServingGrams: 50,
            RecommendedServingLabel: "1 serving",
            CountPerServing: null,
            CountUnit: null,
            GramsPerMl: null,
            ServingSource: "Synthetic fixture",
            IsAveragePortion: false);

        var byServing = IngredientNutritionConversion.FromServing(
            "1",
            120,
            metadata);
        var byGrams = IngredientNutritionConversion.FromGrams(50, 120);

        byServing.Status.Should().Be(IngredientConversionStatus.Known);
        byServing.Grams.Should().Be(50);
        byServing.EnergyKcal.Should().Be(60);
        byServing.EnergyKj.Should().Be(251.04m);
        byGrams.EnergyKcal.Should().Be(60);
        byGrams.EnergyKj.Should().Be(251.04m);
    }

    [Fact]
    public void Toast_fractional_servings_match_count_and_grams()
    {
        var metadata = new IngredientServingMetadata(
            RecommendedServingGrams: 88,
            RecommendedServingLabel: "2 slices",
            CountPerServing: 2,
            CountUnit: "slice",
            GramsPerMl: null,
            ServingSource: "Synthetic fixture",
            IsAveragePortion: false);

        var byServing = IngredientNutritionConversion.FromServing("1 1/2", 200, metadata);
        var byGrams = IngredientNutritionConversion.FromGrams(132, 200);
        var byCount = IngredientNutritionConversion.FromCount("3", "slices", 200, metadata);

        byServing.Status.Should().Be(IngredientConversionStatus.Known);
        byServing.Grams.Should().Be(132);
        byServing.EnergyKcal.Should().Be(264);
        byServing.EnergyKj.Should().Be(1104.576m);
        byGrams.EnergyKcal.Should().Be(264);
        byCount.Grams.Should().Be(132);
        byCount.EnergyKcal.Should().Be(264);
    }

    [Fact]
    public void Missing_serving_or_density_remains_unresolved()
    {
        var noServing = IngredientNutritionConversion.FromServing(
            "1",
            100,
            new IngredientServingMetadata(null, null, null, null, null, null, false));
        var noDensity = IngredientNutritionConversion.FromVolume(
            "1",
            "tbsp",
            100,
            new IngredientServingMetadata(null, null, null, null, null, null, false));

        noServing.Status.Should().Be(IngredientConversionStatus.Unresolved);
        noServing.UnresolvedReason.Should().Contain("serving weight");
        noDensity.Status.Should().Be(IngredientConversionStatus.Unresolved);
        noDensity.UnresolvedReason.Should().Contain("density");
    }

    [Fact]
    public void Ml_never_defaults_to_grams()
    {
        var metadata = new IngredientServingMetadata(
            null,
            null,
            null,
            null,
            0.8m,
            "Source",
            false);
        var result = IngredientNutritionConversion.FromVolume("50", "ml", 100, metadata);

        result.Status.Should().Be(IngredientConversionStatus.Known);
        result.Grams.Should().Be(40);
    }
}
