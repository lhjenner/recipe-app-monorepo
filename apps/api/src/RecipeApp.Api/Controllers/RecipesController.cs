using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Text.Json;
using RecipeApp.Api.Images;
using RecipeApp.Api.Recipes;

namespace RecipeApp.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/recipes")]
public sealed class RecipesController(
    IRecipeReadService recipes,
    IRecipeWriteService recipeWrites,
    IRecipeNutritionSettingsService nutritionSettings) : ControllerBase
{
    [HttpGet]
    [EndpointSummary("List recipes")]
    [EndpointDescription("Returns a page of the authenticated user's active recipes, filtered by name, ingredient, or tag.")]
    [ProducesResponseType<RecipeListResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<RecipeListResponse>> GetList(
        [FromQuery] RecipeListQuery query,
        CancellationToken cancellationToken)
    {
        var response = await recipes.GetListAsync(query, cancellationToken);
        if (response is not null)
        {
            return Ok(response);
        }

        ModelState.AddModelError(
            nameof(query.Page),
            "Page must not exceed the last page of results.");
        return ValidationProblem(ModelState);
    }

    [HttpGet("archived")]
    [EndpointSummary("List archived recipes")]
    [ProducesResponseType<RecipeListResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<RecipeListResponse>> GetArchived(
        CancellationToken cancellationToken)
    {
        var response = await recipes.GetArchivedListAsync(cancellationToken);
        return Ok(response);
    }

    [HttpGet("filter-options")]
    [EndpointSummary("Get recipe filter options")]
    [ProducesResponseType<RecipeFilterOptionsResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<RecipeFilterOptionsResponse>> GetFilterOptions(
        CancellationToken cancellationToken)
    {
        var response = await recipes.GetFilterOptionsAsync(cancellationToken);
        return Ok(response);
    }

    [HttpGet("{id:guid}")]
    [EndpointSummary("Get recipe details")]
    [EndpointDescription("Returns ordered details only when the recipe is active and belongs to the authenticated user.")]
    [ProducesResponseType<RecipeDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RecipeDetailResponse>> GetById(
        Guid id,
        CancellationToken cancellationToken)
    {
        var response = await recipes.GetByIdAsync(id, cancellationToken);
        return response is null ? NotFound() : Ok(response);
    }

    [HttpGet("{id:guid}/edit")]
    [EndpointSummary("Get recipe authoring data")]
    [EndpointDescription("Returns editable Recipe fields, stable child IDs, and the concurrency version.")]
    [ProducesResponseType<RecipeEditResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RecipeEditResponse>> GetEdit(
        Guid id,
        CancellationToken cancellationToken)
    {
        var response = await recipeWrites.GetEditAsync(id, cancellationToken);
        return response is null ? NotFound() : Ok(response);
    }

    [HttpGet("authoring-options")]
    [EndpointSummary("Get Recipe authoring options")]
    [ProducesResponseType<RecipeAuthoringOptionsResponse>(StatusCodes.Status200OK)]
    public async Task<ActionResult<RecipeAuthoringOptionsResponse>> GetAuthoringOptions(
        CancellationToken cancellationToken)
    {
        var response = await recipeWrites.GetAuthoringOptionsAsync(cancellationToken);
        return Ok(response);
    }

    [HttpPost]
    [EndpointSummary("Create a recipe")]
    [ProducesResponseType<RecipeEditResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<RecipeEditResponse>> Create(
        RecipeCreateRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await recipeWrites.CreateAsync(request, cancellationToken);
        return ToWriteActionResult(outcome, null);
    }

    [HttpPut("{id:guid}")]
    [EndpointSummary("Update a recipe")]
    [ProducesResponseType<RecipeEditResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RecipeEditResponse>> Update(
        Guid id,
        RecipeUpdateRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await recipeWrites.UpdateAsync(id, request, cancellationToken);
        return ToWriteActionResult(outcome, id);
    }

    [HttpPost("with-photo")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(16 * 1024 * 1024)]
    [ProducesResponseType<RecipeEditResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<RecipeEditResponse>> CreateWithPhoto(
        [FromForm] RecipePhotoFormRequest form,
        [FromServices] IRecipePhotoAuthoringService photoWrites,
        CancellationToken cancellationToken)
    {
        if (form.PhotoAction != "replace" || form.File is null)
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Invalid recipe photo request",
                Detail = "A new recipe requires a photo action of replace and an image file."
            });
        try
        {
            var request = JsonSerializer.Deserialize<RecipeCreateRequest>(
                form.Recipe, new JsonSerializerOptions(JsonSerializerDefaults.Web));
            if (request is null) throw new JsonException("Recipe request is empty.");
            return ToWriteActionResult(
                await photoWrites.CreateAsync(request, form.File, cancellationToken), null);
        }
        catch (JsonException)
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Invalid recipe request",
                Detail = "The recipe form data could not be read."
            });
        }
    }

    [HttpPut("{id:guid}/with-photo")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(16 * 1024 * 1024)]
    [ProducesResponseType<RecipeEditResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RecipeEditResponse>> UpdateWithPhoto(
        Guid id,
        [FromForm] RecipePhotoFormRequest form,
        [FromServices] IRecipePhotoAuthoringService photoWrites,
        CancellationToken cancellationToken)
    {
        if (form.PhotoAction is not ("replace" or "remove")
            || (form.PhotoAction == "replace") != (form.File is not null))
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Invalid recipe photo request",
                Detail = "Choose replace with an image file, or remove without a file."
            });
        try
        {
            var request = JsonSerializer.Deserialize<RecipeUpdateRequest>(
                form.Recipe, new JsonSerializerOptions(JsonSerializerDefaults.Web));
            if (request is null) throw new JsonException("Recipe request is empty.");
            return ToWriteActionResult(
                await photoWrites.UpdateAsync(id, request, form.File, cancellationToken), id);
        }
        catch (JsonException)
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Invalid recipe request",
                Detail = "The recipe form data could not be read."
            });
        }
    }

    [HttpPut("{id:guid}/favourite")]
    [EndpointSummary("Update recipe favourite state")]
    [EndpointDescription("Updates an active owned recipe using its current concurrency version.")]
    [ProducesResponseType<RecipeFavouriteResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RecipeFavouriteResponse>> UpdateFavourite(
        Guid id,
        UpdateRecipeFavouriteRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await recipeWrites.UpdateFavouriteAsync(id, request, cancellationToken);
        if (outcome.StatusCode == StatusCodes.Status404NotFound)
        {
            return NotFound();
        }
        if (outcome.StatusCode == StatusCodes.Status409Conflict)
        {
            return Conflict(new ProblemDetails
            {
                Status = StatusCodes.Status409Conflict,
                Title = outcome.Title,
                Detail = outcome.Detail
            });
        }
        return Ok(outcome.Response);
    }

    [HttpPut("{id:guid}/archive")]
    [EndpointSummary("Archive a recipe")]
    [ProducesResponseType<RecipeArchiveResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RecipeArchiveResponse>> Archive(
        Guid id,
        UpdateRecipeArchiveRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await recipeWrites.ArchiveAsync(id, request, cancellationToken);
        return ToArchiveActionResult(outcome);
    }

    [HttpPut("{id:guid}/restore")]
    [EndpointSummary("Restore an archived recipe")]
    [ProducesResponseType<RecipeArchiveResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RecipeArchiveResponse>> Restore(
        Guid id,
        UpdateRecipeArchiveRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await recipeWrites.RestoreAsync(id, request, cancellationToken);
        return ToArchiveActionResult(outcome);
    }

    [HttpGet("{id:guid}/nutrition-settings")]
    [EndpointSummary("Get Recipe nutrition settings")]
    [ProducesResponseType<RecipeNutritionSettingsResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RecipeNutritionSettingsResponse>> GetNutritionSettings(
        Guid id,
        CancellationToken cancellationToken)
    {
        var response = await nutritionSettings.GetAsync(id, cancellationToken);
        return response is null ? NotFound() : Ok(response);
    }

    [HttpPut("{id:guid}/nutrition-settings")]
    [EndpointSummary("Update Recipe nutrition settings")]
    [ProducesResponseType<RecipeNutritionSettingsResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RecipeNutritionSettingsResponse>> UpdateNutritionSettings(
        Guid id,
        UpdateRecipeNutritionSettingsRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await nutritionSettings.UpdateAsync(id, request, cancellationToken);
        if (outcome.StatusCode == StatusCodes.Status404NotFound)
        {
            return NotFound();
        }
        if (outcome.StatusCode == StatusCodes.Status409Conflict)
        {
            return Conflict(new ProblemDetails
            {
                Title = "Recipe nutrition settings conflict",
                Detail = "The Recipe source or settings changed. Reload the current values before saving.",
                Status = StatusCodes.Status409Conflict
            });
        }
        if (outcome.StatusCode == StatusCodes.Status400BadRequest)
        {
            foreach (var error in outcome.Errors!)
            {
                foreach (var message in error.Value)
                {
                    ModelState.AddModelError(error.Key, message);
                }
            }
            return ValidationProblem(ModelState);
        }

        return Ok(outcome.Response);
    }

    private ActionResult<RecipeEditResponse> ToWriteActionResult(
        RecipeWriteOutcome outcome,
        Guid? id)
    {
        if (outcome.Errors is not null)
        {
            return BadRequest(new ValidationProblemDetails(outcome.Errors));
        }
        if (outcome.StatusCode == StatusCodes.Status404NotFound)
        {
            return NotFound();
        }
        if (outcome.StatusCode == StatusCodes.Status409Conflict)
        {
            return new ObjectResult(new ProblemDetails
            {
                Status = StatusCodes.Status409Conflict,
                Title = outcome.Title,
                Detail = outcome.Detail
            })
            {
                StatusCode = StatusCodes.Status409Conflict
            };
        }
        if (outcome.StatusCode == StatusCodes.Status201Created)
        {
            return CreatedAtAction(
                nameof(GetEdit),
                new { id = outcome.Recipe!.Id },
                outcome.Recipe);
        }
        return Ok(outcome.Recipe);
    }

    private ActionResult<RecipeArchiveResponse> ToArchiveActionResult(
        RecipeArchiveOutcome outcome)
    {
        if (outcome.StatusCode == StatusCodes.Status404NotFound)
        {
            return NotFound();
        }
        if (outcome.StatusCode == StatusCodes.Status409Conflict)
        {
            return Conflict(new ProblemDetails
            {
                Status = StatusCodes.Status409Conflict,
                Title = outcome.Title,
                Detail = outcome.Detail
            });
        }
        return Ok(outcome.Response);
    }
}
