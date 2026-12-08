using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RecipeApp.Api.Diary;

namespace RecipeApp.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/diary-profiles")]
public sealed class DiaryProfilesController(
    IDiaryService diary,
    IDiaryWeightService weights,
    IDiaryGraphService graphs) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<DiaryProfileListResponse>(StatusCodes.Status200OK)]
    public async Task<IActionResult> List(
        [FromQuery] bool includeArchived,
        CancellationToken cancellationToken)
    {
        var (result, _) = await diary.ListAsync(includeArchived, cancellationToken);
        return Ok(result);
    }

    [HttpPost]
    [ProducesResponseType<DiaryProfileResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Create(
        CreateDiaryProfileRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status, errors) = await diary.CreateAsync(request, cancellationToken);
        if (status == StatusCodes.Status400BadRequest)
        {
            foreach (var error in errors!)
                foreach (var message in error.Value)
                    ModelState.AddModelError(error.Key, message);
            return ValidationProblem(ModelState);
        }
        if (status == StatusCodes.Status409Conflict)
            return status == StatusCodes.Status409Conflict ? Conflict(errors) : Conflict();
        return Created($"/api/diary-profiles/{result!.Id}", result);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType<DiaryProfileResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Rename(
        Guid id,
        RenameDiaryProfileRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status, errors) = await diary.RenameAsync(id, request, cancellationToken);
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
        return Ok(result);
    }

    [HttpPost("{id:guid}/archive")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Archive(Guid id, CancellationToken cancellationToken)
    {
        var (success, status) = await diary.ArchiveAsync(id, cancellationToken);
        return status == StatusCodes.Status204NoContent && success
            ? NoContent()
            : StatusCode(status);
    }

    [HttpPost("{id:guid}/restore")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Restore(Guid id, CancellationToken cancellationToken)
    {
        var (success, status) = await diary.RestoreAsync(id, cancellationToken);
        return status == StatusCodes.Status204NoContent && success
            ? NoContent()
            : StatusCode(status);
    }

    [HttpGet("{id:guid}/days/{date}")]
    [ProducesResponseType<DiaryDayResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetDay(
        Guid id,
        DateOnly date,
        CancellationToken cancellationToken)
    {
        var result = await diary.GetDayAsync(id, date, cancellationToken);
        return result is null ? NotFound() : Ok(result);
    }

    [HttpGet("{id:guid}/graphs")]
    [ProducesResponseType<DiaryGraphResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetGraph(
        Guid id,
        [FromQuery] string mode,
        [FromQuery] DateOnly from,
        [FromQuery] DateOnly to,
        CancellationToken cancellationToken)
    {
        if (mode is not ("weight" or "energy"))
            ModelState.AddModelError("mode", "Mode must be weight or energy.");
        if (from > to)
            ModelState.AddModelError("from", "Start date must be on or before end date.");
        if (!ModelState.IsValid)
            return ValidationProblem(ModelState);

        var result = await graphs.GetGraphAsync(id, mode, from, to, cancellationToken);
        return result is null ? NotFound() : Ok(result);
    }

    [HttpPost("{id:guid}/meals")]
    [ProducesResponseType<DiaryMealResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateMeal(
        Guid id,
        CreateDiaryMealRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status, errors) = await diary.CreateMealAsync(id, request, cancellationToken);
        return WriteMealStatus(result, status, errors);
    }

    [HttpPut("{id:guid}/weights/{date}")]
    [ProducesResponseType<DiaryWeightResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> SetWeight(
        Guid id,
        DateOnly date,
        UpdateDiaryWeightRequest request,
        CancellationToken cancellationToken)
    {
        var (result, status, errors) = await weights.SetWeightAsync(id, date, request, cancellationToken);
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

    [HttpDelete("{id:guid}/weights/{date}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteWeight(
        Guid id,
        DateOnly date,
        [FromQuery] uint? version,
        CancellationToken cancellationToken)
    {
        var (success, status) = await weights.DeleteWeightAsync(id, date, version, cancellationToken);
        return status == StatusCodes.Status204NoContent && success
            ? NoContent()
            : StatusCode(status);
    }

    private IActionResult WriteMealStatus(
        DiaryMealResponse? result,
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
            return errors is null ? Conflict() : Conflict(errors);
        return status == StatusCodes.Status201Created
            ? Created($"/api/diary-meals/{result!.Id}", result)
            : StatusCode(status, result);
    }
}
