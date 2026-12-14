using System.Globalization;

namespace RecipeApp.Api.Recipes;

public static class RecipeWriteValidator
{
    public static string CleanName(string? value) =>
        string.Join(' ', (value ?? string.Empty).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    public static string NormalizeName(string value) =>
        CleanName(value).ToLowerInvariant();

    public static string? CleanOptional(string? value)
    {
        var result = value?.Trim();
        return string.IsNullOrEmpty(result) ? null : result;
    }

    public static Dictionary<string, string[]> ValidateCreate(RecipeCreateRequest request)
    {
        var errors = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        ValidateCommon(
            request.Name,
            request.SourceText,
            request.SourceUrl,
            request.ServingsText,
            request.PrepTimeText,
            request.CookTimeText,
            request.Tags,
            request.Steps,
            errors);
        return errors;
    }

    public static Dictionary<string, string[]> ValidateUpdate(RecipeUpdateRequest request)
    {
        var errors = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        ValidateCommon(
            request.Name,
            request.SourceText,
            request.SourceUrl,
            request.ServingsText,
            request.PrepTimeText,
            request.CookTimeText,
            request.Tags,
            request.Steps,
            errors);
        if (request.Version == 0)
        {
            Add(errors, nameof(request.Version), "Version is required for an update.");
        }
        return errors;
    }

    private static void ValidateCommon(
        string name,
        string? sourceText,
        string? sourceUrl,
        string? servingsText,
        string? prepTimeText,
        string? cookTimeText,
        IReadOnlyList<RecipeWriteTagRequest>? tags,
        IReadOnlyList<RecipeWriteStepRequest>? steps,
        Dictionary<string, string[]> errors)
    {
        var cleanName = CleanName(name);
        if (cleanName.Length == 0)
        {
            Add(errors, "Name", "Name is required.");
        }
        else if (cleanName.Length > 200)
        {
            Add(errors, "Name", "Name must be 200 characters or fewer.");
        }

        ValidateOptionalLength("SourceText", sourceText, 4000, errors);
        ValidateOptionalLength("ServingsText", servingsText, 200, errors);
        ValidateOptionalLength("PrepTimeText", prepTimeText, 200, errors);
        ValidateOptionalLength("CookTimeText", cookTimeText, 200, errors);

        var url = CleanOptional(sourceUrl);
        if (url is not null)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)
                || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
                || !string.IsNullOrEmpty(uri.UserInfo))
            {
                Add(errors, "SourceUrl", "Source URL must be an absolute HTTP or HTTPS URL without credentials.");
            }
        }

        ValidatePositions("Tags", tags?.Select(tag => tag.Position).ToArray() ?? [], errors);
        ValidatePositions("Steps", steps?.Select(step => step.Position).ToArray() ?? [], errors);

        if (steps is not null)
        {
            for (var stepIndex = 0; stepIndex < steps.Count; stepIndex++)
            {
                var step = steps[stepIndex];
                var stepPrefix = $"Steps[{stepIndex}]";
                var instructions = step.Instructions ?? string.Empty;
                ValidateOptionalLength($"{stepPrefix}.Instructions", instructions, 20_000, errors);
                ValidatePositions(
                    $"{stepPrefix}.Items",
                    step.Items?.Select(item => item.Position).ToArray() ?? [],
                    errors);

                if (step.Items is not null)
                {
                    for (var itemIndex = 0; itemIndex < step.Items.Count; itemIndex++)
                    {
                        var item = step.Items[itemIndex];
                        var prefix = $"{stepPrefix}.Items[{itemIndex}]";
                        if (!Enum.IsDefined(item.Kind))
                        {
                            Add(errors, $"{prefix}.Kind", "Item kind is invalid.");
                        }
                        else if (item.Kind == RecipeReadItemKind.Ingredient && item.IngredientId is null)
                        {
                            Add(errors, $"{prefix}.IngredientId", "Ingredient items require an IngredientId.");
                        }
                        else if (item.Kind is RecipeReadItemKind.Heading or RecipeReadItemKind.Note
                            && item.IngredientId is not null)
                        {
                            Add(errors, $"{prefix}.IngredientId", "Heading and Note items cannot reference an ingredient.");
                        }

                        ValidateOptionalLength($"{prefix}.Text", item.Text, 4000, errors);
                        ValidateOptionalLength($"{prefix}.QuantityText", item.QuantityText, 200, errors);
                        ValidateOptionalLength($"{prefix}.UnitText", item.UnitText, 100, errors);
                        ValidateOptionalLength($"{prefix}.NotesText", item.NotesText, 2000, errors);
                    }
                }
            }
        }
    }

    private static void ValidatePositions(
        string field,
        IReadOnlyList<int> positions,
        Dictionary<string, string[]> errors)
    {
        if (positions.Any(position => position < 0))
        {
            Add(errors, field, "Positions must be nonnegative.");
        }
        if (positions.Distinct().Count() != positions.Count)
        {
            Add(errors, field, "Positions must be unique.");
        }
    }

    private static void ValidateOptionalLength(
        string field,
        string? value,
        int maximum,
        Dictionary<string, string[]> errors)
    {
        if (value?.Length > maximum)
        {
            Add(errors, field, $"Value must be {maximum} characters or fewer.");
        }
    }

    private static void Add(
        Dictionary<string, string[]> errors,
        string field,
        string message)
    {
        if (errors.TryGetValue(field, out var existing))
        {
            errors[field] = existing.Append(message).Distinct(StringComparer.Ordinal).ToArray();
        }
        else
        {
            errors[field] = [message];
        }
    }
}
