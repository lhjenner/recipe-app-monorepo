using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using RecipeApp.Api.Images;

namespace RecipeApp.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/recipes/{id:guid}/image")]
public sealed class RecipeImagesController(IRecipeImageReadService images) : ControllerBase
{
    /// <summary>Returns the current owner's active recipe image from private storage.</summary>
    [HttpGet]
    [ProducesResponseType(typeof(FileContentResult), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status304NotModified)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> Get(Guid id, CancellationToken cancellationToken)
    {
        var image = await images.GetAsync(id, cancellationToken);
        if (image is null) return NotFound();

        Response.Headers.CacheControl = "private, no-cache";
        Response.Headers.XContentTypeOptions = "nosniff";
        return new FileContentResult(image.Bytes, image.ContentType)
        {
            EntityTag = new EntityTagHeaderValue($"\"{image.Sha256}\"")
        };
    }

    [HttpPost]
    [HttpPut]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(16 * 1024 * 1024)]
    [ProducesResponseType<RecipeImageWriteResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> Upload(
        Guid id,
        [FromForm] uint version,
        [FromForm] IFormFile file,
        [FromServices] IRecipeImageWriteService imageWrites,
        CancellationToken cancellationToken)
    {
        var outcome = await imageWrites.UploadAsync(id, version, file, cancellationToken);
        return ToActionResult(outcome);
    }

    [HttpDelete]
    [ProducesResponseType<RecipeImageWriteResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> Delete(
        Guid id,
        [FromBody] UpdateRecipeImageRequest request,
        [FromServices] IRecipeImageWriteService imageWrites,
        CancellationToken cancellationToken)
    {
        var outcome = await imageWrites.DeleteAsync(id, request.Version, cancellationToken);
        return ToActionResult(outcome);
    }

    private IActionResult ToActionResult(RecipeImageWriteOutcome outcome)
    {
        if (outcome.StatusCode == StatusCodes.Status404NotFound)
        {
            return NotFound();
        }
        if (outcome.StatusCode == StatusCodes.Status409Conflict
            || outcome.StatusCode == StatusCodes.Status400BadRequest)
        {
            return StatusCode(outcome.StatusCode, new ProblemDetails
            {
                Status = outcome.StatusCode,
                Title = outcome.Title,
                Detail = outcome.Detail
            });
        }
        return Ok(outcome.Response);
    }
}
