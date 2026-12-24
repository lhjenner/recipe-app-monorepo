using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Recipes;

public sealed class RecipeReadService(
    IDbContextFactory<AppDbContext> databaseFactory,
    ICurrentUser currentUser) : IRecipeReadService
{
    public async Task<RecipeListResponse?> GetListAsync(
        RecipeListQuery query,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipesQuery = database.Recipes
            .AsNoTracking()
            .Where(recipe => recipe.OwnerUserId == currentUser.UserId && !recipe.IsArchived);

        var search = query.Search?.Trim();
        if (!string.IsNullOrEmpty(search))
        {
            var pattern = $"%{EscapeLikePattern(search)}%";
            recipesQuery = recipesQuery.Where(recipe =>
                EF.Functions.ILike(recipe.Name, pattern, "\\")
                || recipe.Steps.Any(step => step.Items.Any(item =>
                    item.Kind == RecipeStepItemKind.Ingredient
                    && item.Ingredient != null
                    && EF.Functions.ILike(item.Ingredient.Name, pattern, "\\"))));
        }

        var tag = query.Tag?.Trim();
        if (!string.IsNullOrEmpty(tag))
        {
            var pattern = EscapeLikePattern(tag);
            recipesQuery = recipesQuery.Where(recipe =>
                recipe.Tags.Any(item => EF.Functions.ILike(item.Text, pattern, "\\")));
        }

        var source = query.Source?.Trim();
        if (source is not null)
        {
            if (source.Length == 0
                || source.Equals("__none__", StringComparison.OrdinalIgnoreCase)
                || source.Equals("none", StringComparison.OrdinalIgnoreCase)
                || source.Equals("no-source", StringComparison.OrdinalIgnoreCase))
            {
                recipesQuery = recipesQuery.Where(recipe =>
                    recipe.SourceText == null || recipe.SourceText.Trim() == "");
            }
            else
            {
                var sourcePattern = EscapeLikePattern(source);
                recipesQuery = recipesQuery.Where(recipe =>
                    recipe.SourceText != null
                    && EF.Functions.ILike(recipe.SourceText, sourcePattern, "\\"));
            }
        }

        foreach (var selectedTag in query.Tags
                     .Where(value => !string.IsNullOrWhiteSpace(value))
                     .Select(value => value.Trim())
                     .Distinct(StringComparer.OrdinalIgnoreCase))
        {
            var pattern = EscapeLikePattern(selectedTag);
            recipesQuery = recipesQuery.Where(recipe =>
                recipe.Tags.Any(item => EF.Functions.ILike(item.Text, pattern, "\\")));
        }

        if (query.FavouritesOnly)
        {
            recipesQuery = recipesQuery.Where(recipe => recipe.IsFavourite);
        }

        var totalCount = await recipesQuery.CountAsync(cancellationToken);
        var pageCount = Math.Max(1, (int)Math.Ceiling(totalCount / (double)query.PageSize));
        if (query.Page > pageCount)
        {
            return null;
        }

        IOrderedQueryable<Infrastructure.Persistence.Recipe> orderedQuery = query.Sort switch
        {
            "name-desc" => recipesQuery
                .OrderByDescending(recipe => recipe.NormalizedName)
                .ThenBy(recipe => recipe.Id),
            "date-added-asc" or "date-added-oldest" => recipesQuery
                .OrderBy(recipe => recipe.DateAddedAtUtc == null)
                .ThenBy(recipe => recipe.DateAddedAtUtc)
                .ThenBy(recipe => recipe.Id),
            "date-added-desc" or "date-added-newest" => recipesQuery
                .OrderBy(recipe => recipe.DateAddedAtUtc == null)
                .ThenByDescending(recipe => recipe.DateAddedAtUtc)
                .ThenBy(recipe => recipe.Id),
            _ => recipesQuery
                .OrderBy(recipe => recipe.NormalizedName)
                .ThenBy(recipe => recipe.Id)
        };

        var recipes = await orderedQuery
            .Include(recipe => recipe.Tags)
            .Include(recipe => recipe.Image)
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);

        var summaries = recipes.Select(recipe => new RecipeSummaryResponse(
            recipe.Id,
            recipe.Name,
            recipe.SourceText,
            recipe.Tags
                .OrderBy(tag => tag.Position)
                .Select(tag => new RecipeTagResponse(tag.Position, tag.Text))
                .ToArray(),
            recipe.IsFavourite,
            recipe.IsArchived,
            recipe.DateAddedAtUtc,
            recipe.Image is null ? null : $"/api/recipes/{recipe.Id:D}/image",
            recipe.Version)).ToArray();
        return new RecipeListResponse(summaries, totalCount, query.Page, query.PageSize);
    }

    private static string EscapeLikePattern(string value) =>
        value.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");

    public async Task<RecipeListResponse> GetArchivedListAsync(
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipes = await database.Recipes
            .AsNoTracking()
            .Where(recipe => recipe.OwnerUserId == currentUser.UserId && recipe.IsArchived)
            .Include(recipe => recipe.Tags)
            .Include(recipe => recipe.Image)
            .OrderBy(recipe => recipe.NormalizedName)
            .ThenBy(recipe => recipe.Id)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);

        var summaries = recipes.Select(recipe => new RecipeSummaryResponse(
            recipe.Id,
            recipe.Name,
            recipe.SourceText,
            recipe.Tags
                .OrderBy(tag => tag.Position)
                .Select(tag => new RecipeTagResponse(tag.Position, tag.Text))
                .ToArray(),
            false,
            true,
            recipe.DateAddedAtUtc,
            recipe.Image is null ? null : $"/api/recipes/{recipe.Id:D}/image",
            recipe.Version)).ToArray();
        return new RecipeListResponse(summaries, summaries.Length, 1, Math.Max(1, summaries.Length));
    }

    public async Task<RecipeFilterOptionsResponse> GetFilterOptionsAsync(
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipes = await database.Recipes
            .AsNoTracking()
            .Where(recipe => recipe.OwnerUserId == currentUser.UserId && !recipe.IsArchived)
            .Include(recipe => recipe.Tags)
            .ToListAsync(cancellationToken);

        var sources = recipes
            .Select(recipe => recipe.SourceText?.Trim())
            .Where(source => !string.IsNullOrEmpty(source))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(source => source)
            .Cast<string>()
            .ToArray();
        var tags = recipes
            .SelectMany(recipe => recipe.Tags)
            .Select(tag => tag.Text.Trim())
            .Where(tag => !string.IsNullOrEmpty(tag))
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(tag => tag)
            .ToArray();
        var hasNoSource = recipes.Any(recipe =>
            string.IsNullOrWhiteSpace(recipe.SourceText));

        return new RecipeFilterOptionsResponse(sources, tags, hasNoSource);
    }

    public async Task<RecipeDetailResponse?> GetByIdAsync(
        Guid id,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await database.Recipes
            .AsNoTracking()
            .Where(item => item.Id == id
                && item.OwnerUserId == currentUser.UserId
                )
            .Include(item => item.Tags)
            .Include(item => item.Steps)
                .ThenInclude(step => step.Items)
                    .ThenInclude(stepItem => stepItem.Ingredient)
            .Include(item => item.Image)
            .AsSplitQuery()
            .SingleOrDefaultAsync(cancellationToken);
        if (recipe is null)
        {
            return null;
        }

        var tags = recipe.Tags
            .OrderBy(tag => tag.Position)
            .Select(tag => new RecipeTagResponse(tag.Position, tag.Text))
            .ToArray();
        var steps = recipe.Steps
            .OrderBy(step => step.Position)
            .Select(step => new RecipeStepResponse(
                step.Position,
                step.Items
                    .OrderBy(stepItem => stepItem.Position)
                    .Select(stepItem => new RecipeStepItemResponse(
                        stepItem.Position,
                        ToReadKind(stepItem.Kind),
                        stepItem.Text,
                        stepItem.Ingredient?.Name,
                        stepItem.QuantityText,
                        stepItem.UnitText,
                        stepItem.NotesText,
                        stepItem.IngredientId))
                    .ToArray(),
                step.Instructions))
            .ToArray();
        var image = recipe.Image is null
            ? null
            : new RecipeImageMetadataResponse(
                $"/api/recipes/{recipe.Id:D}/image",
                recipe.Image.Width,
                recipe.Image.Height,
                recipe.Image.Sha256);

        return new RecipeDetailResponse(
            recipe.Id,
            recipe.Name,
            recipe.SourceText,
            recipe.SourceUrl,
            recipe.ServingsText,
            recipe.PrepTimeText,
            recipe.CookTimeText,
            recipe.DateAddedAtUtc,
            recipe.IsFavourite,
            recipe.IsArchived,
            recipe.Version,
            tags,
            steps,
            image);
    }

    private static RecipeReadItemKind ToReadKind(RecipeStepItemKind kind) =>
        kind switch
        {
            RecipeStepItemKind.Ingredient => RecipeReadItemKind.Ingredient,
            RecipeStepItemKind.Heading => RecipeReadItemKind.Heading,
            RecipeStepItemKind.Note => RecipeReadItemKind.Note,
            _ => throw new InvalidOperationException($"Unknown recipe step item kind: {kind}.")
        };
}
