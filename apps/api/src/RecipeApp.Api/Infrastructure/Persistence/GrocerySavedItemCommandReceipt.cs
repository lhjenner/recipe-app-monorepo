namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class GrocerySavedItemCommandReceipt
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public Guid CommandId { get; set; }
    public required string CommandType { get; set; }
    public required string RequestFingerprint { get; set; }
    public string ResultJson { get; set; } = "{}";
    public int StatusCode { get; set; }
    public DateTime CommittedAtUtc { get; set; }
}
