namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class RecipeImageCleanupRecord
{
    public Guid Id { get; set; }
    public Guid RecipeId { get; set; }
    public Guid OwnerUserId { get; set; }
    public required string ObjectKey { get; set; }
    public string? StorageScope { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? LastAttemptAtUtc { get; set; }
    public int Attempts { get; set; }
}
