import type { Dispatch, RefObject, SetStateAction } from 'react';
import {
  addRecipeToGroceryList,
  getRecipeGroceryPreview,
  GroceryListApiError,
} from '../../grocery-list/services/groceryListApi';
import {
  findBulkDuplicates,
  getErrorMessage,
  makeBulkResult,
  type BulkDuplicate,
  type BulkOperation,
  type BulkResult,
} from '../models/mealPlannerBulkAdd';

interface Props {
  operationRef: RefObject<BulkOperation | null>;
  inFlight: RefObject<boolean>;
  processing: RefObject<boolean>;
  reviewing: RefObject<boolean>;
  isSubmitting: boolean;
  isProcessing: boolean;
  canRetry: boolean;
  isLoading: boolean;
  saveOperation: (next: BulkOperation | null) => void;
  setError: Dispatch<SetStateAction<string>>;
  setIsLoading: Dispatch<SetStateAction<boolean>>;
  setIsSubmitting: Dispatch<SetStateAction<boolean>>;
  setIsProcessing: Dispatch<SetStateAction<boolean>>;
  setCanRetry: Dispatch<SetStateAction<boolean>>;
  setEmptyMessage: Dispatch<SetStateAction<string>>;
}

function makeExistingDuplicates(items: BulkOperation['items'], recipeId: string): BulkDuplicate[] {
  return items.filter((item) => item.recipeId === recipeId).map((item) => ({
    occurrenceId: item.id,
    recipeName: item.name,
    date: item.date,
    mealType: item.mealType,
    reason: 'already-on-list',
  }));
}

export function useMealPlannerBulkAddActions({
  operationRef,
  inFlight,
  processing,
  reviewing,
  isSubmitting,
  isProcessing,
  canRetry,
  isLoading,
  saveOperation,
  setError,
  setIsLoading,
  setIsSubmitting,
  setIsProcessing,
  setCanRetry,
  setEmptyMessage,
}: Props) {
  function appendResult(current: BulkOperation, result: BulkResult) {
    const next = {
      ...current,
      index: current.index + 1,
      pendingCommand: null,
      results: [...current.results, result],
    };
    saveOperation(next);
    return next;
  }

  async function processCurrent(initial?: BulkOperation | null) {
    let current = initial ?? operationRef.current;
    if (!current || processing.current) return;
    processing.current = true;
    setIsProcessing(true);
    setError('');
    setCanRetry(false);
    try {
      while (current.index < current.items.length) {
        const item = current.items[current.index];
        if (!item) break;

        let command = current.pendingCommand;
        if (!command && (item.isArchived || !item.isAvailable)) {
          const reason = item.isArchived
            ? 'This recipe is archived. Restore it before adding it to the Grocery List.'
            : 'This recipe is unavailable for Grocery List addition.';
          current = appendResult(current, makeBulkResult(item, 'failed', reason));
          continue;
        }

        if (!command) {
          setIsLoading(true);
          let preview;
          try {
            preview = await getRecipeGroceryPreview(item.recipeId);
          } catch (previewError: unknown) {
            setError(getErrorMessage(previewError, 'Unable to review this recipe.'));
            return;
          } finally {
            setIsLoading(false);
          }

          if (preview.included.length === 0) {
            current = appendResult(current, makeBulkResult(
              item,
              'skipped',
              'This recipe has no eligible ingredients. Nothing was added.',
            ));
            continue;
          }
          if (preview.hasOutstandingAddition && !current.authorizedOccurrenceIds.includes(item.id)) {
            const duplicates = makeExistingDuplicates(current.items.slice(current.index), item.recipeId);
            saveOperation({ ...current, stage: 'duplicates', duplicates });
            return;
          }

          command = {
            commandId: crypto.randomUUID(),
            expectedListVersion: preview.listVersion,
            expectedRecipeVersion: preview.recipeVersion,
            expectedIngredientFingerprint: preview.ingredientFingerprint,
            confirmRepeat: current.authorizedOccurrenceIds.includes(item.id) || preview.hasOutstandingAddition,
            mealPlanRecipeOccurrenceId: item.id,
          };
          current = { ...current, pendingCommand: command };
          saveOperation(current);
        }

        if (inFlight.current) return;
        inFlight.current = true;
        setIsSubmitting(true);
        try {
          await addRecipeToGroceryList(item.recipeId, command);
          current = appendResult(current, makeBulkResult(item, 'added', null));
        } catch (requestError: unknown) {
          const status = requestError instanceof GroceryListApiError ? requestError.status : 0;
          if (status < 400 || status >= 500) {
            setError(getErrorMessage(requestError, 'The Grocery List addition failed.'));
            setCanRetry(true);
            return;
          }
          current = appendResult(
            current,
            makeBulkResult(item, 'failed', getErrorMessage(requestError, 'The addition was rejected.')),
          );
        } finally {
          inFlight.current = false;
          setIsSubmitting(false);
        }
      }
      saveOperation({ ...current, stage: 'summary', pendingCommand: null });
    } catch (operationError: unknown) {
      setError(getErrorMessage(operationError, 'Could not continue Grocery List bulk addition.'));
    } finally {
      processing.current = false;
      setIsProcessing(false);
      setIsLoading(false);
    }
  }

  async function addSelectedRecipes() {
    const current = operationRef.current;
    if (!current || current.stage !== 'selection' || reviewing.current || isLoading || isProcessing) return;
    const selected = current.items.slice(current.index);
    if (selected.length === 0) {
      setEmptyMessage('Select at least one recipe to add.');
      return;
    }

    reviewing.current = true;
    setEmptyMessage('');
    setError('');
    setIsLoading(true);
    try {
      const previews = new Map<string, Awaited<ReturnType<typeof getRecipeGroceryPreview>>>();
      for (const item of selected) {
        if (item.isArchived || !item.isAvailable || previews.has(item.recipeId)) continue;
        previews.set(item.recipeId, await getRecipeGroceryPreview(item.recipeId));
      }
      const duplicates = findBulkDuplicates(selected, new Map([...previews].map(([id, preview]) => [id, {
        hasOutstandingAddition: preview.hasOutstandingAddition,
        eligibleIngredientCount: preview.included.length,
      }])));
      if (duplicates.length > 0) {
        saveOperation({ ...current, stage: 'duplicates', duplicates });
        return;
      }
      const next = { ...current, stage: 'processing' as const, duplicates: [], authorizedOccurrenceIds: [] };
      saveOperation(next);
      await processCurrent(next);
    } catch (reviewError: unknown) {
      const latest = operationRef.current;
      if (latest) {
        try {
          saveOperation({ ...latest, stage: 'selection', duplicates: [] });
        } catch (storageError: unknown) {
          setError(getErrorMessage(storageError, 'Could not preserve Grocery List bulk-add progress.'));
          return;
        }
      }
      setError(getErrorMessage(reviewError, 'Could not check the selected recipes.'));
    } finally {
      reviewing.current = false;
      setIsLoading(false);
    }
  }

  function confirmDuplicates() {
    const current = operationRef.current;
    if (!current || current.stage !== 'duplicates' || isProcessing || isSubmitting) return;
    const authorizedOccurrenceIds = [...new Set([
      ...current.authorizedOccurrenceIds,
      ...current.duplicates.map((duplicate) => duplicate.occurrenceId),
    ])];
    const next = { ...current, stage: 'processing' as const, authorizedOccurrenceIds, duplicates: [] };
    try {
      saveOperation(next);
      void processCurrent(next);
    } catch (storageError: unknown) {
      setError(getErrorMessage(storageError, 'Could not preserve Grocery List bulk-add progress.'));
    }
  }

  function backToSelection() {
    const current = operationRef.current;
    if (!current || current.stage !== 'duplicates') return;
    try {
      saveOperation({ ...current, stage: 'selection' });
    } catch (storageError: unknown) {
      setError(getErrorMessage(storageError, 'Could not preserve Grocery List bulk-add progress.'));
    }
  }

  function removeSelectedOccurrence(occurrenceId: string) {
    const current = operationRef.current;
    if (!current || current.stage !== 'selection') return;
    const itemIndex = current.items.findIndex((item) => item.id === occurrenceId);
    if (itemIndex < current.index) return;
    try {
      saveOperation({
        ...current,
        items: current.items.filter((item) => item.id !== occurrenceId),
        duplicates: current.duplicates.filter((duplicate) => duplicate.occurrenceId !== occurrenceId),
      });
    } catch (storageError: unknown) {
      setError(getErrorMessage(storageError, 'Could not update the selected recipes.'));
    }
  }

  function stopRemaining() {
    const current = operationRef.current;
    if (!current || isProcessing || isSubmitting || canRetry) return;
    const remaining = current.items.slice(current.index).map((item) =>
      makeBulkResult(item, 'skipped', 'Not processed because the bulk operation was stopped.'));
    try {
      saveOperation({
        ...current,
        index: current.items.length,
        pendingCommand: null,
        results: [...current.results, ...remaining],
        stage: 'summary',
      });
      setError('');
    } catch (storageError: unknown) {
      setError(getErrorMessage(storageError, 'Could not preserve Grocery List bulk-add progress.'));
    }
  }

  function cancelSelection() {
    const current = operationRef.current;
    if (!current || isLoading || isProcessing) return;
    if (current.results.length > 0) {
      stopRemaining();
      return;
    }
    try {
      saveOperation(null);
      setError('');
    } catch (storageError: unknown) {
      setError(getErrorMessage(storageError, 'Could not cancel Grocery List bulk addition.'));
    }
  }

  function retryOriginalCommand() {
    const current = operationRef.current;
    if (!current?.pendingCommand || isProcessing || inFlight.current) return;
    setCanRetry(false);
    void processCurrent(current);
  }

  function continueProcessing() {
    if (isProcessing || isLoading || canRetry) return;
    void processCurrent();
  }

  function skipCurrent() {
    const current = operationRef.current;
    const item = current?.items[current.index];
    if (!current || !item || current.stage !== 'processing' || isProcessing || isLoading || canRetry) return;
    const reason = 'Skipped by user after the addition could not be reviewed.';
    try {
      const next = appendResult(current, makeBulkResult(item, 'skipped', reason));
      void processCurrent(next);
    } catch (operationError: unknown) {
      setError(getErrorMessage(operationError, 'Could not skip this recipe.'));
    }
  }

  function closeSummary() {
    const current = operationRef.current;
    if (!current || current.stage !== 'summary') return;
    try {
      saveOperation(null);
      setError('');
    } catch (storageError: unknown) {
      setError(getErrorMessage(storageError, 'Could not clear saved Grocery List bulk-add progress.'));
    }
  }

  return {
    addSelectedRecipes,
    backToSelection,
    cancelSelection,
    closeSummary,
    confirmDuplicates,
    continueProcessing,
    removeSelectedOccurrence,
    retryOriginalCommand,
    skipCurrent,
    stopRemaining,
  };
}
