using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;
using SkiaSharp;

namespace RecipeApp.Api.Images;

public sealed class RecipeImageWriteService(
    IDbContextFactory<AppDbContext> databaseFactory,
    ICurrentUser currentUser,
    IPrivateObjectMigrationStorage storage,
    TimeProvider timeProvider) : IRecipeImageWriteService
{
    private const long MaxBytes = 15 * 1024 * 1024;
    private const int MaxDimension = 10_000;
    private const long MaxPixels = 40_000_000;

    public async Task<RecipeImageWriteOutcome> UploadAsync(
        Guid recipeId,
        uint version,
        IFormFile file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length <= 0)
        {
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status400BadRequest,
                "Invalid recipe photo",
                "Choose a JPEG, PNG or WebP image.");
        }
        if (file.Length > MaxBytes)
        {
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status400BadRequest,
                "Recipe photo too large",
                "The image must be 15 MB or less.");
        }

        await using var input = file.OpenReadStream();
        using var buffer = new MemoryStream();
        await input.CopyToAsync(buffer, cancellationToken);
        var bytes = buffer.ToArray();

        string contentType;
        int width;
        int height;
        try
        {
            using var codec = SKCodec.Create(new MemoryStream(bytes, writable: false));
            if (codec is null)
            {
                throw new InvalidDataException("The image content could not be decoded.");
            }
            contentType = codec.EncodedFormat switch
            {
                SKEncodedImageFormat.Jpeg => "image/jpeg",
                SKEncodedImageFormat.Png => "image/png",
                SKEncodedImageFormat.Webp => "image/webp",
                _ => throw new InvalidDataException(
                    "Unsupported image format. Choose JPEG, PNG or WebP.")
            };
            width = codec.Info.Width;
            height = codec.Info.Height;
            if (width <= 0 || height <= 0 || width > MaxDimension || height > MaxDimension
                || (long)width * height > MaxPixels)
            {
                throw new InvalidDataException(
                    "The image dimensions are too large. Use an image with fewer than 40 megapixels.");
            }
            using var bitmap = new SKBitmap(codec.Info);
            if (codec.GetPixels(bitmap.Info, bitmap.GetPixels()) != SKCodecResult.Success)
            {
                throw new InvalidDataException("The image content could not be decoded.");
            }
        }
        catch (InvalidDataException exception)
        {
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status400BadRequest,
                "Invalid recipe photo",
                exception.Message);
        }

        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await database.Recipes
            .Include(row => row.Image)
            .SingleOrDefaultAsync(
                row => row.Id == recipeId && row.OwnerUserId == currentUser.UserId,
                cancellationToken);
        if (recipe is null)
        {
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status404NotFound,
                "Recipe not found",
                "The recipe does not exist or is not accessible.");
        }
        if (recipe.Version != version)
        {
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status409Conflict,
                "Recipe photo conflict",
                "This recipe changed elsewhere. Reload it before changing the photo.");
        }

        var objectKey = $"recipes/{currentUser.UserId:D}/{recipeId:D}/{Guid.CreateVersion7():D}";
        try
        {
            await using var staged = new MemoryStream(bytes, writable: false);
            await storage.CreateOnlyAsync(objectKey, staged, contentType, cancellationToken);
        }
        catch (Exception exception) when (exception is Amazon.Runtime.AmazonServiceException
            or IOException or HttpRequestException)
        {
            throw new ImageStorageUnavailableException(exception);
        }

        var oldKey = recipe.Image?.ObjectKey;
        var sha256 = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
        var image = new RecipeImage
        {
            RecipeId = recipeId,
            ObjectKey = objectKey,
            ContentType = contentType,
            ByteSize = bytes.Length,
            Sha256 = sha256,
            Width = width,
            Height = height
        };

        try
        {
            await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
            database.Entry(recipe).Property(row => row.Version).OriginalValue = version;
            if (recipe.Image is not null)
            {
                database.RecipeImages.Remove(recipe.Image);
            }
            database.RecipeImages.Add(image);
            recipe.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            await TryRecordCleanupAsync(database, recipeId, objectKey, cancellationToken);
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status409Conflict,
                "Recipe photo conflict",
                "This recipe changed elsewhere. Reload it before changing the photo.");
        }

        await database.Entry(recipe).ReloadAsync(cancellationToken);
        if (!string.IsNullOrWhiteSpace(oldKey) && oldKey != objectKey)
        {
            await TryDeleteSupersededAsync(database, recipeId, oldKey, cancellationToken);
        }

        return RecipeImageWriteOutcome.Success(
            new RecipeImageWriteResponse(
                recipeId,
                $"/api/recipes/{recipeId:D}/image",
                width,
                height,
                sha256,
                recipe.Version),
            StatusCodes.Status200OK);
    }

    public async Task<RecipeImageWriteOutcome> DeleteAsync(
        Guid recipeId,
        uint version,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await database.Recipes
            .Include(row => row.Image)
            .SingleOrDefaultAsync(
                row => row.Id == recipeId && row.OwnerUserId == currentUser.UserId,
                cancellationToken);
        if (recipe is null)
        {
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status404NotFound,
                "Recipe not found",
                "The recipe does not exist or is not accessible.");
        }
        if (recipe.Version != version)
        {
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status409Conflict,
                "Recipe photo conflict",
                "This recipe changed elsewhere. Reload it before changing the photo.");
        }

        var oldKey = recipe.Image?.ObjectKey;
        if (oldKey is null)
        {
            return RecipeImageWriteOutcome.Success(
                new RecipeImageWriteResponse(
                    recipeId,
                    $"/api/recipes/{recipeId:D}/image",
                    0,
                    0,
                    string.Empty,
                    recipe.Version));
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            database.Entry(recipe).Property(row => row.Version).OriginalValue = version;
            database.RecipeImages.Remove(recipe.Image!);
            recipe.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return RecipeImageWriteOutcome.Failure(
                StatusCodes.Status409Conflict,
                "Recipe photo conflict",
                "This recipe changed elsewhere. Reload it before changing the photo.");
        }

        await database.Entry(recipe).ReloadAsync(cancellationToken);
        await TryDeleteSupersededAsync(database, recipeId, oldKey, cancellationToken);
        return RecipeImageWriteOutcome.Success(
            new RecipeImageWriteResponse(
                recipeId,
                $"/api/recipes/{recipeId:D}/image",
                0,
                0,
                string.Empty,
                recipe.Version));
    }

    private async Task TryDeleteSupersededAsync(
        AppDbContext database,
        Guid recipeId,
        string objectKey,
        CancellationToken cancellationToken)
    {
        var referenced = await database.RecipeImages
            .AnyAsync(row => row.ObjectKey == objectKey, cancellationToken);
        if (referenced)
        {
            return;
        }

        try
        {
            await storage.DeleteAsync(objectKey, cancellationToken);
        }
        catch (Exception exception) when (exception is Amazon.Runtime.AmazonServiceException
            or IOException or HttpRequestException)
        {
            await TryRecordCleanupAsync(database, recipeId, objectKey, cancellationToken);
        }
    }

    private async Task TryRecordCleanupAsync(
        AppDbContext database,
        Guid recipeId,
        string objectKey,
        CancellationToken cancellationToken)
    {
        try
        {
            database.RecipeImageCleanupRecords.Add(new RecipeImageCleanupRecord
            {
                Id = Guid.CreateVersion7(),
                RecipeId = recipeId,
                OwnerUserId = currentUser.UserId,
                ObjectKey = objectKey,
                CreatedAtUtc = timeProvider.GetUtcNow().UtcDateTime,
                Attempts = 0
            });
            await database.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            // Cleanup remains recoverable by subsequent reconciliation runs.
        }
    }
}
