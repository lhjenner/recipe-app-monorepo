using System.Text.Json.Serialization;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Diary;

public sealed record DiaryProfileResponse(
    Guid Id,
    string DisplayName,
    DateTime? ArchivedAtUtc,
    uint Version);

public sealed record DiaryProfileListResponse(IReadOnlyList<DiaryProfileResponse> Profiles);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateDiaryProfileRequest(string DisplayName);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record RenameDiaryProfileRequest(string DisplayName, uint Version);

public sealed record DiaryEntryResponse(
    Guid Id,
    DiaryEntryKind Kind,
    Guid? IngredientId,
    Guid? RecipeId,
    string DisplayDescription,
    string RequestedAmountJson,
    string? EnergySnapshotJson,
    string Completeness,
    string CalculationSnapshotJson,
    uint Version);

public sealed record DiaryMealResponse(
    Guid Id,
    DateOnly DiaryDate,
    TimeOnly LocalTime,
    int MealNumber,
    uint Version,
    IReadOnlyList<DiaryEntryResponse> Entries);

public sealed record DiaryWeightResponse(
    Guid Id,
    DateOnly Date,
    decimal WeightKg,
    uint Version);

public sealed record DiaryDayWeightResponse(
    decimal? WeightKg,
    uint? WeightVersion,
    WeightAverageSummary Average);

public sealed record DiaryDayResponse(
    Guid ProfileId,
    DateOnly Date,
    decimal? WeightKg,
    uint? WeightVersion,
    WeightAverageSummary WeightAverage,
    IReadOnlyList<DiaryMealResponse> Meals);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record DiaryEntryWriteRequest(
    DiaryEntryKind Kind,
    Guid? IngredientId,
    Guid? RecipeId,
    string DisplayDescription,
    string RequestedAmountJson = "{}",
    string? EnergySnapshotJson = null,
    string Completeness = "Unknown",
    string CalculationSnapshotJson = "{}",
    uint? Version = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateDiaryMealRequest(
    Guid? CommandId,
    DateOnly DiaryDate,
    TimeOnly LocalTime,
    IReadOnlyList<DiaryEntryWriteRequest> Entries);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdateDiaryMealRequest(
    DateOnly DiaryDate,
    TimeOnly LocalTime,
    uint Version);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdateDiaryWeightRequest(
    decimal WeightKg,
    uint? Version);
