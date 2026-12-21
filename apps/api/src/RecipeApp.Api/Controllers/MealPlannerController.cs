using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RecipeApp.Api.MealPlanner;

namespace RecipeApp.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/meal-planner")]
public sealed class MealPlannerController(IMealPlannerService planner) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<MealPlannerRangeResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> GetRange(
        [FromQuery] DateOnly from,
        [FromQuery] DateOnly to,
        CancellationToken cancellationToken)
    {
        if (from > to)
        {
            ModelState.AddModelError("from", "The start date must be on or before the end date.");
            return ValidationProblem(ModelState);
        }
        return Ok(await planner.GetRangeAsync(from, to, cancellationToken));
    }
    [HttpGet("preference")]
    [ProducesResponseType<MealPlannerPreferenceResponse>(StatusCodes.Status200OK)]
    public async Task<IActionResult> GetPreference(CancellationToken cancellationToken) =>
        Ok(await planner.GetPreferenceAsync(cancellationToken));

    [HttpPut("preference")]
    [ProducesResponseType<MealPlannerPreferenceResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdatePreference(
        UpdateMealPlannerPreferenceRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.UpdatePreferenceAsync(request, cancellationToken);
        return status == StatusCodes.Status409Conflict ? Conflict() : Ok(result);
    }

    [HttpPost("days/{date}/recipes")]
    [ProducesResponseType<MealPlanDayResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> AddRecipe(
        DateOnly date,
        AddMealPlanRecipeRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.AddRecipeAsync(date, request, cancellationToken);
        return WriteDayStatus(result, status);
    }

    [HttpDelete("days/{date}/recipes")]
    [ProducesResponseType<MealPlanDayResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> RemoveRecipe(
        DateOnly date,
        RemoveMealPlanRecipeRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.RemoveRecipeAsync(date, request, cancellationToken);
        return WriteDayStatus(result, status);
    }

    [HttpPut("days/{date}/note")]
    [ProducesResponseType<MealPlanDayResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> UpdateNote(
        DateOnly date,
        UpdateMealPlanNoteRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.UpdateNoteAsync(date, request, cancellationToken);
        return WriteDayStatus(result, status);
    }

    [HttpDelete("days/{date}/note")]
    [ProducesResponseType<MealPlanDayResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> ClearNote(
        DateOnly date,
        [FromQuery] uint? expectedVersion,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.UpdateNoteAsync(
            date,
            new UpdateMealPlanNoteRequest(null, expectedVersion),
            cancellationToken);
        return WriteDayStatus(result, status);
    }

    [HttpPost("swaps/days")]
    [ProducesResponseType<MealPlannerRangeResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> SwapDays(
        SwapMealPlanDaysRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.SwapDaysAsync(request, cancellationToken);
        return status == StatusCodes.Status409Conflict
            ? Problem(statusCode: status, detail: "The planner changed in another session. Refresh and try again.")
            : Ok(result);
    }

    [HttpPost("swaps/recipes")]
    [ProducesResponseType<MealPlannerRangeResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> SwapRecipes(
        SwapMealPlanRecipesRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.SwapRecipesAsync(request, cancellationToken);
        if (status == StatusCodes.Status404NotFound) return NotFound();
        return status == StatusCodes.Status409Conflict
            ? Problem(statusCode: status, detail: "The planner changed in another session. Refresh and try again.")
            : Ok(result);
    }

    [HttpPost("moves/recipes")]
    [ProducesResponseType<MealPlannerRangeResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> MoveRecipe(
        MoveMealPlanRecipeRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.MoveRecipeAsync(request, cancellationToken);
        if (status == StatusCodes.Status404NotFound) return NotFound();
        return status == StatusCodes.Status409Conflict
            ? Problem(statusCode: status, detail: "The planner changed in another session. Refresh and try again.")
            : Ok(result);
    }

    [HttpPost("swaps/notes")]
    [ProducesResponseType<MealPlannerRangeResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> SwapNotes(
        SwapMealPlanNotesRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.SwapNotesAsync(request, cancellationToken);
        return status == StatusCodes.Status409Conflict
            ? Problem(statusCode: status, detail: "The planner changed in another session. Refresh and try again.")
            : Ok(result);
    }

    [HttpPost("clear")]
    [ProducesResponseType<MealPlannerRangeResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> ClearWeek(
        ClearMealPlannerWeekRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status, error) = await planner.ClearWeekAsync(request, cancellationToken);
        if (status == StatusCodes.Status400BadRequest)
        {
            ModelState.AddModelError("start", error ?? "The clear range is invalid.");
            return ValidationProblem(ModelState);
        }
        return status == StatusCodes.Status409Conflict
            ? Problem(statusCode: status, detail: error)
            : Ok(result);
    }

    [HttpGet("clear-preview")]
    [ProducesResponseType<MealPlannerClearPreviewResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> GetClearPreview(
        [FromQuery] DateOnly start,
        [FromQuery] DateOnly end,
        CancellationToken cancellationToken)
    {
        var (result, status) = await planner.GetClearPreviewAsync(start, end, cancellationToken);
        if (status == StatusCodes.Status400BadRequest)
        {
            ModelState.AddModelError("start", "The clear preview range must contain exactly seven consecutive dates.");
            return ValidationProblem(ModelState);
        }
        return Ok(result);
    }

    private IActionResult WriteDayStatus(MealPlanDayResponse? result, int status)
    {
        if (status == StatusCodes.Status404NotFound) return NotFound();
        if (status == StatusCodes.Status409Conflict) return Conflict();
        return Ok(result);
    }
}
