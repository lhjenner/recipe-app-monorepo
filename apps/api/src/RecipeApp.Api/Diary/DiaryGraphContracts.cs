namespace RecipeApp.Api.Diary;

public sealed record DiaryGraphResponse(
    Guid ProfileId,
    string Mode,
    DateOnly From,
    DateOnly To,
    IReadOnlyList<DiaryGraphPointResponse> Points);

public sealed record DiaryGraphPointResponse(
    DateOnly Date,
    decimal? WeightKg,
    bool IsEstimated,
    decimal? AverageKg,
    int AverageDays,
    int EstimatedDays,
    decimal? EnergyKcal,
    decimal? EnergyKj,
    string? Completeness,
    bool HasEntries);

public sealed record DiaryGraphEnergyEntry(
    DateOnly Date,
    string? EnergySnapshotJson,
    string Completeness);

public sealed record DiaryGraphEnergyPoint(
    DateOnly Date,
    decimal? EnergyKcal,
    decimal? EnergyKj,
    string Completeness,
    bool HasEntries);
