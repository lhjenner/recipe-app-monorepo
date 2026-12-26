namespace RecipeApp.Api.Recipes;

public sealed class RecipeSaveOutcomeUncertainException(Exception innerException)
    : Exception("The save outcome is uncertain. Reload the recipe before retrying; photo cleanup will reconcile the result.", innerException);
