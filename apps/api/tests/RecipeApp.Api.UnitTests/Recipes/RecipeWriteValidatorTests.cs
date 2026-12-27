using FluentAssertions;
using RecipeApp.Api.Recipes;

namespace RecipeApp.Api.UnitTests.Recipes;

public sealed class RecipeWriteValidatorTests
{
    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Create_rejects_blank_names(string name)
    {
        var request = new RecipeCreateRequest(
            name, null, null, null, null, null, [], []);

        var errors = RecipeWriteValidator.ValidateCreate(request);

        errors.Should().ContainKey("Name");
    }

    [Fact]
    public void Create_accepts_duplicate_names_and_optional_empty_aggregate()
    {
        var request = new RecipeCreateRequest(
            "  Tomato Soup  ", null, null, null, null, null, [], []);

        var errors = RecipeWriteValidator.ValidateCreate(request);

        errors.Should().BeEmpty();
        RecipeWriteValidator.CleanName(request.Name).Should().Be("Tomato Soup");
        RecipeWriteValidator.NormalizeName(request.Name).Should().Be("tomato soup");
    }

    [Theory]
    [InlineData("ftp://example.com")]
    [InlineData("https://user:password@example.com")]
    [InlineData("/relative")]
    public void Create_rejectsunsafe_source_urls(string url)
    {
        var request = new RecipeCreateRequest(
            "Soup", null, url, null, null, null, [], []);

        var errors = RecipeWriteValidator.ValidateCreate(request);

        errors.Should().ContainKey("SourceUrl");
    }

    [Fact]
    public void Create_rejects_duplicate_positions_and_missing_ingredient_references()
    {
        var request = new RecipeCreateRequest(
            "Soup",
            null,
            null,
            null,
            null,
            null,
            [
                new RecipeWriteTagRequest(0, "Dinner"),
                new RecipeWriteTagRequest(0, "Quick")
            ],
            [
                new RecipeWriteStepRequest(
                    null,
                    0,
                    "Cook",
                    [
                        new RecipeWriteStepItemRequest(
                            null,
                            0,
                            RecipeReadItemKind.Ingredient,
                            null,
                            "Tomato",
                            null,
                            null,
                            null)
                    ])
            ]);

        var errors = RecipeWriteValidator.ValidateCreate(request);

        errors.Should().ContainKey("Tags");
        errors.Should().ContainKey("Steps[0].Items[0].IngredientId");
    }

    [Fact]
    public void Update_requires_a_nonzero_concurrency_version()
    {
        var request = new RecipeUpdateRequest(
            "Soup", null, null, null, null, null, [], [], 0);

        var errors = RecipeWriteValidator.ValidateUpdate(request);

        errors.Should().ContainKey("Version");
    }

    [Fact]
    public void Structural_items_reject_ingredient_references()
    {
        var request = new RecipeCreateRequest(
            "Soup",
            null,
            null,
            null,
            null,
            null,
            [],
            [
                new RecipeWriteStepRequest(
                    null,
                    0,
                    "Cook",
                    [
                        new RecipeWriteStepItemRequest(
                            null,
                            0,
                            RecipeReadItemKind.Heading,
                            Guid.CreateVersion7(),
                            "For the sauce",
                            null,
                            null,
                            null)
                    ])
            ]);

        var errors = RecipeWriteValidator.ValidateCreate(request);

        errors.Should().ContainKey("Steps[0].Items[0].IngredientId");
    }
}
