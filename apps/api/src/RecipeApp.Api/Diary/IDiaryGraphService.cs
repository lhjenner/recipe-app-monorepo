namespace RecipeApp.Api.Diary;

public interface IDiaryGraphService
{
    Task<DiaryGraphResponse?> GetGraphAsync(
        Guid profileId,
        string mode,
        DateOnly from,
        DateOnly to,
        CancellationToken cancellationToken);
}
