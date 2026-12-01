namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class DiaryMeal
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public Guid ProfileId { get; set; }
    public DateOnly DiaryDate { get; set; }
    public TimeOnly LocalTime { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public uint Version { get; set; }
    public DiaryProfile? Profile { get; set; }
    public ICollection<DiaryEntry> Entries { get; } = new List<DiaryEntry>();
}
