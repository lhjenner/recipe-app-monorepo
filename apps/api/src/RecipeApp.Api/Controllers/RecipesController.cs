using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RecipeApp.Api.Recipes;

namespace RecipeApp.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/recipes")]
public sealed class RecipesController(
    IRecipeReadService recipes,
    IRecipeNutritionSettingsService nutritionSettings) : ControllerBase
{
    [HttpGet]
    [EndpointSummary("List recipes")]
    [EndpointDescription("Returns a page of the authenticated user's active recipes, with name search.")]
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
}
