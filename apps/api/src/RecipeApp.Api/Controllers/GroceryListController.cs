using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RecipeApp.Api.Grocery;

namespace RecipeApp.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/grocery-list")]
public sealed class GroceryListController(
    IGroceryReadService groceryReads,
    IGroceryWriteService groceryWrites,
    GroceryRecipePreviewService groceryRecipePreviews,
    GroceryRecipeAdditionService groceryRecipeAdditions,
    GroceryRecipeRemovalService groceryRecipeRemovals,
    GrocerySavedItemService grocerySavedItems,
    GrocerySavedItemCreationService grocerySavedItemCreation,
    GroceryCommonItemPromotionService groceryCommonItemPromotions,
    GroceryPendingItemPromotionService groceryPendingItemPromotions) : ControllerBase
{
    [HttpGet("common-items")]
    [EndpointSummary("Read saved Common grocery items")]
    [ProducesResponseType<IReadOnlyList<GrocerySavedItemResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<GrocerySavedItemResponse>>> GetCommonItems(
        CancellationToken cancellationToken)
    {
        return Ok(await grocerySavedItems.GetCommonItemsAsync(cancellationToken));
    }

    [HttpPost("common-items")]
    [EndpointSummary("Save a Common grocery item")]
    [ProducesResponseType<GrocerySavedItemResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GrocerySavedItemResponse>> CreateCommonItem(
        GrocerySavedItemCreateRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await grocerySavedItemCreation.CreateCommonItemAsync(request, cancellationToken);
        return ToSavedItemResult(outcome);
    }

    [HttpPut("common-items/{id:guid}")]
    [EndpointSummary("Update a Common grocery item quantity")]
    [ProducesResponseType<GrocerySavedItemResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GrocerySavedItemResponse>> UpdateCommonItem(
        Guid id,
        GrocerySavedItemQuantityRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await grocerySavedItems.UpdateCommonItemAsync(id, request, cancellationToken);
        return ToSavedItemResult(outcome);
    }

    [HttpDelete("common-items/{id:guid}")]
    [EndpointSummary("Delete a Common grocery item")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteCommonItem(
        Guid id,
        [FromHeader(Name = "X-Command-Id")] Guid commandId,
        [FromHeader(Name = "X-Expected-Item-Version")] uint expectedItemVersion,
        CancellationToken cancellationToken)
    {
        var outcome = await grocerySavedItems.DeleteCommonItemAsync(
            id,
            commandId,
            expectedItemVersion,
            cancellationToken);
        return ToSavedItemActionResult(outcome);
    }

    [HttpPost("common-items/add")]
    [EndpointSummary("Add selected Common items to the grocery list")]
    [ProducesResponseType<GroceryCommandReceiptResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GroceryCommandReceiptResponse>> AddCommonItems(
        GroceryCommonItemsAddCommand command,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryCommonItemPromotions.AddCommonItemsAsync(command, cancellationToken);
        return ToWriteResult(outcome);
    }

    [HttpGet("pending-items")]
    [EndpointSummary("Read saved Pending grocery items")]
    [ProducesResponseType<IReadOnlyList<GrocerySavedItemResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<GrocerySavedItemResponse>>> GetPendingItems(
        CancellationToken cancellationToken)
    {
        return Ok(await grocerySavedItems.GetPendingItemsAsync(cancellationToken));
    }

    [HttpPost("pending-items")]
    [EndpointSummary("Save a Pending grocery item")]
    [ProducesResponseType<GrocerySavedItemResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GrocerySavedItemResponse>> CreatePendingItem(
        GrocerySavedItemCreateRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await grocerySavedItemCreation.CreatePendingItemAsync(request, cancellationToken);
        return ToSavedItemResult(outcome);
    }

    [HttpPut("pending-items/{id:guid}")]
    [EndpointSummary("Update a Pending grocery item quantity")]
    [ProducesResponseType<GrocerySavedItemResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GrocerySavedItemResponse>> UpdatePendingItem(
        Guid id,
        GrocerySavedItemQuantityRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await grocerySavedItems.UpdatePendingItemAsync(id, request, cancellationToken);
        return ToSavedItemResult(outcome);
    }

    [HttpDelete("pending-items/{id:guid}")]
    [EndpointSummary("Delete a Pending grocery item")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeletePendingItem(
        Guid id,
        [FromHeader(Name = "X-Command-Id")] Guid commandId,
        [FromHeader(Name = "X-Expected-Item-Version")] uint expectedItemVersion,
        CancellationToken cancellationToken)
    {
        var outcome = await grocerySavedItems.DeletePendingItemAsync(
            id,
            commandId,
            expectedItemVersion,
            cancellationToken);
        return ToSavedItemActionResult(outcome);
    }

    [HttpPost("pending-items/add")]
    [EndpointSummary("Promote selected or all Pending items to the grocery list")]
    [ProducesResponseType<GroceryCommandReceiptResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GroceryCommandReceiptResponse>> AddPendingItems(
        GroceryPendingItemsAddCommand command,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryPendingItemPromotions.AddPendingItemsAsync(command, cancellationToken);
        return ToWriteResult(outcome);
    }

    [HttpGet("recipes/{recipeId:guid}/preview")]
    [EndpointSummary("Preview Recipe grocery additions")]
    [EndpointDescription("Reviews eligible Recipe Ingredients and current grocery-list versions without writing.")]
    [ProducesResponseType<GroceryRecipePreviewResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<GroceryRecipePreviewResponse>> PreviewRecipe(
        Guid recipeId,
        CancellationToken cancellationToken)
    {
        var preview = await groceryRecipePreviews.GetPreviewAsync(recipeId, cancellationToken);
        return preview is null ? NotFound() : Ok(preview);
    }

    [HttpPost("recipes/{recipeId:guid}")]
    [EndpointSummary("Add a Recipe to the grocery list")]
    [ProducesResponseType<GroceryCommandReceiptResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GroceryCommandReceiptResponse>> AddRecipe(
        Guid recipeId,
        GroceryRecipeAddCommand command,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryRecipeAdditions.AddRecipeAsync(recipeId, command, cancellationToken);
        return ToWriteResult(outcome);
    }

    [HttpDelete("recipes/{recipeId:guid}/contributions")]
    [EndpointSummary("Remove outstanding requirements from a Recipe")]
    [ProducesResponseType<GroceryCommandReceiptResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GroceryCommandReceiptResponse>> RemoveRecipeContributions(
        Guid recipeId,
        GroceryRecipeRemovalCommand command,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryRecipeRemovals.RemoveRecipeAsync(recipeId, command, cancellationToken);
        return ToWriteResult(outcome);
    }

    [HttpPost("items")]
    [EndpointSummary("Add grocery items")]
    [EndpointDescription("Atomically adds one or more manual items and any explicitly selected Ingredients.")]
    [ProducesResponseType<GroceryCommandReceiptResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GroceryCommandReceiptResponse>> AddItems(
        GroceryManualEntryCommand command,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryWrites.AddManualItemsAsync(command, cancellationToken);
        return ToWriteResult(outcome);
    }

    [HttpPut("items/{id:guid}")]
    [EndpointSummary("Update a grocery item")]
    [ProducesResponseType<GroceryCommandReceiptResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<GroceryCommandReceiptResponse>> UpdateItem(
        Guid id,
        GroceryItemUpdateRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryWrites.UpdateItemAsync(id, request, cancellationToken);
        return ToWriteResult(outcome);
    }

    [HttpDelete("items/{id:guid}")]
    [EndpointSummary("Remove an outstanding grocery item")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> CancelItem(
        Guid id,
        [FromHeader(Name = "X-Command-Id")] Guid commandId,
        [FromHeader(Name = "X-Expected-List-Version")] uint expectedListVersion,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryWrites.CancelItemAsync(
            id,
            new GroceryCommandMetadata(commandId, expectedListVersion),
            cancellationToken);
        if (outcome.StatusCode == StatusCodes.Status204NoContent)
        {
            return NoContent();
        }

        if (outcome.StatusCode == StatusCodes.Status404NotFound)
        {
            return NotFound();
        }

        return Problem(
            statusCode: outcome.StatusCode,
            title: outcome.Title,
            detail: outcome.Detail);
    }

    [HttpDelete("items")]
    [EndpointSummary("Clear outstanding grocery items")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CancelAllItems(
        [FromHeader(Name = "X-Command-Id")] Guid commandId,
        [FromHeader(Name = "X-Expected-List-Version")] uint expectedListVersion,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryWrites.CancelAllItemsAsync(
            new GroceryCommandMetadata(commandId, expectedListVersion),
            cancellationToken);
        if (outcome.StatusCode == StatusCodes.Status204NoContent)
        {
            return NoContent();
        }

        return Problem(
            statusCode: outcome.StatusCode,
            title: outcome.Title,
            detail: outcome.Detail);
    }

    [HttpPost("items/{id:guid}/purchases")]
    [EndpointSummary("Purchase the entire outstanding grocery item")]
    [ProducesResponseType<GroceryCommandReceiptResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GroceryCommandReceiptResponse>> PurchaseItem(
        Guid id,
        GroceryPurchaseRequest request,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryWrites.PurchaseItemAsync(id, request, cancellationToken);
        return ToWriteResult(outcome);
    }

    [HttpPost("purchase-history/{id:guid}/reverse")]
    [EndpointSummary("Undo a grocery purchase")]
    [ProducesResponseType<GroceryCommandReceiptResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GroceryCommandReceiptResponse>> ReversePurchase(
        Guid id,
        GroceryCommandMetadata command,
        CancellationToken cancellationToken)
    {
        var outcome = await groceryWrites.ReversePurchaseAsync(id, command, cancellationToken);
        return ToWriteResult(outcome);
    }

    [HttpGet]
    [EndpointSummary("Read the grocery list")]
    [EndpointDescription("Returns the authenticated user's outstanding items without creating a list.")]
    [ProducesResponseType<GroceryListResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<GroceryListResponse>> GetList(
        [FromQuery] GroceryListQuery query,
        CancellationToken cancellationToken)
    {
        if (!ValidateDates(query.From, query.To))
        {
            return ValidationProblem(ModelState);
        }

        return Ok(await groceryReads.GetListAsync(query, cancellationToken));
    }

    [HttpGet("purchase-history")]
    [EndpointSummary("Read grocery purchase history")]
    [EndpointDescription("Returns owner-scoped, date-filtered purchase events in stable pages.")]
    [ProducesResponseType<GroceryHistoryResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<GroceryHistoryResponse>> GetHistory(
        [FromQuery] GroceryHistoryQuery query,
        CancellationToken cancellationToken)
    {
        if (query.Page < 1)
        {
            ModelState.AddModelError(nameof(query.Page), "Page must be greater than zero.");
        }

        if (query.PageSize is < 1 or > 100)
        {
            ModelState.AddModelError(nameof(query.PageSize), "Page size must be between 1 and 100.");
        }

        if (query.AllDates && (query.From is not null || query.To is not null))
        {
            ModelState.AddModelError(nameof(query.AllDates), "All-dates history cannot include date boundaries.");
        }
        else if (!query.AllDates && !ValidateDates(query.From, query.To))
        {
            return ValidationProblem(ModelState);
        }

        if (!ModelState.IsValid)
        {
            return ValidationProblem(ModelState);
        }

        var response = await groceryReads.GetHistoryAsync(query, cancellationToken);
        if (response is not null)
        {
            return Ok(response);
        }

        ModelState.AddModelError(nameof(query.Page), "Page must not exceed the last page of results.");
        return ValidationProblem(ModelState);
    }

    private bool ValidateDates(DateOnly? from, DateOnly? to)
    {
        if ((from is null) != (to is null))
        {
            ModelState.AddModelError(nameof(from), "Both start and end dates are required.");
        }
        else if (from == DateOnly.MinValue || to == DateOnly.MaxValue)
        {
            ModelState.AddModelError(nameof(from), "Dates are outside the supported range.");
        }
        else if (from is not null && to < from)
        {
            ModelState.AddModelError(nameof(to), "End date must not be before start date.");
        }

        return ModelState.IsValid;
    }

    private ActionResult<GroceryCommandReceiptResponse> ToWriteResult(GroceryWriteOutcome outcome)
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
            var problem = new ProblemDetails
            {
                Status = outcome.StatusCode,
                Title = outcome.Title,
                Detail = outcome.Detail
            };
            if (outcome.DuplicateReviews is not null)
            {
                problem.Extensions["duplicateReviews"] = outcome.DuplicateReviews;
            }

            return new ObjectResult(problem) { StatusCode = outcome.StatusCode };
        }

        return outcome.StatusCode == StatusCodes.Status201Created
            ? CreatedAtAction(nameof(GetList), value: outcome.Receipt)
            : Ok(outcome.Receipt);
    }

    private ActionResult<GrocerySavedItemResponse> ToSavedItemResult(GrocerySavedItemOutcome outcome)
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
            return Problem(statusCode: outcome.StatusCode, title: outcome.Title, detail: outcome.Detail);
        }

        return outcome.StatusCode == StatusCodes.Status201Created
            ? CreatedAtAction(nameof(GetCommonItems), value: outcome.Item)
            : Ok(outcome.Item);
    }

    private IActionResult ToSavedItemActionResult(GrocerySavedItemOutcome outcome)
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
            return Problem(statusCode: outcome.StatusCode, title: outcome.Title, detail: outcome.Detail);
        }

        return NoContent();
    }
}
