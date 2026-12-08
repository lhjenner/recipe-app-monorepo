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
    WeightAverageSummary Average,
    WeightAverageSummary PreviousAverage);

public sealed record DiaryDayResponse(
    Guid ProfileId,
    DateOnly Date,
    decimal? WeightKg,
    uint? WeightVersion,
    WeightAverageSummary WeightAverage,
    WeightAverageSummary PreviousWeightAverage,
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
    uint? Version = null)
{
    public DiaryEntryKind Kind { get; set; } = Kind;
    public Guid? IngredientId { get; set; } = IngredientId;
    public Guid? RecipeId { get; set; } = RecipeId;
    public string DisplayDescription { get; set; } = DisplayDescription;
    public string RequestedAmountJson { get; set; } = RequestedAmountJson;
    public string? EnergySnapshotJson { get; set; } = EnergySnapshotJson;
    public string Completeness { get; set; } = Completeness;
    public string CalculationSnapshotJson { get; set; } = CalculationSnapshotJson;
    public uint? Version { get; set; } = Version;
}

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CreateDiaryMealRequest(
    Guid? CommandId,
    DateOnly DiaryDate,
    TimeOnly LocalTime,
    IReadOnlyList<DiaryEntryWriteRequest> Entries);

/// <summary>An existing or new entry included in an atomic recorded-meal edit.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record DiaryMealEntryUpdateRequest(Guid? Id, DiaryEntryWriteRequest Entry);

/// <summary>Updates a meal's date/time and optionally its complete entry collection.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdateDiaryMealRequest(
    DateOnly DiaryDate,
    TimeOnly LocalTime,
    uint Version,
    IReadOnlyList<DiaryMealEntryUpdateRequest>? Entries = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdateDiaryWeightRequest(
    decimal WeightKg,
    uint? Version);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SavedMealItemRequest(
    DiaryEntryKind Kind,
    Guid? IngredientId,
    Guid? RecipeId,
    string DisplayDescription,
    string RequestedAmountJson);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SavedMealWriteRequest(
    string Name,
    IReadOnlyList<SavedMealItemRequest> Items,
    uint? Version = null);

public sealed record SavedMealItemResponse(
    Guid Id,
    DiaryEntryKind Kind,
    Guid? IngredientId,
    Guid? RecipeId,
    string DisplayDescription,
    string RequestedAmountJson,
    int Position);

public sealed record SavedMealResponse(
    Guid Id,
    string Name,
    uint Version,
    IReadOnlyList<SavedMealItemResponse> Items);
