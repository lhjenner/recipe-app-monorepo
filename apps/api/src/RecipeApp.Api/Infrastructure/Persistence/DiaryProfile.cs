namespace RecipeApp.Api.Infrastructure.Persistence;

public sealed class DiaryProfile
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public Guid OwnerUserId { get; set; }
    public string DisplayName { get; set; } = string.Empty;
    public string NormalizedName { get; set; } = string.Empty;
    public DateTime? ArchivedAtUtc { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
    public uint Version { get; set; }
    public ICollection<DiaryMeal> Meals { get; } = new List<DiaryMeal>();
    public ICollection<WeightRecord> Weights { get; } = new List<WeightRecord>();
}
