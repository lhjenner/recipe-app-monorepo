using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RecipeApp.Api.Diary;

namespace RecipeApp.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/diary-entries")]
public sealed class DiaryEntriesController(IDiaryService diary) : ControllerBase
{
    [HttpPut("{id:guid}")]
    [ProducesResponseType<DiaryEntryResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Update(
        Guid id,
        [FromBody] DiaryEntryWriteRequest request,
        [FromHeader(Name = "X-Expected-Version")] uint? headerVersion,
        CancellationToken cancellationToken)
    {
        var version = request.Version ?? headerVersion;
        var (result, status, errors) = await diary.UpdateEntryAsync(id, request, version, cancellationToken);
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
            return Conflict();
        return Ok(result);
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken cancellationToken)
    {
        var (success, status) = await diary.DeleteEntryAsync(id, cancellationToken);
        return success && status == StatusCodes.Status204NoContent
            ? NoContent()
            : StatusCode(status);
    }
}
