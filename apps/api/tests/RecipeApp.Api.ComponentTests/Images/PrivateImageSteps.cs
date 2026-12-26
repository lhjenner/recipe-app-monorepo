using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Reqnroll;
using RecipeApp.Api.ComponentTests.Auth;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.ComponentTests.Images;

[Binding]
public sealed class PrivateImageSteps(ApiAuthContext context)
{
    private Guid _recipeId;
    private string? _etag;
    private int _readsBeforeAnonymousConditional;
    private const string OriginalObjectKey = "synthetic/test.png";
    private Guid _ownerId;

    [Given("a signed-in synthetic image owner with an active recipe image")]
    public async Task SeedAsync()
    {
        var email = $"image-{Guid.NewGuid():N}@example.test";
        var password = $"Synthetic-{Guid.NewGuid():N}!";
        await context.SeedExistingAccountAsync(email, password);
        using var login = await context.Client.PostAsJsonAsync("/api/auth/login", new { email, password });
        login.StatusCode.Should().Be(HttpStatusCode.OK);
        var owner = (await context.FindUserAsync(email))!;
        _ownerId = owner!.Id;
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var checksum = Convert.ToHexString(SHA256.HashData(SyntheticObjectStorage.ImageBytes));
        var recipe = new Recipe
        {
            OwnerUserId = owner.Id,
            Name = "Synthetic Image",
            NormalizedName = "synthetic image",
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow,
            Image = new RecipeImage
            {
                ObjectKey = OriginalObjectKey,
                ContentType = "image/png",
                ByteSize = SyntheticObjectStorage.ImageBytes.Length,
                Sha256 = checksum,
                Width = 1,
                Height = 1
            }
        };
        db.Recipes.Add(recipe);
        await db.SaveChangesAsync();
        _recipeId = recipe.Id;
        _etag = $"\"{checksum.ToLowerInvariant()}\"";
        context.Storage.Content = SyntheticObjectStorage.ImageBytes;
        context.Storage.Objects[OriginalObjectKey] = SyntheticObjectStorage.ImageBytes;
    }

    [Given("the image recipe is archived")]
    public async Task ArchiveRecipeAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Recipes.SingleAsync(row => row.Id == _recipeId)).IsArchived = true;
        await db.SaveChangesAsync();
    }

    [Given("the recipe image is inaccessible because it is (.*)")]
    public async Task MakeInaccessibleAsync(string reason)
    {
        if (reason == "anonymous")
        {
            using var logout = await context.Client.PostAsync("/api/auth/logout", null);
            logout.StatusCode.Should().Be(HttpStatusCode.NoContent);
            return;
        }
        if (reason == "another owner")
        {
            var email = $"other-image-{Guid.NewGuid():N}@example.test";
            var password = $"Synthetic-{Guid.NewGuid():N}!";
            await context.SeedExistingAccountAsync(email, password);
            using var login = await context.Client.PostAsJsonAsync("/api/auth/login", new { email, password });
            login.StatusCode.Should().Be(HttpStatusCode.OK);
            return;
        }
        if (reason == "missing")
        {
            _recipeId = Guid.NewGuid();
            return;
        }
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        if (reason == "absent")
            db.RecipeImages.Remove(await db.RecipeImages.SingleAsync(row => row.RecipeId == _recipeId));
        else
            throw new InvalidOperationException($"Unknown synthetic scenario: {reason}");
        await db.SaveChangesAsync();
    }

    [Given("synthetic image storage is (.*)")]
    public void FailStorage(string failure)
    {
        switch (failure)
        {
            case "unavailable": context.Storage.Unavailable = true; break;
            case "missing":
                context.Storage.Objects.Remove(OriginalObjectKey);
                context.Storage.Content = null;
                break;
            case "corrupt":
                context.Storage.Objects[OriginalObjectKey] = new byte[SyntheticObjectStorage.ImageBytes.Length];
                break;
            default: throw new InvalidOperationException($"Unknown synthetic failure: {failure}");
        }
    }

    [When("the recipe image is requested")]
    public async Task RequestAsync() =>
        context.Response = await context.Client.GetAsync($"/api/recipes/{_recipeId}/image");

    [When("the recipe image is requested with its current ETag")]
    public async Task ConditionalAsync()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"/api/recipes/{_recipeId}/image");
        request.Headers.TryAddWithoutValidation("If-None-Match", _etag);
        context.Response = await context.Client.SendAsync(request);
    }

    [When("the same conditional image request is made anonymously")]
    public async Task AnonymousConditionalAsync()
    {
        _readsBeforeAnonymousConditional = context.Storage.Reads;
        using var logout = await context.Client.PostAsync("/api/auth/logout", null);
        logout.StatusCode.Should().Be(HttpStatusCode.NoContent);
        await ConditionalAsync();
    }

    [Then("the exact synthetic bytes and private image headers are returned")]
    public async Task AssertImageAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        (await context.Response.Content.ReadAsByteArrayAsync()).Should().Equal(SyntheticObjectStorage.ImageBytes);
        context.Response.Content.Headers.ContentType!.MediaType.Should().Be("image/png");
        context.Response.Headers.CacheControl!.Private.Should().BeTrue();
        context.Response.Headers.CacheControl.NoCache.Should().BeTrue();
        context.Response.Headers.GetValues("X-Content-Type-Options").Should().ContainSingle("nosniff");
        context.Response.Headers.ETag!.ToString().Should().Be(_etag);
    }

    [Then("the image response is {int}")]
    public void AssertStatus(int status) => ((int)context.Response!.StatusCode).Should().Be(status);

    [Then("the image response is 304 with private image headers")]
    public void AssertConditionalImageHeaders()
    {
        AssertStatus(304);
        context.Response!.Headers.CacheControl!.Private.Should().BeTrue();
        context.Response.Headers.CacheControl.NoCache.Should().BeTrue();
        context.Response.Headers.GetValues("X-Content-Type-Options").Should().ContainSingle("nosniff");
    }

    [Then("the anonymous conditional image request is unauthorized without storage access")]
    public void AssertAnonymousConditionalDoesNotAccessStorage()
    {
        AssertStatus(401);
        context.Storage.Reads.Should().Be(_readsBeforeAnonymousConditional);
    }

    [Then("the image response is {int} and storage has not been read")]
    public void AssertNoStorageRead(int status)
    {
        AssertStatus(status);
        context.Storage.Reads.Should().Be(0);
    }

    [Then("the image response is Problem Details")]
    public void AssertProblem() =>
        context.Response!.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");

    [Given("synthetic image storage loses the upload response after writing")]
    public void FailAfterUpload() => context.Storage.FailAfterCreate = true;

    [When("the owner replaces the recipe photo")]
    public async Task ReplacePhotoAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var version = await db.Recipes.Where(row => row.Id == _recipeId)
            .Select(row => row.Version).SingleAsync();
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(version.ToString()), "version");
        form.Add(new ByteArrayContent(SyntheticObjectStorage.ImageBytes), "file", "synthetic.png");
        context.Response = await context.Client.PutAsync($"/api/recipes/{_recipeId}/image", form);
    }

    [Then("the original photo remains associated")]
    public async Task AssertOriginalPhotoAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var key = await db.RecipeImages.Where(row => row.RecipeId == _recipeId)
            .Select(row => row.ObjectKey).SingleAsync();
        key.Should().Be(OriginalObjectKey);
    }

    [Then("the staged photo has a durable cleanup record")]
    public async Task AssertCleanupRecordedAsync()
    {
        var key = context.Storage.Objects.Keys.Single(key => key != OriginalObjectKey);
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.RecipeImageCleanupRecords.AnyAsync(row => row.ObjectKey == key)).Should().BeTrue();
    }

    [Given("synthetic image storage fails deletion")]
    public void FailDelete() => context.Storage.FailDelete = true;

    [When("the owner removes the recipe photo")]
    public async Task RemovePhotoAsync()
    {
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var version = await db.Recipes.Where(row => row.Id == _recipeId)
            .Select(row => row.Version).SingleAsync();
        context.Response = await context.Client.SendAsync(new HttpRequestMessage(
            HttpMethod.Delete, $"/api/recipes/{_recipeId}/image")
        {
            Content = JsonContent.Create(new { version })
        });
    }

    [Then("the photo removal succeeds with cleanup pending")]
    public async Task AssertRemovalPendingAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.OK);
        var response = await context.Response.Content.ReadFromJsonAsync<RecipeApp.Api.Images.RecipeImageWriteResponse>();
        response!.CleanupPending.Should().BeTrue();
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.RecipeImages.AnyAsync(row => row.RecipeId == _recipeId)).Should().BeFalse();
    }

    [Then("a retry deletes the old object and clears its cleanup record")]
    public async Task RetryCleanupAsync()
    {
        context.Storage.FailDelete = false;
        await using var scope = context.Services.CreateAsyncScope();
        var processor = scope.ServiceProvider.GetRequiredService<RecipeApp.Api.Images.IRecipeImageCleanupProcessor>();
        (await processor.IsPendingAsync(OriginalObjectKey, CancellationToken.None)).Should().BeFalse();
        context.Storage.Objects.Should().NotContainKey(OriginalObjectKey);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.RecipeImageCleanupRecords.AnyAsync(row => row.ObjectKey == OriginalObjectKey)).Should().BeFalse();
    }

    [When("the owner creates a recipe and photo together")]
    public async Task CreateRecipeWithPhotoAsync()
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent("""{"name":"Atomic draft","tags":[],"steps":[]}"""), "recipe");
        form.Add(new StringContent("replace"), "photoAction");
        form.Add(new ByteArrayContent(SyntheticObjectStorage.ImageBytes), "file", "synthetic.png");
        context.Response = await context.Client.PostAsync("/api/recipes/with-photo", form);
    }

    [Then("no recipe was created and the uncertain object is queued for cleanup")]
    public async Task AssertAtomicCreateFailureAsync()
    {
        context.Response!.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        await using var scope = context.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Recipes.AnyAsync(row => row.OwnerUserId == _ownerId && row.Name == "Atomic draft"))
            .Should().BeFalse();
        var staged = context.Storage.Objects.Keys.Single(key => key != OriginalObjectKey);
        (await db.RecipeImageCleanupRecords.AnyAsync(row => row.ObjectKey == staged)).Should().BeTrue();
    }
}
