using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.MealPlanner;

public interface IMealPlannerService
{
    Task<MealPlannerRangeResponse> GetRangeAsync(DateOnly from, DateOnly to, CancellationToken cancellationToken);
    Task<MealPlannerPreferenceResponse> GetPreferenceAsync(CancellationToken cancellationToken);
    Task<(MealPlannerPreferenceResponse? Result, int Status)> UpdatePreferenceAsync(
        UpdateMealPlannerPreferenceRequest request,
        CancellationToken cancellationToken);
    Task<(MealPlanDayResponse? Result, int Status)> AddRecipeAsync(
        DateOnly date,
        AddMealPlanRecipeRequest request,
        CancellationToken cancellationToken);
    Task<(MealPlanDayResponse? Result, int Status)> RemoveRecipeAsync(
        DateOnly date,
        RemoveMealPlanRecipeRequest request,
        CancellationToken cancellationToken);
    Task<(MealPlanDayResponse? Result, int Status)> UpdateNoteAsync(
        DateOnly date,
        UpdateMealPlanNoteRequest request,
        CancellationToken cancellationToken);
    Task<(MealPlannerRangeResponse? Result, int Status)> SwapDaysAsync(
        SwapMealPlanDaysRequest request,
        CancellationToken cancellationToken);
    Task<(MealPlannerRangeResponse? Result, int Status)> SwapRecipesAsync(
        SwapMealPlanRecipesRequest request,
        CancellationToken cancellationToken);
    Task<(MealPlannerRangeResponse? Result, int Status)> MoveRecipeAsync(
        MoveMealPlanRecipeRequest request,
        CancellationToken cancellationToken);
    Task<(MealPlannerRangeResponse? Result, int Status)> SwapNotesAsync(
        SwapMealPlanNotesRequest request,
        CancellationToken cancellationToken);
    Task<(MealPlannerRangeResponse? Result, int Status, string? Error)> ClearWeekAsync(
        ClearMealPlannerWeekRequest request,
        CancellationToken cancellationToken);
    Task<(MealPlannerClearPreviewResponse? Result, int Status)> GetClearPreviewAsync(
        DateOnly start,
        DateOnly end,
        CancellationToken cancellationToken);
}
