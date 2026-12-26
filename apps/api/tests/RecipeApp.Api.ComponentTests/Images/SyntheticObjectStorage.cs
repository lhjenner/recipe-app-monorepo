using RecipeApp.Api.Images;

namespace RecipeApp.Api.ComponentTests.Images;

public sealed class SyntheticObjectStorage : IPrivateObjectMigrationStorage
{
    public static byte[] ImageBytes => TestFixtures.SyntheticImage.Png;

    public byte[]? Content { get; set; }
    public bool Unavailable { get; set; }
    public int Reads { get; private set; }
    public string Scope => "synthetic-private-images";
    public Dictionary<string, byte[]> Objects { get; } = new(StringComparer.Ordinal);
    public bool FailAfterCreate { get; set; }
    public bool FailDelete { get; set; }

    public Task<Stream?> OpenReadAsync(string objectKey, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        Reads++;
        if (Unavailable) throw new IOException("Synthetic storage outage.");
        var bytes = Objects.GetValueOrDefault(objectKey) ?? Content;
        return Task.FromResult<Stream?>(bytes is null ? null : new MemoryStream(bytes, writable: false));
    }

    public async Task WriteAsync(string objectKey, Stream content, CancellationToken cancellationToken = default)
    {
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, cancellationToken);
        Content = buffer.ToArray();
    }

    public async Task CreateOnlyAsync(
        string objectKey, Stream content, string contentType, CancellationToken cancellationToken = default)
    {
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, cancellationToken);
        if (!Objects.TryAdd(objectKey, buffer.ToArray()))
            throw new IOException("Synthetic object already exists.");
        if (FailAfterCreate)
            throw new IOException("Synthetic uncertain upload.");
    }

    public Task DeleteAsync(string objectKey, CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (FailDelete) throw new IOException("Synthetic deletion failure.");
        Objects.Remove(objectKey);
        return Task.CompletedTask;
    }
}
