using System.Security.Cryptography;
using Microsoft.AspNetCore.Http;
using RecipeApp.Api.Infrastructure.Persistence;
using SkiaSharp;

namespace RecipeApp.Api.Images;

public sealed record RecipeImagePayload(
    byte[] Bytes,
    string ContentType,
    int Width,
    int Height,
    string Sha256)
{
    private const int MaxBytes = 15 * 1024 * 1024;
    private const int MaxDimension = 10_000;
    private const long MaxPixels = 40_000_000;

    public static async Task<RecipeImagePayload> ReadAsync(
        IFormFile? file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length <= 0)
            throw new InvalidDataException("Choose a JPEG, PNG or WebP image.");
        if (file.Length > MaxBytes)
            throw new InvalidDataException("The image must be 15 MB or less.");

        await using var input = file.OpenReadStream();
        using var buffer = new MemoryStream();
        await input.CopyToAsync(buffer, cancellationToken);
        var bytes = buffer.ToArray();
        if (bytes.Length is 0 or > MaxBytes)
            throw new InvalidDataException("The image must be 15 MB or less.");

        using var encoded = new MemoryStream(bytes, writable: false);
        using var codec = SKCodec.Create(encoded)
            ?? throw new InvalidDataException("The image content could not be decoded.");
        var contentType = codec.EncodedFormat switch
        {
            SKEncodedImageFormat.Jpeg => "image/jpeg",
            SKEncodedImageFormat.Png => "image/png",
            SKEncodedImageFormat.Webp => "image/webp",
            _ => throw new InvalidDataException("Unsupported image format. Choose JPEG, PNG or WebP.")
        };
        var width = codec.Info.Width;
        var height = codec.Info.Height;
        if (width <= 0 || height <= 0 || width > MaxDimension || height > MaxDimension
            || (long)width * height > MaxPixels)
            throw new InvalidDataException(
                "The image dimensions are too large. Use an image with fewer than 40 megapixels.");

        using var bitmap = new SKBitmap(codec.Info);
        if (codec.GetPixels(bitmap.Info, bitmap.GetPixels()) != SKCodecResult.Success)
            throw new InvalidDataException("The image content could not be decoded.");
        return new RecipeImagePayload(
            bytes,
            contentType,
            width,
            height,
            Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant());
    }

    public RecipeImage ToEntity(Guid recipeId, string objectKey) => new()
    {
        RecipeId = recipeId,
        ObjectKey = objectKey,
        ContentType = ContentType,
        ByteSize = Bytes.Length,
        Sha256 = Sha256,
        Width = Width,
        Height = Height
    };
}
