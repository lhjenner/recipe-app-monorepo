import { useCallback, useRef, useState } from 'react';
import {
  bulkOperationSchema,
  createBulkOperation,
  getErrorMessage,
  type BulkOperation,
} from '../models/mealPlannerBulkAdd';
import type { MealPlannerRange } from '../services/mealPlannerApi';
import { useMealPlannerBulkAddActions } from './useMealPlannerBulkAddActions';

function readSavedOperation(storageKey: string, start: string) {
  try {
    const saved = window.sessionStorage.getItem(storageKey);
    if (!saved) return { operation: null, error: '' };
    const validation = bulkOperationSchema.safeParse(JSON.parse(saved) as unknown);
    if (!validation.success || validation.data.start !== start) {
      return {
        operation: null,
        error: 'Saved Grocery List bulk-add progress is invalid. Start a new operation to continue.',
      };
    }
    return {
      operation: validation.data.stage === 'checking'
        ? { ...validation.data, stage: 'selection' as const }
        : validation.data,
      error: '',
    };
  } catch (storageError: unknown) {
    return {
      operation: null,
      error: getErrorMessage(storageError, 'Could not read saved Grocery List bulk-add progress.'),
    };
  }
}

export function useMealPlannerBulkAdd(start: string, range: MealPlannerRange | null) {
  const storageKey = `meal-planner-grocery-bulk:${start}`;
  const [savedAtStart] = useState(() => readSavedOperation(storageKey, start));
  const operationRef = useRef<BulkOperation | null>(savedAtStart.operation);
  const inFlight = useRef(false);
  const processing = useRef(false);
  const reviewing = useRef(false);
  const [operation, setOperationState] = useState<BulkOperation | null>(savedAtStart.operation);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [canRetry, setCanRetry] = useState(Boolean(savedAtStart.operation?.pendingCommand));
  const [error, setError] = useState(savedAtStart.error
    || (savedAtStart.operation?.pendingCommand
      ? 'The previous result is unknown. Retry the original command to safely resume.'
      : ''));
  const [emptyMessage, setEmptyMessage] = useState('');

  const saveOperation = useCallback((next: BulkOperation | null) => {
    try {
      if (next) window.sessionStorage.setItem(storageKey, JSON.stringify(next));
      else window.sessionStorage.removeItem(storageKey);
    } catch (storageError: unknown) {
      throw new Error(
        getErrorMessage(storageError, 'Could not preserve Grocery List bulk-add progress.'),
        { cause: storageError },
      );
    }
    operationRef.current = next;
    setOperationState(next);
  }, [storageKey]);

  function startBulkAdd() {
    if (!range || range.from !== start || operationRef.current) return;
    setError('');
    setEmptyMessage('');
    const next = createBulkOperation(start, range);
    if (!next) {
      setEmptyMessage('No recipes are planned for this week.');
      return;
    }
    try {
      saveOperation(next);
    } catch (storageError: unknown) {
      setError(getErrorMessage(storageError, 'Could not preserve Grocery List bulk-add progress.'));
    }
  }

  const actions = useMealPlannerBulkAddActions({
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
  });

  return {
    ...actions,
    canRetry,
    emptyMessage,
    error,
    isLoading,
    isProcessing,
    isSubmitting,
    operation,
    stage: operation?.stage ?? 'idle',
    startBulkAdd,
  };
}
