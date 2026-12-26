using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Infrastructure.Persistence;
using RecipeApp.Api.Images;

namespace RecipeApp.Api.ComponentTests.Images;

[Binding]
public sealed class RecipeImageCleanupSteps(ApiAuthContext context)
{
    private string _objectKey = string.Empty;

    [Given("an orphan photo cleanup has failed once")]
    public async Task SeedFailedCleanupAsync()
    {
        var now = context.Time.GetUtcNow().UtcDateTime;
        _objectKey = $"orphan/{Guid.CreateVersion7():D}";
        context.Storage.FailDelete = true;
        context.Storage.Objects[_objectKey] = SyntheticObjectStorage.ImageBytes;

        await using var scope = context.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.RecipeImageCleanupRecords.Add(new RecipeImageCleanupRecord
        {
            Id = Guid.CreateVersion7(),
            RecipeId = Guid.CreateVersion7(),
            OwnerUserId = Guid.CreateVersion7(),
            ObjectKey = _objectKey,
            StorageScope = context.Storage.Scope,
            CreatedAtUtc = now.AddMinutes(-10),
            LastAttemptAtUtc = now.AddMinutes(-1),
            Attempts = 1
        });
        await database.SaveChangesAsync();
    }

    [When("the cleanup retry delay expires")]
    public void ExpireRetryDelay() => context.Time.Advance(TimeSpan.FromMinutes(1) + TimeSpan.FromSeconds(1));

    [When("the cleanup batch is processed")]
    public async Task ProcessBatchAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var processor = scope.ServiceProvider.GetRequiredService<IRecipeImageCleanupProcessor>();
        await processor.ProcessBatchAsync(CancellationToken.None);
    }

    [Then("the photo cleanup attempt count is {int}")]
    public async Task AssertAttemptCountAsync(int expectedAttempts)
    {
        await using var scope = context.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var attempts = await database.RecipeImageCleanupRecords
            .Where(record => record.ObjectKey == _objectKey)
            .Select(record => record.Attempts)
            .SingleAsync();
        attempts.Should().Be(expectedAttempts);
    }
}
