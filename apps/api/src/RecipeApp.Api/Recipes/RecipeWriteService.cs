using Microsoft.EntityFrameworkCore;
using RecipeApp.Api.Infrastructure.Persistence;

namespace RecipeApp.Api.Recipes;

public sealed class RecipeWriteService(
    IDbContextFactory<AppDbContext> databaseFactory,
    ICurrentUser currentUser,
    TimeProvider timeProvider) : IRecipeWriteService
{
    public async Task<RecipeEditResponse?> GetEditAsync(
        Guid id,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await LoadRecipeAsync(database, id, cancellationToken);
        return recipe is null ? null : ToEditResponse(recipe);
    }

    public async Task<RecipeAuthoringOptionsResponse> GetAuthoringOptionsAsync(
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var ownerId = currentUser.UserId;
        var tags = await database.Recipes
            .Where(recipe => recipe.OwnerUserId == ownerId)
            .SelectMany(recipe => recipe.Tags)
            .Select(tag => tag.Text)
            .Where(text => text != null && text.Trim() != "")
            .Distinct()
            .OrderBy(text => text)
            .ToListAsync(cancellationToken);
        var units = await database.RecipeStepItems
            .Where(item => item.OwnerUserId == ownerId)
            .Select(item => item.UnitText)
            .Where(unit => unit != null && unit.Trim() != "")
            .Select(unit => unit!)
            .Distinct()
            .OrderBy(unit => unit)
            .ToListAsync(cancellationToken);
        var sources = await database.Recipes
            .Where(recipe => recipe.OwnerUserId == ownerId)
            .Select(recipe => recipe.SourceText)
            .Where(source => source != null && source.Trim() != "")
            .Select(source => source!)
            .Distinct()
            .OrderBy(source => source)
            .ToListAsync(cancellationToken);
        return new RecipeAuthoringOptionsResponse(tags, units, sources);
    }

    public async Task<RecipeWriteOutcome> CreateAsync(
        RecipeCreateRequest request,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var outcome = await CreateInTransactionAsync(database, request, Guid.CreateVersion7(), cancellationToken);
        if (outcome.Recipe is not null)
        {
            await transaction.CommitAsync(cancellationToken);
        }
        return outcome;
    }

    public async Task<RecipeWriteOutcome> CreateInTransactionAsync(
        AppDbContext database,
        RecipeCreateRequest request,
        Guid recipeId,
        CancellationToken cancellationToken)
    {
        var errors = RecipeWriteValidator.ValidateCreate(request);
        if (errors.Count > 0)
        {
            return Invalid(errors);
        }

        var referenceErrors = await ValidateIngredientReferencesAsync(
            database, request.Steps, null, cancellationToken);
        if (referenceErrors.Count > 0)
        {
            return Invalid(referenceErrors);
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        var ownerId = currentUser.UserId;
        var recipe = new Recipe
        {
            Id = recipeId,
            OwnerUserId = ownerId,
            Name = RecipeWriteValidator.CleanName(request.Name),
            NormalizedName = RecipeWriteValidator.NormalizeName(request.Name),
            SourceText = RecipeWriteValidator.CleanOptional(request.SourceText),
            SourceUrl = RecipeWriteValidator.CleanOptional(request.SourceUrl),
            ServingsText = RecipeWriteValidator.CleanOptional(request.ServingsText),
            PrepTimeText = RecipeWriteValidator.CleanOptional(request.PrepTimeText),
            CookTimeText = RecipeWriteValidator.CleanOptional(request.CookTimeText),
            DateAddedAtUtc = now,
            CreatedAtUtc = now,
            UpdatedAtUtc = now
        };

        AddTags(recipe, request.Tags);
        AddSteps(database, recipe, request.Steps);
        database.Recipes.Add(recipe);
        await database.SaveChangesAsync(cancellationToken);

        return new RecipeWriteOutcome(ToEditResponse(recipe), StatusCodes.Status201Created);
    }

    public async Task<RecipeWriteOutcome> UpdateAsync(
        Guid id,
        RecipeUpdateRequest request,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var outcome = await UpdateInTransactionAsync(database, id, request, cancellationToken);
        if (outcome.Recipe is not null)
        {
            await transaction.CommitAsync(cancellationToken);
        }
        return outcome;
    }

    public async Task<RecipeWriteOutcome> UpdateInTransactionAsync(
        AppDbContext database,
        Guid id,
        RecipeUpdateRequest request,
        CancellationToken cancellationToken)
    {
        var errors = RecipeWriteValidator.ValidateUpdate(request);
        if (errors.Count > 0)
        {
            return Invalid(errors);
        }

        var recipe = await LoadRecipeAsync(database, id, cancellationToken);
        if (recipe is null)
        {
            return new RecipeWriteOutcome(null, StatusCodes.Status404NotFound);
        }
        if (recipe.Version != request.Version)
        {
            return Conflict("This recipe was changed elsewhere.");
        }

        var childErrors = ValidateChildIdentity(recipe, request.Steps);
        if (!childErrors)
        {
            return new RecipeWriteOutcome(
                null,
                StatusCodes.Status409Conflict,
                "Invalid Recipe child identity",
                "One or more Step or Item IDs do not belong to this Recipe.");
        }

        var referenceErrors = await ValidateIngredientReferencesAsync(
            database, request.Steps, recipe, cancellationToken);
        if (referenceErrors.Count > 0)
        {
            return Invalid(referenceErrors);
        }

        var desiredName = RecipeWriteValidator.CleanName(request.Name);
        var desiredSourceText = RecipeWriteValidator.CleanOptional(request.SourceText);
        var desiredSourceUrl = RecipeWriteValidator.CleanOptional(request.SourceUrl);
        var desiredServings = RecipeWriteValidator.CleanOptional(request.ServingsText);
        var desiredPrep = RecipeWriteValidator.CleanOptional(request.PrepTimeText);
        var desiredCook = RecipeWriteValidator.CleanOptional(request.CookTimeText);
        var tags = NormalizeTags(request.Tags);
        var steps = NormalizeSteps(request.Steps);
        var changed = HasContentChanges(
            recipe, desiredName, desiredSourceText, desiredSourceUrl,
            desiredServings, desiredPrep, desiredCook, tags, steps);
        if (!changed)
        {
            return new RecipeWriteOutcome(ToEditResponse(recipe), StatusCodes.Status200OK);
        }

        var now = timeProvider.GetUtcNow().UtcDateTime;
        recipe.Name = desiredName;
        recipe.NormalizedName = RecipeWriteValidator.NormalizeName(desiredName);
        recipe.SourceText = desiredSourceText;
        recipe.SourceUrl = desiredSourceUrl;
        recipe.ServingsText = desiredServings;
        recipe.PrepTimeText = desiredPrep;
        recipe.CookTimeText = desiredCook;
        recipe.UpdatedAtUtc = now;
        recipe.UserEditedAtUtc ??= now;
        try
        {
            database.Entry(recipe).Property(row => row.Version).OriginalValue = request.Version;
            await ReconcileAggregateAsync(database, recipe, tags, steps, cancellationToken);
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return Conflict("This recipe was changed elsewhere.");
        }

        await database.Entry(recipe).ReloadAsync(cancellationToken);
        return new RecipeWriteOutcome(ToEditResponse(recipe), StatusCodes.Status200OK);
    }

    public async Task<RecipeFavouriteOutcome> UpdateFavouriteAsync(
        Guid id,
        UpdateRecipeFavouriteRequest request,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await LoadRecipeAsync(database, id, cancellationToken);
        if (recipe is null)
        {
            return new RecipeFavouriteOutcome(null, StatusCodes.Status404NotFound);
        }
        if (recipe.IsArchived)
        {
            return new RecipeFavouriteOutcome(null, StatusCodes.Status404NotFound);
        }
        if (recipe.Version != request.Version)
        {
            return new RecipeFavouriteOutcome(
                null,
                StatusCodes.Status409Conflict,
                "Recipe favourite conflict",
                "This recipe changed elsewhere. Reload the recipe before changing its favourite state.");
        }

        if (recipe.IsFavourite == request.IsFavourite)
        {
            return new RecipeFavouriteOutcome(
                new RecipeFavouriteResponse(recipe.Id, recipe.IsFavourite, recipe.Version),
                StatusCodes.Status200OK);
        }

        recipe.IsFavourite = request.IsFavourite;
        recipe.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            database.Entry(recipe).Property(row => row.Version).OriginalValue = request.Version;
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return new RecipeFavouriteOutcome(
                null,
                StatusCodes.Status409Conflict,
                "Recipe favourite conflict",
                "This recipe changed elsewhere. Reload the recipe before changing its favourite state.");
        }

        await database.Entry(recipe).ReloadAsync(cancellationToken);
        return new RecipeFavouriteOutcome(
            new RecipeFavouriteResponse(recipe.Id, recipe.IsFavourite, recipe.Version),
            StatusCodes.Status200OK);
    }

    public Task<RecipeArchiveOutcome> ArchiveAsync(
        Guid id,
        UpdateRecipeArchiveRequest request,
        CancellationToken cancellationToken) =>
        SetArchivedAsync(id, request, archived: true, cancellationToken);

    public Task<RecipeArchiveOutcome> RestoreAsync(
        Guid id,
        UpdateRecipeArchiveRequest request,
        CancellationToken cancellationToken) =>
        SetArchivedAsync(id, request, archived: false, cancellationToken);

    private async Task<RecipeArchiveOutcome> SetArchivedAsync(
        Guid id,
        UpdateRecipeArchiveRequest request,
        bool archived,
        CancellationToken cancellationToken)
    {
        await using var database = await databaseFactory.CreateDbContextAsync(cancellationToken);
        var recipe = await LoadRecipeAsync(database, id, cancellationToken);
        if (recipe is null)
        {
            return new RecipeArchiveOutcome(null, StatusCodes.Status404NotFound);
        }
        if (recipe.Version != request.Version)
        {
            return new RecipeArchiveOutcome(
                null,
                StatusCodes.Status409Conflict,
                "Recipe archive conflict",
                "This recipe changed elsewhere. Reload the recipe before changing its archive state.");
        }
        if (recipe.IsArchived == archived)
        {
            return new RecipeArchiveOutcome(
                new RecipeArchiveResponse(recipe.Id, recipe.IsArchived, recipe.IsFavourite, recipe.Version),
                StatusCodes.Status200OK);
        }

        recipe.SetArchived(archived);
        recipe.UpdatedAtUtc = timeProvider.GetUtcNow().UtcDateTime;
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            database.Entry(recipe).Property(row => row.Version).OriginalValue = request.Version;
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            return new RecipeArchiveOutcome(
                null,
                StatusCodes.Status409Conflict,
                "Recipe archive conflict",
                "This recipe changed elsewhere. Reload the recipe before changing its archive state.");
        }

        await database.Entry(recipe).ReloadAsync(cancellationToken);
        return new RecipeArchiveOutcome(
            new RecipeArchiveResponse(recipe.Id, recipe.IsArchived, recipe.IsFavourite, recipe.Version),
            StatusCodes.Status200OK);
    }

    private async Task<Recipe?> LoadRecipeAsync(
        AppDbContext database,
        Guid id,
        CancellationToken cancellationToken) =>
        await database.Recipes
            .Where(recipe => recipe.Id == id
                && recipe.OwnerUserId == currentUser.UserId)
            .Include(recipe => recipe.Tags)
            .Include(recipe => recipe.Steps)
                .ThenInclude(step => step.Items)
            .Include(recipe => recipe.Image)
            .SingleOrDefaultAsync(cancellationToken);

    private async Task<Dictionary<string, string[]>> ValidateIngredientReferencesAsync(
        AppDbContext database,
        IReadOnlyList<RecipeWriteStepRequest>? steps,
        Recipe? existingRecipe,
        CancellationToken cancellationToken)
    {
        var errors = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        var ids = (steps ?? [])
            .SelectMany(step => step.Items)
            .Where(item => item.Kind == RecipeReadItemKind.Ingredient)
            .Select(item => item.IngredientId)
            .Where(id => id.HasValue)
            .Select(id => id!.Value)
            .Distinct()
            .ToArray();
        if (ids.Length == 0)
        {
            return errors;
        }

        var ownerId = currentUser.UserId;
        var existingIds = existingRecipe is null
            ? []
            : existingRecipe.Steps
                .SelectMany(step => step.Items)
                .Where(item => item.Kind == RecipeStepItemKind.Ingredient)
                .Select(item => item.IngredientId)
                .Where(id => id.HasValue)
                .Select(id => id!.Value)
                .ToHashSet();
        var ingredients = await database.Ingredients
            .Where(ingredient => ingredient.OwnerUserId == ownerId && ids.Contains(ingredient.Id))
            .Select(ingredient => new
            {
                ingredient.Id,
                ingredient.ArchivedAtUtc
            })
            .ToDictionaryAsync(ingredient => ingredient.Id, cancellationToken);

        for (var index = 0; index < ids.Length; index++)
        {
            var id = ids[index];
            if (!ingredients.TryGetValue(id, out var ingredient))
            {
                errors[$"IngredientId:{id:D}"] =
                    ["Ingredient does not exist or is not accessible to the current owner."];
            }
            else if (ingredient.ArchivedAtUtc is not null && !existingIds.Contains(id))
            {
                errors[$"IngredientId:{id:D}"] =
                    ["Archived ingredients cannot be selected for new ingredient items."];
            }
        }
        return errors;
    }

    private static void AddTags(
        Recipe recipe,
        IReadOnlyList<RecipeWriteTagRequest>? tags)
    {
        var position = 0;
        foreach (var tag in NormalizeTags(tags ?? []))
        {
            recipe.Tags.Add(new RecipeTag
            {
                Id = Guid.CreateVersion7(),
                RecipeId = recipe.Id,
                Position = position++,
                Text = tag.Text
            });
        }
    }

    private static void AddSteps(
        AppDbContext database,
        Recipe recipe,
        IReadOnlyList<RecipeWriteStepRequest>? requests)
    {
        foreach (var stepRequest in NormalizeSteps(requests ?? []))
        {
            var step = new RecipeStep
            {
                Id = Guid.CreateVersion7(),
                RecipeId = recipe.Id,
                OwnerUserId = recipe.OwnerUserId,
                Position = stepRequest.Position,
                Instructions = stepRequest.Instructions ?? string.Empty
            };
            foreach (var itemRequest in stepRequest.Items)
            {
                var kind = ToPersistenceKind(itemRequest.Kind);
                step.Items.Add(new RecipeStepItem
                {
                    Id = Guid.CreateVersion7(),
                    RecipeStepId = step.Id,
                    OwnerUserId = recipe.OwnerUserId,
                    Position = itemRequest.Position,
                    Kind = kind,
                    IngredientId = kind == RecipeStepItemKind.Ingredient
                        ? itemRequest.IngredientId
                        : null,
                    Text = itemRequest.Text ?? string.Empty,
                    QuantityText = RecipeWriteValidator.CleanOptional(itemRequest.QuantityText),
                    UnitText = RecipeWriteValidator.CleanOptional(itemRequest.UnitText),
                    NotesText = RecipeWriteValidator.CleanOptional(itemRequest.NotesText)
                });
            }
            recipe.Steps.Add(step);
        }
    }

    private static IReadOnlyList<RecipeWriteTagRequest> NormalizeTags(
        IReadOnlyList<RecipeWriteTagRequest>? tags)
    {
        return (tags ?? [])
            .Select((tag, index) => (Tag: tag, index))
            .Where(entry => !string.IsNullOrWhiteSpace(entry.Tag.Text))
            .OrderBy(entry => entry.Tag.Position)
            .ThenBy(entry => entry.index)
            .Select((entry, position) => new RecipeWriteTagRequest(
                position,
                entry.Tag.Text.Trim()))
            .ToArray();
    }

    private static IReadOnlyList<RecipeWriteStepRequest> NormalizeSteps(
        IReadOnlyList<RecipeWriteStepRequest>? steps)
    {
        var normalizedSteps = (steps ?? [])
            .Select((step, index) => (Step: step, index))
            .OrderBy(entry => entry.Step.Position)
            .ThenBy(entry => entry.index)
            .Select((entry, stepPosition) =>
            {
                var normalizedItems = (entry.Step.Items ?? [])
                    .Select((item, itemIndex) => (Item: item, itemIndex))
                    .Where(entryItem =>
                    {
                        var item = entryItem.Item;
                        if (item.Kind == RecipeReadItemKind.Ingredient)
                        {
                            return item.IngredientId is not null;
                        }
                        var text = RecipeWriteValidator.CleanOptional(item.Text);
                        var quantity = RecipeWriteValidator.CleanOptional(item.QuantityText);
                        var unit = RecipeWriteValidator.CleanOptional(item.UnitText);
                        var notes = RecipeWriteValidator.CleanOptional(item.NotesText);
                        return text is not null || quantity is not null
                            || unit is not null || notes is not null;
                    })
                    .OrderBy(itemEntry => itemEntry.Item.Position)
                    .ThenBy(itemEntry => itemEntry.itemIndex)
                    .Select((itemEntry, itemPosition) =>
                    {
                        var item = itemEntry.Item;
                        return new RecipeWriteStepItemRequest(
                            item.Id,
                            itemPosition,
                            item.Kind,
                            item.Kind == RecipeReadItemKind.Ingredient ? item.IngredientId : null,
                            RecipeWriteValidator.CleanOptional(item.Text) ?? string.Empty,
                            RecipeWriteValidator.CleanOptional(item.QuantityText),
                            RecipeWriteValidator.CleanOptional(item.UnitText),
                            RecipeWriteValidator.CleanOptional(item.NotesText));
                    })
                    .ToArray();
                return new RecipeWriteStepRequest(
                    entry.Step.Id,
                    stepPosition,
                    entry.Step.Instructions?.Trim() ?? string.Empty,
                    normalizedItems);
            })
            .ToArray();
        return normalizedSteps;
    }

    private static bool HasContentChanges(
        Recipe recipe,
        string name,
        string? sourceText,
        string? sourceUrl,
        string? servings,
        string? prep,
        string? cook,
        IReadOnlyList<RecipeWriteTagRequest> tags,
        IReadOnlyList<RecipeWriteStepRequest> steps)
    {
        if (recipe.Name != name
            || recipe.SourceText != sourceText
            || recipe.SourceUrl != sourceUrl
            || recipe.ServingsText != servings
            || recipe.PrepTimeText != prep
            || recipe.CookTimeText != cook)
        {
            return true;
        }
        var existingTags = recipe.Tags
            .OrderBy(tag => tag.Position)
            .Select(tag => tag.Text.Trim())
            .ToArray();
        if (!existingTags.SequenceEqual(tags.Select(tag => tag.Text)))
        {
            return true;
        }
        var existingSteps = recipe.Steps
            .OrderBy(step => step.Position)
            .Select(step => new
            {
                Instructions = step.Instructions.Trim(),
                Items = step.Items.OrderBy(item => item.Position).Select(item => new
                {
                    item.Kind,
                    item.IngredientId,
                    Text = item.Text.Trim(),
                    Quantity = item.QuantityText?.Trim(),
                    Unit = item.UnitText?.Trim(),
                    Notes = item.NotesText?.Trim()
                }).ToArray()
            })
            .ToArray();
        if (existingSteps.Length != steps.Count)
        {
            return true;
        }
        for (var stepIndex = 0; stepIndex < steps.Count; stepIndex++)
        {
            var existing = existingSteps[stepIndex];
            var desired = steps[stepIndex];
            if (existing.Instructions != desired.Instructions.Trim())
            {
                return true;
            }
            if (existing.Items.Length != desired.Items.Count)
            {
                return true;
            }
            for (var itemIndex = 0; itemIndex < desired.Items.Count; itemIndex++)
            {
                var oldItem = existing.Items[itemIndex];
                var newItem = desired.Items[itemIndex];
                var kind = ToPersistenceKind(newItem.Kind);
                if (oldItem.Kind != kind
                    || oldItem.IngredientId != newItem.IngredientId
                    || oldItem.Quantity != RecipeWriteValidator.CleanOptional(newItem.QuantityText)
                    || oldItem.Unit != RecipeWriteValidator.CleanOptional(newItem.UnitText)
                    || oldItem.Notes != RecipeWriteValidator.CleanOptional(newItem.NotesText)
                    || (kind != RecipeStepItemKind.Ingredient
                        && oldItem.Text != RecipeWriteValidator.CleanOptional(newItem.Text)))
                {
                    return true;
                }
            }
        }
        return false;
    }

    private static bool ValidateChildIdentity(
        Recipe recipe,
        IReadOnlyList<RecipeWriteStepRequest>? steps)
    {
        var existingStepIds = recipe.Steps.Select(step => step.Id).ToHashSet();
        var existingItemIds = recipe.Steps
            .SelectMany(step => step.Items)
            .Select(item => item.Id)
            .ToHashSet();
        var submittedStepIds = new HashSet<Guid>();
        var submittedItemIds = new HashSet<Guid>();
        foreach (var step in steps ?? [])
        {
            if (step.Id.HasValue && !existingStepIds.Contains(step.Id.Value))
            {
                return false;
            }
            if (step.Id.HasValue && !submittedStepIds.Add(step.Id.Value))
            {
                return false;
            }
            foreach (var item in step.Items)
            {
                if (item.Id.HasValue && !existingItemIds.Contains(item.Id.Value))
                {
                    return false;
                }
                if (item.Id.HasValue && !submittedItemIds.Add(item.Id.Value))
                {
                    return false;
                }
            }
        }
        return true;
    }

    private static async Task ReconcileAggregateAsync(
        AppDbContext database,
        Recipe recipe,
        IReadOnlyList<RecipeWriteTagRequest> tags,
        IReadOnlyList<RecipeWriteStepRequest> steps,
        CancellationToken cancellationToken)
    {
        var desiredStepIds = steps
            .Where(step => step.Id.HasValue)
            .Select(step => step.Id!.Value)
            .ToHashSet();
        var removedSteps = recipe.Steps
            .Where(step => !desiredStepIds.Contains(step.Id))
            .ToArray();
        foreach (var removedStep in removedSteps)
        {
            database.RecipeSteps.Remove(removedStep);
        }
        var desiredItemIds = steps
            .SelectMany(step => step.Items)
            .Where(item => item.Id.HasValue)
            .Select(item => item.Id!.Value)
            .ToHashSet();
        foreach (var step in recipe.Steps)
        {
            foreach (var item in step.Items.Where(item => !desiredItemIds.Contains(item.Id)).ToArray())
            {
                database.RecipeStepItems.Remove(item);
            }
        }
        database.RecipeTags.RemoveRange(recipe.Tags);
        await database.SaveChangesAsync(cancellationToken);

        var stepEntities = new Dictionary<Guid, RecipeStep>();
        foreach (var existingStep in recipe.Steps)
        {
            stepEntities[existingStep.Id] = existingStep;
        }
        var stepsInOrder = new List<RecipeStep>(steps.Count);
        for (var index = 0; index < steps.Count; index++)
        {
            var request = steps[index];
            RecipeStep step;
            if (request.Id.HasValue)
            {
                step = stepEntities[request.Id.Value];
            }
            else
            {
                step = new RecipeStep
                {
                    Id = Guid.CreateVersion7(),
                    RecipeId = recipe.Id,
                    OwnerUserId = recipe.OwnerUserId,
                    Instructions = string.Empty
                };
                recipe.Steps.Add(step);
            }
            step.Position = 100000 + index;
            step.Instructions = request.Instructions;
            stepEntities[step.Id] = step;
            stepsInOrder.Add(step);
        }
        await database.SaveChangesAsync(cancellationToken);

        var itemEntities = new Dictionary<Guid, RecipeStepItem>();
        foreach (var existingStep in recipe.Steps)
        {
            foreach (var item in existingStep.Items)
            {
                itemEntities[item.Id] = item;
            }
        }
        var itemsInOrder = new List<List<RecipeStepItem>>(steps.Count);
        for (var stepIndex = 0; stepIndex < steps.Count; stepIndex++)
        {
            var stepRequest = steps[stepIndex];
            var step = stepsInOrder[stepIndex];
            var itemsForStep = new List<RecipeStepItem>(stepRequest.Items.Count);
            for (var itemIndex = 0; itemIndex < stepRequest.Items.Count; itemIndex++)
            {
                var itemRequest = stepRequest.Items[itemIndex];
                RecipeStepItem item;
                if (itemRequest.Id.HasValue)
                {
                    item = itemEntities[itemRequest.Id.Value];
                }
                else
                {
                    item = new RecipeStepItem
                    {
                        Id = Guid.CreateVersion7(),
                        RecipeStepId = step.Id,
                        OwnerUserId = recipe.OwnerUserId,
                        Text = string.Empty
                    };
                    step.Items.Add(item);
                }
                item.RecipeStepId = step.Id;
                item.OwnerUserId = recipe.OwnerUserId;
                item.Position = 100000 + itemIndex;
                item.Kind = ToPersistenceKind(itemRequest.Kind);
                item.IngredientId = item.Kind == RecipeStepItemKind.Ingredient
                    ? itemRequest.IngredientId
                    : null;
                item.Text = itemRequest.Text;
                item.QuantityText = itemRequest.QuantityText;
                item.UnitText = itemRequest.UnitText;
                item.NotesText = itemRequest.NotesText;
                itemEntities[item.Id] = item;
                itemsForStep.Add(item);
            }
            itemsInOrder.Add(itemsForStep);
        }
        await database.SaveChangesAsync(cancellationToken);

        for (var stepIndex = 0; stepIndex < steps.Count; stepIndex++)
        {
            var stepRequest = steps[stepIndex];
            var step = stepsInOrder[stepIndex];
            step.Position = stepIndex;
            for (var itemIndex = 0; itemIndex < stepRequest.Items.Count; itemIndex++)
            {
                var item = itemsInOrder[stepIndex][itemIndex];
                item.Position = itemIndex;
            }
        }
        foreach (var tag in tags)
        {
            recipe.Tags.Add(new RecipeTag
            {
                Id = Guid.CreateVersion7(),
                RecipeId = recipe.Id,
                Position = tag.Position,
                Text = tag.Text
            });
        }
        await database.SaveChangesAsync(cancellationToken);
    }

    private static RecipeStepItemKind ToPersistenceKind(RecipeReadItemKind kind) =>
        kind switch
        {
            RecipeReadItemKind.Ingredient => RecipeStepItemKind.Ingredient,
            RecipeReadItemKind.Heading => RecipeStepItemKind.Heading,
            RecipeReadItemKind.Note => RecipeStepItemKind.Note,
            _ => throw new ArgumentOutOfRangeException(nameof(kind))
        };

    private static RecipeEditResponse ToEditResponse(Recipe recipe) =>
        new(
            recipe.Id,
            recipe.Name,
            recipe.SourceText,
            recipe.SourceUrl,
            recipe.ServingsText,
            recipe.PrepTimeText,
            recipe.CookTimeText,
            recipe.DateAddedAtUtc,
            recipe.IsArchived,
            recipe.Image is not null,
            recipe.Version,
            recipe.Tags
                .OrderBy(tag => tag.Position)
                .Select(tag => new RecipeEditTagResponse(tag.Position, tag.Text))
                .ToArray(),
            recipe.Steps
                .OrderBy(step => step.Position)
                .Select(step => new RecipeEditStepResponse(
                    step.Id,
                    step.Position,
                    step.Instructions,
                    step.Items
                        .OrderBy(item => item.Position)
                        .Select(item => new RecipeEditStepItemResponse(
                            item.Id,
                            item.Position,
                            ToReadKind(item.Kind),
                            item.IngredientId,
                            item.Text,
                            item.QuantityText,
                            item.UnitText,
                            item.NotesText))
                        .ToArray()))
                .ToArray());

    private static RecipeReadItemKind ToReadKind(RecipeStepItemKind kind) =>
        kind switch
        {
            RecipeStepItemKind.Ingredient => RecipeReadItemKind.Ingredient,
            RecipeStepItemKind.Heading => RecipeReadItemKind.Heading,
            RecipeStepItemKind.Note => RecipeReadItemKind.Note,
            _ => throw new InvalidOperationException($"Unknown recipe step item kind: {kind}.")
        };

    private static RecipeWriteOutcome Invalid(
        Dictionary<string, string[]> errors) =>
        new(null, StatusCodes.Status400BadRequest, Errors: errors);

    private static RecipeWriteOutcome Conflict(string detail) =>
        new(null, StatusCodes.Status409Conflict, "Recipe conflict", detail);
}
