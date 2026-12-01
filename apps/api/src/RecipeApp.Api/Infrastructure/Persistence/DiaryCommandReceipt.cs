namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class DiaryCommandReceipt
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public Guid CommandId { get; set; }
    public Guid ProfileId { get; set; }
    public string ResultJson { get; set; } = "{}";
    public DateTime CreatedAtUtc { get; set; }
}
