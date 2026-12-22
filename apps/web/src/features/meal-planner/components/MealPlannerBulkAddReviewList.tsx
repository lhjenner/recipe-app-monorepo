import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from '../../../shared/components/icons';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { getErrorMessage, type BulkDuplicate, type BulkOccurrence, type BulkResult } from '../models/mealPlannerBulkAdd';
import {
  getRecipeGroceryPreview,
  type GroceryRecipePreview,
} from '../../grocery-list/services/groceryListApi';

interface Props {
  items: BulkOccurrence[];
  index: number;
  results: BulkResult[];
  duplicates: BulkDuplicate[];
  isLoading: boolean;
  onRemove: (occurrenceId: string) => void;
}

function IngredientList({ preview }: { preview: GroceryRecipePreview }) {
  if (preview.included.length === 0) {
    return <p role="status">No eligible ingredients; nothing will be added.</p>;
  }

  return (
    <ul className="meal-planner-bulk-add-ingredients">
      {preview.included.map((entry) => (
        <li key={entry.recipeStepItemId}>
          <span>{toTitleCase(entry.ingredientName)}</span>
          {' '}
          <span className="meal-planner-bulk-add-ingredient-amount">
            {[entry.originalAmountText, entry.originalUnitText].filter(Boolean).join(' ') || 'quantity not specified'}
          </span>
          {entry.ingredientIsArchived && ' — archived Ingredient reference'}
          {entry.interpretationStatus === 'unresolved'
            && ` — Needs review: ${entry.unresolvedReason}`}
        </li>
      ))}
    </ul>
  );
}

function MealPlannerBulkAddReviewList({
  items,
  index,
  results,
  duplicates,
  isLoading,
  onRemove,
}: Props) {
  const recipeIds = useMemo(() => [...new Set(items.slice(index)
    .filter((item) => !item.isArchived && item.isAvailable)
    .map((item) => item.recipeId))], [index, items]);
  const [previews, setPreviews] = useState<Record<string, GroceryRecipePreview>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});
  const [loadingRecipeIds, setLoadingRecipeIds] = useState<Set<string>>(() => new Set());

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
    return '';
  }

  return (
    <>
      {loadingRecipeIds.size > 0 && <p role="status">Loading recipe ingredients…</p>}
      <ul className="meal-planner-bulk-add-results">
        {items.map((item, itemIndex) => {
          const removable = itemIndex >= index && !isLoading;
          const status = statusFor(item);
          const preview = previews[item.recipeId];
          const previewError = previewErrors[item.recipeId];
          const previewLoading = loadingRecipeIds.has(item.recipeId);
          return (
            <li className="meal-planner-bulk-add-review-item" key={item.id}>
              <details className="meal-planner-bulk-add-accordion">
                <summary>
                  <strong>{toTitleCase(item.name)}</strong>
                  {status && <span>{` — ${status}`}</span>}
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
    </>
  );
}

export default MealPlannerBulkAddReviewList;
