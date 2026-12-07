using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RecipeApp.Api.Diary;

namespace RecipeApp.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/diary-meals")]
public sealed class DiaryMealsController(IDiaryService diary) : ControllerBase
{
    /// <summary>Updates a recorded meal atomically, retaining snapshots for unchanged entries.</summary>
    [HttpPut("{id:guid}")]
    [ProducesResponseType<DiaryMealResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(
        Guid id,
        UpdateDiaryMealRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status, errors) = await diary.UpdateMealAsync(id, request, cancellationToken);
        if (status == StatusCodes.Status400BadRequest)
        {
            foreach (var error in errors!)
                foreach (var message in error.Value)
                    ModelState.AddModelError(error.Key, message);
            return ValidationProblem(ModelState);
        }
        if (status == StatusCodes.Status404NotFound)
            return NotFound();
        if (status == StatusCodes.Status409Conflict)
            return Problem(statusCode: status, title: "Meal could not be updated.",
                detail: errors is null
                    ? "This meal changed. Close and reopen it before saving."
                    : string.Join(" ", errors.Values.SelectMany(messages => messages)));
        return Ok(result);
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        var (success, status) = await diary.DeleteMealAsync(id, cancellationToken);
        return success && status == StatusCodes.Status204NoContent
            ? NoContent()
            : StatusCode(status);
    }

    [HttpPost("{id:guid}/entries")]
    [ProducesResponseType<DiaryEntryResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> AddEntry(
        Guid id,
        DiaryEntryWriteRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status, errors) = await diary.AddEntryAsync(id, request, cancellationToken);
        if (status == StatusCodes.Status400BadRequest)
        {
            foreach (var error in errors!)
                foreach (var message in error.Value)
                    ModelState.AddModelError(error.Key, message);
            return ValidationProblem(ModelState);
        }
        if (status == StatusCodes.Status404NotFound)
            return NotFound();
        if (status == StatusCodes.Status409Conflict)
            return errors is null ? Conflict() : Conflict(errors);
        return Created($"/api/diary-entries/{result!.Id}", result);
    }
}
