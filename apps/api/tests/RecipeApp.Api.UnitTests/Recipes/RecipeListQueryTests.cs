using System.ComponentModel.DataAnnotations;
using FluentAssertions;
using RecipeApp.Api.Recipes;

namespace RecipeApp.Api.UnitTests.Recipes;

public sealed class RecipeListQueryTests
{
    [Fact]
    public void Defaults_match_the_recipe_list_contract()
    {
        var query = new RecipeListQuery();

        query.Page.Should().Be(1);
        query.PageSize.Should().Be(25);
        query.Search.Should().BeNull();
        query.Tag.Should().BeNull();
        query.Source.Should().BeNull();
        query.Tags.Should().BeEmpty();
        query.FavouritesOnly.Should().BeFalse();
        query.Sort.Should().Be("name-asc");
        Validate(query).Should().BeEmpty();
    }

    [Theory]
    [InlineData(1, 1, null, null)]
    [InlineData(3, 100, null, "quick")]
    [InlineData(1, 25, "", "")]
    public void Query_validation_accepts_values_within_contract_bounds(
        int page,
        int pageSize,
        string? search,
        string? tag)
    {
        var query = new RecipeListQuery
        {
            Page = page == 0 ? 1 : page,
            PageSize = pageSize == 0 ? 25 : pageSize,
            Search = search,
            Tag = tag
        };

        Validate(query).Should().BeEmpty();
    }

    [Theory]
    [InlineData(0, 25)]
    [InlineData(1, 0)]
    [InlineData(1, 101)]
    public void Query_validation_rejects_values_outside_paging_bounds(int page, int pageSize)
    {
        var query = new RecipeListQuery { Page = page, PageSize = pageSize };

        Validate(query).Should().NotBeEmpty();
    }

    [Fact]
    public void Search_is_limited_to_200_characters()
    {
        var query = new RecipeListQuery { Search = new string('x', 201) };

        Validate(query).Should().ContainSingle();
    }

    [Theory]
    [InlineData("name-asc")]
    [InlineData("name-desc")]
    [InlineData("date-added-asc")]
    [InlineData("date-added-desc")]
    [InlineData("date-added-oldest")]
    [InlineData("date-added-newest")]
    public void Supported_sort_values_are_valid(string sort)
    {
        var query = new RecipeListQuery { Sort = sort };

        Validate(query).Should().BeEmpty();
    }

    [Fact]
    public void Unsupported_sort_value_is_rejected()
    {
        var query = new RecipeListQuery { Sort = "random" };

        Validate(query).Should().ContainSingle();
    }

    private static IReadOnlyList<ValidationResult> Validate(RecipeListQuery query)
    {
        var results = new List<ValidationResult>();
        Validator.TryValidateObject(query, new ValidationContext(query), results, validateAllProperties: true);
        return results;
    }
}
