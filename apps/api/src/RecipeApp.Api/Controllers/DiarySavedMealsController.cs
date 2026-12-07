using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RecipeApp.Api.Diary;

namespace RecipeApp.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/diary-saved-meals")]
public sealed class DiarySavedMealsController(IDiaryService diary) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<IReadOnlyList<SavedMealResponse>>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List(CancellationToken cancellationToken)
    {
        var (result, _) = await diary.ListSavedMealsAsync(cancellationToken);
        return Ok(result);
    }

    [HttpPost]
    [ProducesResponseType<SavedMealResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(
        SavedMealWriteRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status, errors) = await diary.CreateSavedMealAsync(request, cancellationToken);
        return WriteStatus(result, status, errors);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType<SavedMealResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(
        Guid id,
        SavedMealWriteRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status, errors) = await diary.UpdateSavedMealAsync(id, request, cancellationToken);
        return WriteStatus(result, status, errors);
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(Guid id, [FromQuery] uint? version, CancellationToken cancellationToken)
    {
        var (success, status) = await diary.DeleteSavedMealAsync(id, version, cancellationToken);
        if (status == StatusCodes.Status409Conflict)
            return SavedMealConflict();
        return success ? NoContent() : StatusCode(status);
    }

    private IActionResult WriteStatus(
        SavedMealResponse? result,
        int status,
        Dictionary<string, string[]>? errors)
    {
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
            return errors is null ? SavedMealConflict() : Conflict(new ValidationProblemDetails(errors)
            {
                Status = status,
                Title = "Saved meal conflict"
            });
        if (status == StatusCodes.Status201Created)
            return Created($"/api/diary-saved-meals/{result!.Id}", result);
        return Ok(result);
    }

    private ObjectResult SavedMealConflict() =>
        Problem(statusCode: StatusCodes.Status409Conflict, title: "Saved meal conflict",
            detail: "The saved meal changed or its version is missing. Close and reopen it before retrying.");
}
