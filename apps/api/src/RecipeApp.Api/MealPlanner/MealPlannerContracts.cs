using System.Text.Json.Serialization;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.MealPlanner;

public sealed record MealPlannerPreferenceResponse(
    MealPlannerWeekday WeekStart,
    uint Version);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdateMealPlannerPreferenceRequest(
    MealPlannerWeekday WeekStart,
    uint? Version);

public sealed record MealPlanRecipeOccurrenceResponse(
    Guid Id,
    Guid RecipeId,
    string Name,
    bool IsArchived,
    bool IsAvailable,
    MealPlanMealType MealType,
    int Position);

public sealed record MealPlanDayResponse(
    Guid? Id,
    DateOnly Date,
    string? Note,
    uint? Version,
    IReadOnlyList<MealPlanRecipeOccurrenceResponse> Occurrences);

public sealed record MealPlannerRangeResponse(
    DateOnly From,
    DateOnly To,
    IReadOnlyList<MealPlanDayResponse> Days);

public sealed record MealPlannerGroceryRemovalMatch(
    Guid OccurrenceId,
    Guid RecipeId,
    string RecipeName,
    int OutstandingContributionCount);

public sealed record MealPlannerClearPreviewResponse(
    DateOnly Start,
    DateOnly End,
    MealPlannerRangeResponse Plan,
    uint? GroceryListVersion,
    IReadOnlyList<MealPlannerGroceryRemovalMatch> GroceryMatches);

public sealed record MealPlanDayVersionRequest(DateOnly Date, uint? Version);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record AddMealPlanRecipeRequest(
    Guid RecipeId,
    MealPlanMealType MealType = MealPlanMealType.Dinner,
    uint? ExpectedVersion = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record RemoveMealPlanRecipeRequest(Guid OccurrenceId, uint? ExpectedVersion);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdateMealPlanNoteRequest(string? Note, uint? ExpectedVersion);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SwapMealPlanDaysRequest(
    DateOnly SourceDate,
    DateOnly TargetDate,
    uint? SourceVersion,
    uint? TargetVersion);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SwapMealPlanRecipesRequest(
    Guid SourceOccurrenceId,
    Guid TargetOccurrenceId,
    uint? SourceVersion,
    uint? TargetVersion);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record MoveMealPlanRecipeRequest(
    Guid OccurrenceId,
    DateOnly TargetDate,
    MealPlanMealType TargetMealType = MealPlanMealType.Dinner,
    uint? SourceVersion = null,
    uint? TargetVersion = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SwapMealPlanNotesRequest(
    DateOnly SourceDate,
    DateOnly TargetDate,
    uint? SourceVersion,
    uint? TargetVersion);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ClearMealPlannerWeekRequest(
    DateOnly Start,
    DateOnly End,
    IReadOnlyList<MealPlanDayVersionRequest> ExpectedDays,
    bool RemoveGroceryContributions = false,
    uint? ExpectedGroceryListVersion = null);
