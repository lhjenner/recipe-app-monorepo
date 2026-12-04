using FluentAssertions;
using RecipeApp.Api.Infrastructure.Persistence;
using RecipeApp.Api.Recipes;

namespace RecipeApp.Api.UnitTests.Recipes;

public sealed class RecipeNutritionCalculatorTests
{
    [Fact]
    public void Calculates_fractional_servings_from_confirmed_recipe_yield()
    {
        var recipe = CreateRecipe();
        AddIngredientLine(recipe, 100, 600);
        AddIngredientLine(recipe, 100, 600);

        var result = RecipeNutritionCalculator.Calculate(
            recipe,
            new Dictionary<Guid, RecipeNutritionResolution>(),
            4,
            1.5m);

        result.Completeness.Should().Be(RecipeNutritionCompleteness.Complete);
        result.KnownSubtotalKcal.Should().Be(1_200m);
        result.EnergyPerServingKcal.Should().Be(300m);
        result.ConsumedEnergyKcal.Should().Be(450m);
        result.ConsumedEnergyKj.Should().Be(1_882.8m);
    }

    [Fact]
    public void Counts_repeated_ingredients_and_ignores_structural_items_and_grocery_exclusion()
    {
        var recipe = CreateRecipe();
        AddIngredientLine(recipe, 100, 120, excludeFromGroceryList: true);
        AddIngredientLine(recipe, 50, 240);
        AddStructuralLine(recipe, RecipeStepItemKind.Heading);
        AddStructuralLine(recipe, RecipeStepItemKind.Note);

        var result = RecipeNutritionCalculator.Calculate(
            recipe,
            new Dictionary<Guid, RecipeNutritionResolution>(),
            1,
            null);

        result.KnownSubtotalKcal.Should().Be(240m);
        result.Lines.Should().HaveCount(2);
        result.Completeness.Should().Be(RecipeNutritionCompleteness.Complete);
    }

    [Fact]
    public void Missing_yield_keeps_requested_servings_but_does_not_assert_energy()
    {
        var recipe = CreateRecipe();
        AddIngredientLine(recipe, 100, 120);

        var result = RecipeNutritionCalculator.Calculate(
            recipe,
            new Dictionary<Guid, RecipeNutritionResolution>(),
            null,
            1.5m);

        result.RequestedServings.Should().Be(1.5m);
        result.KnownSubtotalKcal.Should().Be(120m);
        result.ConsumedEnergyKcal.Should().BeNull();
        result.Completeness.Should().Be(RecipeNutritionCompleteness.Unknown);
    }

    [Fact]
    public void Known_yield_with_a_line_missing_density_returns_a_partial_subtotal()
    {
        var recipe = CreateRecipe();
        AddIngredientLine(recipe, 100, 120);
        AddIngredientLine(recipe, 1, 200, unit: "tbsp", gramsPerMl: null);

        var result = RecipeNutritionCalculator.Calculate(
            recipe,
            new Dictionary<Guid, RecipeNutritionResolution>(),
            2,
            1);

        result.KnownSubtotalKcal.Should().Be(120m);
        result.ConsumedEnergyKcal.Should().Be(60m);
        result.Completeness.Should().Be(RecipeNutritionCompleteness.Partial);
        result.Lines.Should().ContainSingle(line => line.UnresolvedReason != null);
    }

    [Fact]
    public void Optional_source_line_requires_an_explicit_exclusion_reason()
    {
        var recipe = CreateRecipe();
        var line = AddIngredientLine(recipe, 1, 100, text: "optional basil");

        var unresolved = RecipeNutritionCalculator.Calculate(
            recipe,
            new Dictionary<Guid, RecipeNutritionResolution>(),
            1,
            null);
        var resolution = new RecipeNutritionResolution
        {
            RecipeId = recipe.Id,
            RecipeStepItemId = line.Id,
            OwnerUserId = recipe.OwnerUserId,
            IsIncluded = false,
            Reason = "Not included in this preparation.",
            SourceFingerprint = RecipeNutritionSourceFingerprint.ForLine(line)
        };
        var resolved = RecipeNutritionCalculator.Calculate(
            recipe,
            new Dictionary<Guid, RecipeNutritionResolution> { [line.Id] = resolution },
            1,
            null);

        unresolved.Completeness.Should().Be(RecipeNutritionCompleteness.Partial);
        resolved.Completeness.Should().Be(RecipeNutritionCompleteness.Complete);
        resolved.KnownSubtotalKcal.Should().Be(0m);
    }

    [Fact]
    public void Ignores_a_resolution_when_its_source_fingerprint_is_stale()
    {
        var recipe = CreateRecipe();
        var line = AddIngredientLine(recipe, 100, 120);
        var resolution = new RecipeNutritionResolution
        {
            RecipeId = recipe.Id,
            RecipeStepItemId = line.Id,
            OwnerUserId = recipe.OwnerUserId,
            Grams = 25,
            IsIncluded = true,
            Reason = "Confirmed amount.",
            SourceFingerprint = "stale"
        };

        var result = RecipeNutritionCalculator.Calculate(
            recipe,
            new Dictionary<Guid, RecipeNutritionResolution> { [line.Id] = resolution },
            1,
            null);

        result.KnownSubtotalKcal.Should().Be(120m);
        result.Lines.Single().HasStaleResolution.Should().BeTrue();
    }

    [Fact]
    public void Normalizes_energy_after_summing_unrounded_line_values()
    {
        var recipe = CreateRecipe();
        for (var index = 0; index < 6; index++)
        {
            AddIngredientLine(recipe, 0.01m, 0.001m);
        }

        var result = RecipeNutritionCalculator.Calculate(
            recipe,
            new Dictionary<Guid, RecipeNutritionResolution>(),
            1,
            null);

        result.KnownSubtotalKcal.Should().Be(0.000001m);
    }

    private static Recipe CreateRecipe() => new()
    {
        OwnerUserId = Guid.CreateVersion7(),
        Name = "Synthetic recipe",
        NormalizedName = "synthetic recipe",
        IsArchived = false,
        CreatedAtUtc = DateTime.UtcNow,
        UpdatedAtUtc = DateTime.UtcNow
    };

    private static RecipeStepItem AddIngredientLine(
        Recipe recipe,
        string quantity,
        string? unit,
        decimal grams,
        decimal energyKcalPer100g,
        string? text = null,
        decimal? gramsPerMl = null,
        bool excludeFromGroceryList = false)
    {
        var ingredient = new Ingredient
        {
            Id = Guid.CreateVersion7(),
            OwnerUserId = recipe.OwnerUserId,
            Name = "Synthetic ingredient",
            NormalizedName = "synthetic ingredient",
            ExcludeFromGroceryList = excludeFromGroceryList,
            Nutrition = new NutritionPer100g { EnergyKcal = energyKcalPer100g },
            RecommendedServingGrams = 20,
            GramsPerMl = gramsPerMl,
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        var step = EnsureStep(recipe);
        var line = new RecipeStepItem
        {
            RecipeStepId = step.Id,
            OwnerUserId = recipe.OwnerUserId,
            Position = step.Items.Count,
            Kind = RecipeStepItemKind.Ingredient,
            IngredientId = ingredient.Id,
            Ingredient = ingredient,
            Text = text ?? ingredient.Name,
            QuantityText = quantity,
            UnitText = unit
        };
        step.Items.Add(line);
        return line;
    }

    private static RecipeStepItem AddIngredientLine(
        Recipe recipe,
        decimal grams,
        decimal energyKcalPer100g,
        string? unit = "g",
        decimal? gramsPerMl = null,
        string? text = null,
        bool excludeFromGroceryList = false) =>
        AddIngredientLine(
            recipe,
            grams.ToString(System.Globalization.CultureInfo.InvariantCulture),
            unit,
            grams,
            energyKcalPer100g,
            text,
            gramsPerMl,
            excludeFromGroceryList);

    private static void AddStructuralLine(Recipe recipe, RecipeStepItemKind kind)
    {
        var step = EnsureStep(recipe);
        step.Items.Add(new RecipeStepItem
        {
            RecipeStepId = step.Id,
            OwnerUserId = recipe.OwnerUserId,
            Position = step.Items.Count,
            Kind = kind,
            Text = kind.ToString()
        });
    }

    private static RecipeStep EnsureStep(Recipe recipe)
    {
        if (recipe.Steps.Count > 0)
        {
            return recipe.Steps.Single();
        }

        var step = new RecipeStep
        {
            RecipeId = recipe.Id,
            OwnerUserId = recipe.OwnerUserId,
            Position = 0,
            Instructions = "Prepare."
        };
        recipe.Steps.Add(step);
        return step;
    }
}
