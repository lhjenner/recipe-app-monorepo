namespace RecipeApp.Api.Recipes;

public interface IRecipeNutritionSettingsService
{
    Task<RecipeNutritionSettingsResponse?> GetAsync(Guid recipeId, CancellationToken cancellationToken);

    Task<RecipeNutritionSettingsWriteOutcome> UpdateAsync(
        Guid recipeId,
        UpdateRecipeNutritionSettingsRequest request,
        CancellationToken cancellationToken);
}
