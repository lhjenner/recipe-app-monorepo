using FluentAssertions;
using RecipeApp.Api.Infrastructure.Persistence;
using RecipeApp.Api.Recipes;

namespace RecipeApp.Api.UnitTests.Recipes;

public sealed class RecipeNutritionYieldTests
{
    [Theory]
    [InlineData("6", 6)]
    [InlineData(" 2.5 ", 2.5)]
    [InlineData("1 1/2", 1.5)]
    public void Uses_a_complete_source_serving_count_without_manual_confirmation(
        string servingsText, double expectedYield)
    {
        var result = Calculate(servingsText);

        result.YieldServings.Should().Be((decimal)expectedYield);
        result.EnergyPerServingKcal.Should().Be(
            RecipeNutritionCalculator.NormalizeEnergy(120m / (decimal)expectedYield));
        result.Completeness.Should().Be(RecipeNutritionCompleteness.Complete);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("4-6")]
    [InlineData("serves 6")]
    [InlineData("6 people or 4 hungry people")]
    [InlineData("0")]
    [InlineData("-2")]
    [InlineData("100001")]
    [InlineData("0.0001")]
    [InlineData("1/3")]
    [InlineData("999999999999999999999999999999999")]
    public void Does_not_guess_an_invalid_or_ambiguous_source_yield(string? servingsText)
    {
        var result = Calculate(servingsText);

        result.YieldServings.Should().BeNull();
        result.EnergyPerServingKcal.Should().BeNull();
        result.Completeness.Should().Be(RecipeNutritionCompleteness.Unknown);
    }

    [Fact]
    public void Uses_current_numeric_source_instead_of_a_separate_manual_yield()
    {
        var result = Calculate("6", 4);

        result.YieldServings.Should().Be(6);
        result.EnergyPerServingKcal.Should().Be(20);
    }

    [Fact]
    public void Retains_explicit_resolution_for_an_ambiguous_source()
    {
        var result = Calculate("4-6", 4);

        result.YieldServings.Should().Be(4);
        result.EnergyPerServingKcal.Should().Be(30);
    }

    private static RecipeNutritionCalculation Calculate(string? servingsText, decimal? confirmedYield = null)
    {
        var ingredient = new Ingredient
        {
            Id = Guid.CreateVersion7(),
            Name = "Tofu",
            NormalizedName = "tofu",
            Nutrition = new NutritionPer100g { EnergyKcal = 120 }
        };
        var recipe = new Recipe
        {
            Name = "Synthetic recipe",
            NormalizedName = "synthetic recipe",
            ServingsText = servingsText
        };
        var step = new RecipeStep { RecipeId = recipe.Id, Instructions = "Prepare." };
        step.Items.Add(new RecipeStepItem
        {
            RecipeStepId = step.Id,
            Kind = RecipeStepItemKind.Ingredient,
            Text = ingredient.Name,
            IngredientId = ingredient.Id,
            Ingredient = ingredient,
            QuantityText = "100",
            UnitText = "g"
        });
        recipe.Steps.Add(step);
        return RecipeNutritionCalculator.Calculate(recipe,
            new Dictionary<Guid, RecipeNutritionResolution>(), confirmedYield, null);
    }
}
