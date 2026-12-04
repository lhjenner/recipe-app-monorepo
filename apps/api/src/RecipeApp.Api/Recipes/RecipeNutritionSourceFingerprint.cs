using System.Security.Cryptography;
using System.Text;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Recipes;

public static class RecipeNutritionSourceFingerprint
{
    public static string ForYield(string? servingsText) =>
        Hash("yield", servingsText);

    public static string ForLine(RecipeStepItem item) =>
        Hash(
            item.Id.ToString("D"),
            item.Kind.ToString(),
            item.IngredientId?.ToString("D"),
            item.Text,
            item.QuantityText,
            item.UnitText,
            item.NotesText);

    public static string ForRecipe(Recipe recipe)
    {
        var values = new List<string?>
        {
            recipe.Id.ToString("D"),
            recipe.ServingsText
        };
        values.AddRange(recipe.Steps
            .OrderBy(step => step.Position)
            .SelectMany(step => step.Items.OrderBy(item => item.Position))
            .SelectMany(item => new[] { item.Id.ToString("D"), ForLine(item) }));
        return Hash(values.ToArray());
    }

    private static string Hash(params string?[] values)
    {
        var source = string.Join('\0', values.Select(value => value ?? "\u0001"));
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(source))).ToLowerInvariant();
    }
}
