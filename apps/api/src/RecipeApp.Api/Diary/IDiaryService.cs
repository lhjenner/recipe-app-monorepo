namespace RecipeApp.Api.Diary;

public interface IDiaryService
{
    Task<(DiaryProfileListResponse? Result, Dictionary<string, string[]>? Errors)> ListAsync(
        bool includeArchived,
        CancellationToken cancellationToken);
    Task<(DiaryProfileResponse? Result, int Status, Dictionary<string, string[]>? Errors)> CreateAsync(
        CreateDiaryProfileRequest request,
        CancellationToken cancellationToken);
    Task<(DiaryProfileResponse? Result, int Status, Dictionary<string, string[]>? Errors)> RenameAsync(
        Guid id,
        RenameDiaryProfileRequest request,
        CancellationToken cancellationToken);
    Task<(bool Success, int Status)> ArchiveAsync(Guid id, CancellationToken cancellationToken);
    Task<(bool Success, int Status)> RestoreAsync(Guid id, CancellationToken cancellationToken);
    Task<DiaryDayResponse?> GetDayAsync(Guid profileId, DateOnly date, CancellationToken cancellationToken);
    Task<(DiaryMealResponse? Result, int Status, Dictionary<string, string[]>? Errors)> CreateMealAsync(
        Guid profileId,
        CreateDiaryMealRequest request,
        CancellationToken cancellationToken);
    Task<(DiaryMealResponse? Result, int Status, Dictionary<string, string[]>? Errors)> UpdateMealAsync(
        Guid mealId,
        UpdateDiaryMealRequest request,
        CancellationToken cancellationToken);
    Task<(bool Success, int Status)> DeleteMealAsync(Guid mealId, CancellationToken cancellationToken);
    Task<(DiaryEntryResponse? Result, int Status, Dictionary<string, string[]>? Errors)> AddEntryAsync(
        Guid mealId,
        DiaryEntryWriteRequest request,
        CancellationToken cancellationToken);
    Task<(DiaryEntryResponse? Result, int Status, Dictionary<string, string[]>? Errors)> UpdateEntryAsync(
        Guid entryId,
        DiaryEntryWriteRequest request,
        uint? version,
        CancellationToken cancellationToken);
    Task<(bool Success, int Status)> DeleteEntryAsync(Guid entryId, CancellationToken cancellationToken);
    Task<(DiaryWeightResponse? Result, int Status, Dictionary<string, string[]>? Errors)> SetWeightAsync(
        Guid profileId,
        DateOnly date,
        UpdateDiaryWeightRequest request,
        CancellationToken cancellationToken);
    Task<(bool Success, int Status)> DeleteWeightAsync(
        Guid profileId,
        DateOnly date,
        uint? version,
        CancellationToken cancellationToken);
}
