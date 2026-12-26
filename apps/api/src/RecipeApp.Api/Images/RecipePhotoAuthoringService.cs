using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;
using RecipeApp.Api.Recipes;

namespace RecipeApp.Api.Images;

public sealed class RecipePhotoAuthoringService(
    IDbContextFactory<AppDbContext> databaseFactory,
    IRecipeWriteService recipeWrites,
    ICurrentUser currentUser,
    IPrivateObjectMigrationStorage storage,
    TimeProvider timeProvider) : IRecipePhotoAuthoringService
{
    public async Task<RecipeWriteOutcome> CreateAsync(
        RecipeCreateRequest request,
        IFormFile file,
        CancellationToken cancellationToken)
    {
        var errors = RecipeWriteValidator.ValidateCreate(request);
        if (errors.Count > 0) return new RecipeWriteOutcome(null, 400, Errors: errors);
        var payload = await ReadImageAsync(file, cancellationToken);
        return await SaveAsync(null, request, payload, cancellationToken);
    }

    public async Task<RecipeWriteOutcome> UpdateAsync(
        Guid recipeId,
        RecipeUpdateRequest request,
        IFormFile? file,
        CancellationToken cancellationToken)
    {
        var errors = RecipeWriteValidator.ValidateUpdate(request);
        if (errors.Count > 0) return new RecipeWriteOutcome(null, 400, Errors: errors);
        var payload = file is null ? null : await ReadImageAsync(file, cancellationToken);
        return await SaveAsync(recipeId, request, payload, cancellationToken);
    }

    private async Task<RecipeWriteOutcome> SaveAsync(
        Guid? recipeId,
        object request,
        RecipeImagePayload? payload,
        CancellationToken cancellationToken)
    {
        var id = recipeId ?? Guid.CreateVersion7();
        var stagedKey = payload is null
            ? null
            : $"recipes/{currentUser.UserId:D}/{id:D}/{Guid.CreateVersion7():D}";
        RecipeImageCleanupRecord? reservation = stagedKey is null
            ? null
            : await ReserveCleanupAsync(id, stagedKey, cancellationToken);

        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        if (reservation is not null)
        {
            reservation = await LockReservationAsync(database, reservation.Id, cancellationToken);
            if (reservation is null)
                throw new ImageStorageUnavailableException(
                    new IOException("The staging reservation was reconciled before the write began."),
                    "The photo could not be staged. No recipe changes were saved; retry the operation.");
        }

        var outcome = request is RecipeCreateRequest create
            ? await recipeWrites.CreateInTransactionAsync(database, create, id, cancellationToken)
            : await recipeWrites.UpdateInTransactionAsync(database, id, (RecipeUpdateRequest)request, cancellationToken);
        if (outcome.Recipe is null)
        {
            await transaction.RollbackAsync(cancellationToken);
            return outcome;
        }

        var recipe = await database.Recipes
            .Include(row => row.Image)
            .SingleAsync(row => row.Id == id && row.OwnerUserId == currentUser.UserId, cancellationToken);
        var oldKey = recipe.Image?.ObjectKey;
        if (payload is not null && stagedKey is not null)
        {
            try
            {
                await using var content = new MemoryStream(payload.Bytes, writable: false);
                await storage.CreateOnlyAsync(stagedKey, content, payload.ContentType, cancellationToken);
            }
            catch (Exception exception) when (exception is Amazon.Runtime.AmazonServiceException
                or IOException or HttpRequestException)
            {
                await transaction.RollbackAsync(cancellationToken);
                throw new ImageStorageUnavailableException(
                    exception,
                    "The photo upload failed. Recipe changes and the previous photo were not saved; staged-object cleanup is queued for retry.");
            }
            if (recipe.Image is not null)
                database.RecipeImages.Remove(recipe.Image);
            var image = payload.ToEntity(id, stagedKey);
            database.RecipeImages.Add(image);
            recipe.Image = image;
            database.RecipeImageCleanupRecords.Remove(reservation!);
        }
        else
        {
            if (recipe.Image is not null)
                database.RecipeImages.Remove(recipe.Image);
            recipe.Image = null;
        }

        recipe.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        if (!string.IsNullOrWhiteSpace(oldKey) && oldKey != stagedKey)
            database.RecipeImageCleanupRecords.Add(NewCleanupRecord(id, oldKey));

        try
        {
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            await transaction.RollbackAsync(cancellationToken);
            return new RecipeWriteOutcome(
                null, 409, "Recipe photo conflict",
                "This recipe changed elsewhere. The previous recipe and photo were preserved.");
        }

        try
        {
            await transaction.CommitAsync(cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception exception)
        {
            throw new RecipeSaveOutcomeUncertainException(exception);
        }

        await database.Entry(recipe).ReloadAsync(cancellationToken);
        return outcome with
        {
            Recipe = outcome.Recipe with { HasImage = recipe.Image is not null, Version = recipe.Version,
                ImageCleanupPending = oldKey is not null }
        };
    }

    private static async Task<RecipeImagePayload> ReadImageAsync(
        IFormFile file,
        CancellationToken cancellationToken)
    {
        try
        {
            return await RecipeImagePayload.ReadAsync(file, cancellationToken);
        }
        catch (InvalidDataException exception)
        {
            throw new RecipePhotoValidationException(exception.Message);
        }
    }

    private async Task<RecipeImageCleanupRecord> ReserveCleanupAsync(
        Guid recipeId,
        string objectKey,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var record = NewCleanupRecord(recipeId, objectKey);
        database.RecipeImageCleanupRecords.Add(record);
        await database.SaveChangesAsync(cancellationToken);
        return record;
    }

    private static async Task<RecipeImageCleanupRecord?> LockReservationAsync(
        AppDbContext database,
        Guid id,
        CancellationToken cancellationToken)
    {
        await database.Database.ExecuteSqlInterpolatedAsync($"""
            SELECT "Id" FROM "RecipeImageCleanupRecords" WHERE "Id" = {id} FOR UPDATE
            """, cancellationToken);
        return await database.RecipeImageCleanupRecords
            .SingleOrDefaultAsync(row => row.Id == id, cancellationToken);
    }

    private RecipeImageCleanupRecord NewCleanupRecord(Guid recipeId, string objectKey) => new()
    {
        Id = Guid.CreateVersion7(),
        RecipeId = recipeId,
        OwnerUserId = currentUser.UserId,
        ObjectKey = objectKey,
        StorageScope = storage.Scope,
        CreatedAtUtc = timeProvider.GetUtcNow().UtcDateTime,
        Attempts = 0
    };
}
