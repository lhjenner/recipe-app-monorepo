namespace RecipeApp.Api.Diary;

public interface IDiaryWeightService
{
    Task<DiaryDayWeightResponse?> GetDayWeightAsync(
        Guid profileId,
        DateOnly date,
        CancellationToken cancellationToken);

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
