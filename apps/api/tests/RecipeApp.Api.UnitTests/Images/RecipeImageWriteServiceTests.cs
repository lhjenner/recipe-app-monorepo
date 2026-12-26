using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using NSubstitute;
using RecipeApp.Api.Images;
using RecipeApp.Api.Infrastructure.Persistence;
using SkiaSharp;

namespace RecipeApp.Api.UnitTests.Images;

public sealed class RecipeImageWriteServiceTests
{
    [Theory]
    [InlineData(15 * 1024 * 1024, true)]
    [InlineData(15 * 1024 * 1024 + 1, false)]
    public async Task Upload_EnforcesFileSizeBoundary(int length, bool accepted)
    {
        using var bitmap = new SKBitmap(1, 1);
        bitmap.Erase(SKColors.CornflowerBlue);
        using var encoded = bitmap.Encode(SKEncodedImageFormat.Png, 100);
        var bytes = new byte[length];
        encoded.ToArray().CopyTo(bytes, 0);
        var database = Substitute.For<IDbContextFactory<AppDbContext>>();
        database.CreateDbContextAsync(Arg.Any<CancellationToken>())
            .Returns<Task<AppDbContext>>(_ => throw new InvalidOperationException("Database reached"));
        var service = new RecipeImageWriteService(
            database, Substitute.For<ICurrentUser>(),
            Substitute.For<IPrivateObjectMigrationStorage>(), TimeProvider.System);
        var file = new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", "photo.png");

        if (accepted)
        {
            var action = () => service.UploadAsync(Guid.NewGuid(), 1, file, CancellationToken.None);
            await action.Should().ThrowAsync<InvalidOperationException>().WithMessage("Database reached");
        }
        else
        {
            var result = await service.UploadAsync(Guid.NewGuid(), 1, file, CancellationToken.None);
            result.StatusCode.Should().Be(StatusCodes.Status400BadRequest);
            await database.DidNotReceive().CreateDbContextAsync(Arg.Any<CancellationToken>());
        }
    }

    [Theory]
    [InlineData(SKEncodedImageFormat.Jpeg)]
    [InlineData(SKEncodedImageFormat.Png)]
    [InlineData(SKEncodedImageFormat.Webp)]
    public async Task Upload_AcceptsDecodableSupportedFormats(SKEncodedImageFormat format)
    {
        using var bitmap = new SKBitmap(32, 32);
        bitmap.Erase(SKColors.CornflowerBlue);
        using var encoded = bitmap.Encode(format, 90);
        var bytes = encoded.ToArray();
        var database = Substitute.For<IDbContextFactory<AppDbContext>>();
        database.CreateDbContextAsync(Arg.Any<CancellationToken>())
            .Returns<Task<AppDbContext>>(_ => throw new InvalidOperationException("Database reached"));
        var service = new RecipeImageWriteService(
            database, Substitute.For<ICurrentUser>(),
            Substitute.For<IPrivateObjectMigrationStorage>(), TimeProvider.System);
        var file = new FormFile(new MemoryStream(bytes), 0, bytes.Length, "file", "photo");

        var action = () => service.UploadAsync(Guid.NewGuid(), 1, file, CancellationToken.None);

        await action.Should().ThrowAsync<InvalidOperationException>()
            .WithMessage("Database reached");
    }

    [Fact]
    public async Task Upload_RejectsTruncatedImageBeforeAccessingDatabaseOrStorage()
    {
        using var bitmap = new SKBitmap(128, 128);
        for (var y = 0; y < bitmap.Height; y++)
        {
            for (var x = 0; x < bitmap.Width; x++)
            {
                bitmap.SetPixel(x, y, new SKColor((byte)(x * 2), (byte)(y * 2), (byte)(x ^ y)));
            }
        }
        using var encoded = bitmap.Encode(SKEncodedImageFormat.Jpeg, 90);
        var complete = encoded.ToArray();
        var truncated = complete[..(complete.Length * 3 / 4)];
        using var codec = SKCodec.Create(new MemoryStream(truncated));
        codec.Should().NotBeNull("the header is readable even though pixel data is truncated");

        var database = Substitute.For<IDbContextFactory<AppDbContext>>();
        var storage = Substitute.For<IPrivateObjectMigrationStorage>();
        var service = new RecipeImageWriteService(
            database, Substitute.For<ICurrentUser>(), storage, TimeProvider.System);
        var file = new FormFile(new MemoryStream(truncated), 0, truncated.Length, "file", "photo.jpg");

        var result = await service.UploadAsync(Guid.NewGuid(), 1, file, CancellationToken.None);

        result.StatusCode.Should().Be(StatusCodes.Status400BadRequest);
        await database.DidNotReceive().CreateDbContextAsync(Arg.Any<CancellationToken>());
        await storage.DidNotReceiveWithAnyArgs().CreateOnlyAsync(default!, default!, default!, default);
    }
}
