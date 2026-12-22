import { useEffect, useMemo, useState } from 'react';
import { Trash2, TriangleAlert } from '../../../shared/components/icons';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { findBulkDuplicates, getErrorMessage, type BulkOccurrence, type BulkResult } from '../models/mealPlannerBulkAdd';
import {
  getRecipeGroceryPreview,
  type GroceryRecipePreview,
} from '../../grocery-list/services/groceryListApi';

interface Props {
  items: BulkOccurrence[];
  index: number;
  results: BulkResult[];
  isLoading: boolean;
  locked: boolean;
  onRemove: (occurrenceId: string) => void;
  onAdd: () => void;
  onCancel: () => void;
}

function IngredientList({ preview }: { preview: GroceryRecipePreview }) {
  if (preview.included.length === 0) {
    return <p role="status">No eligible ingredients; nothing will be added.</p>;
  }

  return (
    <ul className="meal-planner-bulk-add-ingredients">
      {preview.included.map((entry) => (
        <li key={entry.recipeStepItemId}>
          <span className="meal-planner-bulk-add-ingredient-name">
            {toTitleCase(entry.ingredientName)}
          </span>
          <span className="meal-planner-bulk-add-ingredient-amount">
            {[entry.originalAmountText, entry.originalUnitText].filter(Boolean).join(' ') || 'quantity not specified'}
          </span>
          {entry.ingredientIsArchived && (
            <span className="meal-planner-bulk-add-ingredient-note">Archived ingredient reference</span>
          )}
          {entry.interpretationStatus === 'unresolved' && (
            <span className="meal-planner-bulk-add-ingredient-note">
              Needs review: {entry.unresolvedReason}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

function MealPlannerBulkAddReviewList({
  items,
  index,
  results,
  isLoading,
  locked,
  onRemove,
  onAdd,
  onCancel,
}: Props) {
  const recipeIds = useMemo(() => [...new Set(items.slice(index)
    .filter((item) => !item.isArchived && item.isAvailable)
    .map((item) => item.recipeId))], [index, items]);
  const [previews, setPreviews] = useState<Record<string, GroceryRecipePreview>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});
  const [loadingRecipeIds, setLoadingRecipeIds] = useState<Set<string>>(() => new Set());
  const duplicates = findBulkDuplicates(items.slice(index), new Map(
    Object.entries(previews).map(([id, preview]) => [id, {
      hasOutstandingAddition: preview.hasOutstandingAddition,
      eligibleIngredientCount: preview.included.length,
    }]),
  ));
  const previewsReady = recipeIds.every((recipeId) =>
    previews[recipeId] && !previewErrors[recipeId] && !loadingRecipeIds.has(recipeId));

  useEffect(() => {
    if (recipeIds.length === 0) {
      setPreviews({});
      setPreviewErrors({});
      setLoadingRecipeIds(new Set());
      return undefined;
    }

    let active = true;
    setPreviews({});
    setPreviewErrors({});
    setLoadingRecipeIds(new Set(recipeIds));
    void Promise.all(recipeIds.map(async (recipeId) => {
      try {
        return { recipeId, preview: await getRecipeGroceryPreview(recipeId), error: null };
      } catch (previewError: unknown) {
        return {
          recipeId,
          preview: null,
          error: getErrorMessage(previewError, 'Unable to load this recipe’s ingredients.'),
        };
      }
    })).then((entries) => {
      if (!active) return;
      setPreviews(Object.fromEntries(entries
        .filter((entry): entry is typeof entry & { preview: GroceryRecipePreview } => entry.preview !== null)
        .map(({ recipeId, preview }) => [recipeId, preview])));
      setPreviewErrors(Object.fromEntries(entries
        .filter((entry): entry is typeof entry & { error: string } => entry.error !== null)
        .map(({ recipeId, error }) => [recipeId, error])));
      setLoadingRecipeIds(new Set());
    });

    return () => {
      active = false;
    };
  }, [recipeIds]);

  async function retryPreview(recipeId: string) {
    setLoadingRecipeIds((current) => new Set(current).add(recipeId));
    setPreviewErrors((current) => {
      const next = { ...current };
      delete next[recipeId];
      return next;
    });
    try {
      const preview = await getRecipeGroceryPreview(recipeId);
      setPreviews((current) => ({ ...current, [recipeId]: preview }));
    } catch (previewError: unknown) {
      setPreviewErrors((current) => ({
        ...current,
        [recipeId]: getErrorMessage(previewError, 'Unable to load this recipe’s ingredients.'),
      }));
    } finally {
      setLoadingRecipeIds((current) => {
        const next = new Set(current);
        next.delete(recipeId);
        return next;
      });
    }
  }

  function statusFor(item: BulkOccurrence): string {
    const result = results.find((entry) => entry.occurrenceId === item.id);
    if (result) return result.outcome.charAt(0).toUpperCase() + result.outcome.slice(1);
    const duplicate = duplicates.find((entry) => entry.occurrenceId === item.id);
    if (duplicate) {
      return duplicate.reason === 'already-on-list' ? 'Already on Grocery List' : 'Repeated in this week';
    }
    if (item.isArchived) return 'Archived';
    if (!item.isAvailable) return 'Unavailable';
    if (previewErrors[item.recipeId]) return 'Ingredient preview unavailable; expand to retry';
    return '';
  }

  return (
    <>
      {loadingRecipeIds.size > 0 && <p role="status">Loading recipe ingredients…</p>}
      <ul className="meal-planner-bulk-add-results">
        {items.map((item, itemIndex) => {
          const removable = itemIndex >= index && !isLoading;
          const status = statusFor(item);
          const alreadyOnList = status === 'Already on Grocery List';
          const preview = previews[item.recipeId];
          const previewError = previewErrors[item.recipeId];
          const previewLoading = loadingRecipeIds.has(item.recipeId);
          return (
            <li
              className={`meal-planner-bulk-add-review-item${alreadyOnList ? ' meal-planner-bulk-add-review-item-warning' : ''}`}
              key={item.id}
            >
              <details className="meal-planner-bulk-add-accordion">
                <summary>
                  <strong>{toTitleCase(item.name)}</strong>
                  {alreadyOnList ? (
                    <span className="meal-planner-bulk-add-warning">
                      <TriangleAlert size={16} aria-hidden="true" />
                      <span>{status}</span>
                    </span>
                  ) : status && <span>{` — ${status}`}</span>}
                </summary>
                {item.isArchived
                  ? <p>This recipe is archived and cannot be added.</p>
                  : !item.isAvailable
                    ? <p>This recipe is unavailable and cannot be added.</p>
                    : previewLoading
                      ? <p role="status">Loading ingredients…</p>
                      : previewError
                        ? (
                          <div role="alert">
                            <p>{previewError}</p>
                            <button
                              className="btn btn-secondary"
                              type="button"
                              onClick={() => void retryPreview(item.recipeId)}
                            >
                              Retry ingredient preview
                            </button>
                          </div>
                        )
                        : preview && <IngredientList preview={preview} />}
              </details>
              {removable && (
                <button
                  className="btn btn-danger-secondary meal-planner-bulk-add-exclude"
                  type="button"
                  aria-label={`Exclude ${toTitleCase(item.name)} from Grocery List`}
                  title="Exclude this occurrence"
                  onClick={() => onRemove(item.id)}
                >
                  <Trash2 aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {items.length === index && <p role="status">No recipes remain selected to add.</p>}
      <div className="grocery-entry-actions confirmation-actions">
        <button
          className="btn btn-primary"
          type="button"
          onClick={onAdd}
          disabled={locked || !previewsReady || items.length === index}
        >
          {isLoading ? 'Checking…' : results.length ? 'Continue adding' : 'Add to Grocery List'}
        </button>
        <button
          className="btn btn-danger-secondary"
          type="button"
          onClick={onCancel}
          disabled={locked}
          autoFocus
        >
          {results.length ? 'Stop adding' : 'Cancel'}
        </button>
      </div>
    </>
  );
}

export default MealPlannerBulkAddReviewList;
