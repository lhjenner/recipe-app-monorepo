using FluentAssertions;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.UnitTests.Recipes;

public sealed class RecipeArchiveStateTests
{
    [Fact]
    public void ArchivingClearsFavouriteAndRestoringDoesNotRestoreIt()
    {
        var recipe = new Recipe { Name = "Soup", NormalizedName = "soup", IsFavourite = true };

        recipe.SetArchived(true);

        recipe.IsArchived.Should().BeTrue();
        recipe.IsFavourite.Should().BeFalse();

        recipe.SetArchived(false);

        recipe.IsArchived.Should().BeFalse();
        recipe.IsFavourite.Should().BeFalse();
    }
}
