using FluentAssertions;
using System.Reflection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using NSubstitute;
using RecipeApp.Api.Controllers;
using RecipeApp.Api.Images;

namespace RecipeApp.Api.UnitTests.Images;

public sealed class RecipeImagesControllerTests
{
    [Fact]
    public void Upload_RequestLimitAllowsMultipartOverheadForMaximumSizeImage()
    {
        var limit = typeof(RecipeImagesController)
            .GetMethod(nameof(RecipeImagesController.Upload))!
            .GetCustomAttribute<RequestSizeLimitAttribute>();

        limit.Should().NotBeNull();
        ((IRequestSizeLimitMetadata)limit!).MaxRequestBodySize.Should()
            .BeGreaterThan(15 * 1024 * 1024);
    }

    [Fact]
    public async Task Get_DoesNotRequireTheImageWriteService()
    {
        var id = Guid.NewGuid();
        var reader = Substitute.For<IRecipeImageReadService>();
        reader.GetAsync(id, Arg.Any<CancellationToken>())
            .Returns(new RecipeImageContent([1, 2, 3], "image/png", "abc"));
        using var services = new ServiceCollection()
            .AddSingleton(reader)
            .BuildServiceProvider();
        var controller = ActivatorUtilities.CreateInstance<RecipeImagesController>(services);
        controller.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext() };

        var result = await controller.Get(id, CancellationToken.None);

        result.Should().BeOfType<FileContentResult>()
            .Which.FileContents.Should().Equal(1, 2, 3);
    }
}
