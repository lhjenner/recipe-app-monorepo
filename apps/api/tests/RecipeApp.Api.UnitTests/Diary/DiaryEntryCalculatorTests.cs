using FluentAssertions;
using RecipeApp.Api.Diary;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.UnitTests.Diary;

public sealed class DiaryEntryCalculatorTests
{
    [Fact]
    public void Ingredient_gram_and_serving_inputs_produce_the_same_toast_energy()
    {
        var ingredient = new Ingredient
        {
            Id = Guid.CreateVersion7(),
            OwnerUserId = Guid.CreateVersion7(),
            Name = "Toast",
            NormalizedName = "toast",
            Nutrition = new NutritionPer100g { EnergyKcal = 200m },
            RecommendedServingGrams = 88m,
            CountPerServing = 2m,
            CountUnit = "slice",
            Version = 3
        };
        var servingRequest = new DiaryEntryWriteRequest(
            DiaryEntryKind.Ingredient,
            ingredient.Id,
            null,
            "Toast",
            "{\"basis\":\"servings\",\"servings\":\"1.5\"}");
        var gramRequest = new DiaryEntryWriteRequest(
            DiaryEntryKind.Ingredient,
            ingredient.Id,
            null,
            "Toast",
            "{\"basis\":\"grams\",\"grams\":132}");

        var servingErrors = DiaryEntryCalculator.ValidateAndCalculate(
            servingRequest, ingredient, null, null, null);
        var gramErrors = DiaryEntryCalculator.ValidateAndCalculate(
            gramRequest, ingredient, null, null, null);

        servingErrors.Should().BeEmpty();
        gramErrors.Should().BeEmpty();
        ParseEnergy(servingRequest.EnergySnapshotJson).Kcal.Should().Be(264m);
        ParseEnergy(servingRequest.EnergySnapshotJson).Kj.Should().Be(1104.576m);
        gramRequest.EnergySnapshotJson.Should().Be(servingRequest.EnergySnapshotJson);
    }

    [Fact]
    public void Free_text_kilojoules_are_authoritative_and_derive_kilocalories()
    {
        var request = new DiaryEntryWriteRequest(
            DiaryEntryKind.FreeText,
            null,
            null,
            "Snack",
            "{\"manualKj\":418.4}");

        var errors = DiaryEntryCalculator.ValidateAndCalculate(
            request, null, null, null, null);

        errors.Should().BeEmpty();
        var energy = ParseEnergy(request.EnergySnapshotJson);
        energy.Kcal.Should().Be(100m);
        energy.Kj.Should().Be(418.4m);
        request.Completeness.Should().Be("Complete");
        request.RequestedAmountJson.Should().Contain("manualKj");
    }

    [Fact]
    public void Missing_serving_weight_is_unresolved_but_grams_can_be_calculated()
    {
        var ingredient = new Ingredient
        {
            Id = Guid.CreateVersion7(),
            OwnerUserId = Guid.CreateVersion7(),
            Name = "Custard",
            NormalizedName = "custard",
            Nutrition = new NutritionPer100g { EnergyKcal = 120m }
        };
        var servingRequest = new DiaryEntryWriteRequest(
            DiaryEntryKind.Ingredient,
            ingredient.Id,
            null,
            "Custard",
            "{\"basis\":\"servings\",\"servings\":\"1\"}");

        var errors = DiaryEntryCalculator.ValidateAndCalculate(
            servingRequest, ingredient, null, null, null);

        errors.Should().BeEmpty();
        servingRequest.Completeness.Should().Be("Unknown");
        servingRequest.EnergySnapshotJson.Should().BeNull();
    }

    private static (decimal Kcal, decimal Kj) ParseEnergy(string? json)
    {
        using var document = System.Text.Json.JsonDocument.Parse(json!);
        return (
            document.RootElement.GetProperty("kcal").GetDecimal(),
            document.RootElement.GetProperty("kj").GetDecimal());
    }

    [Theory]
    [InlineData("0.5")]
    [InlineData("1/2")]
    public void Units_are_counts_not_serving_multipliers(string quantity)
    {
        var ingredient = CountedIngredient();
        var units = IngredientRequest(ingredient, "units", quantity);
        var servings = IngredientRequest(ingredient, "servings", "0.5");

        DiaryEntryCalculator.ValidateAndCalculate(units, ingredient, null, null, null).Should().BeEmpty();
        DiaryEntryCalculator.ValidateAndCalculate(servings, ingredient, null, null, null).Should().BeEmpty();

        ParseEnergy(units.EnergySnapshotJson).Kcal.Should().Be(44m);
        ParseEnergy(servings.EnergySnapshotJson).Kcal.Should().Be(88m);
        units.Completeness.Should().Be("Complete");
        units.RequestedAmountJson.Should().Contain("\"basis\":\"units\"");
    }

    [Theory]
    [InlineData(1, 150)]
    [InlineData(0.5, 75)]
    [InlineData(0.25, 37.5)]
    public void Half_an_average_item_is_independent_of_the_serving_size(decimal count, decimal grams)
    {
        var ingredient = CountedIngredient();
        ingredient.Name = "Synthetic avocado";
        ingredient.CountUnit = "avocado";
        ingredient.CountPerServing = count;
        ingredient.RecommendedServingGrams = grams;
        ingredient.IsAveragePortion = true;
        ingredient.Nutrition!.EnergyKcal = 160m;
        var request = IngredientRequest(ingredient, "units", "0.5");

        var errors = DiaryEntryCalculator.ValidateAndCalculate(request, ingredient, null, null, null);

        errors.Should().BeEmpty();
        ParseEnergy(request.EnergySnapshotJson).Kcal.Should().Be(120m);
        ParseEnergy(request.EnergySnapshotJson).Kj.Should().Be(502.08m);
        using var snapshot = System.Text.Json.JsonDocument.Parse(request.CalculationSnapshotJson);
        snapshot.RootElement.GetProperty("grams").GetDecimal().Should().Be(75m);
        snapshot.RootElement.GetProperty("source").GetProperty("serving")
            .GetProperty("IsAveragePortion").GetBoolean().Should().BeTrue();
    }

    [Theory]
    [InlineData("weight")]
    [InlineData("count")]
    [InlineData("unit")]
    [InlineData("nutrition")]
    public void Missing_unit_conversion_or_nutrition_stays_unknown(string missing)
    {
        var ingredient = CountedIngredient();
        if (missing == "weight") ingredient.RecommendedServingGrams = null;
        if (missing == "count") ingredient.CountPerServing = null;
        if (missing == "unit") ingredient.CountUnit = null;
        if (missing == "nutrition") ingredient.Nutrition = null;
        var request = IngredientRequest(ingredient, "units", "0.5");

        var errors = DiaryEntryCalculator.ValidateAndCalculate(request, ingredient, null, null, null);

        errors.Should().BeEmpty();
        request.Completeness.Should().Be("Unknown");
        request.EnergySnapshotJson.Should().BeNull();
        request.CalculationSnapshotJson.Should().Contain(missing == "nutrition"
            ? "Ingredient nutrition is unknown." : "A matching count-to-serving conversion is missing.");
    }

    [Theory]
    [InlineData("0")]
    [InlineData("-1")]
    [InlineData("0.1234")]
    [InlineData("100001")]
    [InlineData("1/3")]
    public void Invalid_unit_quantities_are_rejected(string quantity)
    {
        var ingredient = CountedIngredient();
        var request = IngredientRequest(ingredient, "units", quantity);

        var errors = DiaryEntryCalculator.ValidateAndCalculate(request, ingredient, null, null, null);

        errors.Should().ContainKey("requestedAmountJson");
    }

    private static Ingredient CountedIngredient() => new()
    {
        Id = Guid.CreateVersion7(), OwnerUserId = Guid.CreateVersion7(),
        Name = "Toast", NormalizedName = "toast",
        Nutrition = new NutritionPer100g { EnergyKcal = 200m },
        RecommendedServingGrams = 88m, CountPerServing = 2m, CountUnit = "slice"
    };

    private static DiaryEntryWriteRequest IngredientRequest(Ingredient ingredient, string basis, string quantity) =>
        new(DiaryEntryKind.Ingredient, ingredient.Id, null, ingredient.Name,
            System.Text.Json.JsonSerializer.Serialize(new Dictionary<string, string>
            {
                ["basis"] = basis, [basis] = quantity
            }));
}
