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
}
