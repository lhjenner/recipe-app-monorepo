import { useRef, useState } from 'react';
import {
  GroceryListApiError,
  type GroceryCommonItemsAddCommand,
  type GroceryCommandReceipt,
  type GroceryDuplicateReview,
  type GrocerySavedItem,
} from '../services/groceryListApi';

interface CommonItemPromotionReview {
  command: GroceryCommonItemsAddCommand;
  duplicates: GroceryDuplicateReview[];
  skippedItemIds: string[];
}

type CommonItemAction =
  | {
    kind: 'create';
    send: () => Promise<GrocerySavedItem>;
    onSuccess: (item: GrocerySavedItem) => void;
  }
  | {
    kind: 'update';
    send: () => Promise<GrocerySavedItem>;
    onSuccess: (item: GrocerySavedItem) => void;
  }
  | {
    kind: 'delete';
    send: () => Promise<void>;
    onSuccess: () => void;
  }
  | {
    kind: 'promote';
    command: GroceryCommonItemsAddCommand;
    send: () => Promise<GroceryCommandReceipt>;
    onSuccess: () => void;
  };

interface CommonItemActionsProps {
  items: GrocerySavedItem[];
  onReload: () => void;
  onGroceryReload: () => void;
}

export function useCommonItemActions({ items, onReload, onGroceryReload }: CommonItemActionsProps) {
  const [visibleItems, setVisibleItems] = useState(items);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<GroceryListApiError | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [review, setReview] = useState<CommonItemPromotionReview | null>(null);
  const [remoteChanges, setRemoteChanges] = useState(false);
  const pendingAction = useRef<CommonItemAction | null>(null);
  const inFlight = useRef(false);
  const [previousSnapshot, setPreviousSnapshot] = useState(() => JSON.stringify(items));

  const snapshot = JSON.stringify(items);
  if (snapshot !== previousSnapshot) {
    setPreviousSnapshot(snapshot);
    setVisibleItems((current) => [
      ...items,
      ...current.filter((item) => quantityDrafts[item.id] !== undefined
        && !items.some((entry) => entry.id === item.id)),
    ]);
    setSelectedIds((current) => new Set([...current].filter((id) =>
      items.some((item) => item.id === id))));
    if (Object.keys(quantityDrafts).length > 0) {
      setRemoteChanges(true);
    }
  }

  async function execute(action: CommonItemAction) {
    if (inFlight.current) return;
    inFlight.current = true;
    setIsSaving(true);
    setError(null);
    try {
      if (action.kind === 'create' || action.kind === 'update') {
        const result = await action.send();
        action.onSuccess(result);
      } else {
        await action.send();
        action.onSuccess();
      }
      pendingAction.current = null;
      setCanRetry(false);
    } catch (requestError: unknown) {
      const failure = requestError instanceof GroceryListApiError
        ? requestError
        : new GroceryListApiError(
          requestError instanceof Error ? requestError.message : 'Unable to save Common Items.',
          0,
        );
      if (failure.status >= 400 && failure.status < 500) {
        pendingAction.current = null;
        setCanRetry(false);
        if (action.kind === 'promote' && failure.duplicateReviews.length > 0) {
          setReview({
            command: action.command,
            duplicates: failure.duplicateReviews,
            skippedItemIds: [],
          });
          setError(null);
          return;
        }
        if (failure.status === 409) {
          if (action.kind === 'promote') {
            setReview(null);
            onGroceryReload();
          }
          onReload();
        }
      } else {
        pendingAction.current = action;
        setCanRetry(true);
      }
      setError(failure);
    } finally {
      inFlight.current = false;
      setIsSaving(false);
    }
  }

  function submit(action: CommonItemAction) {
    if (inFlight.current || canRetry) return;
    pendingAction.current = action;
    void execute(action);
  }

  function updateVisibleItem(item: GrocerySavedItem) {
    setVisibleItems((current) => current.map((entry) => entry.id === item.id ? item : entry));
  }

  function addVisibleItem(item: GrocerySavedItem) {
    setVisibleItems((current) => [...current.filter((entry) => entry.id !== item.id), item]
      .sort((left, right) => left.name.localeCompare(right.name)));
  }

  function removeVisibleItem(id: string) {
    setVisibleItems((current) => current.filter((item) => item.id !== id));
    setSelectedIds((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });
  }

  function setSelected(id: string, selected: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (selected) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  function updateQuantityDraft(id: string, quantity: string) {
    setQuantityDrafts((current) => ({ ...current, [id]: quantity }));
  }

  function discardQuantityDrafts() {
    setQuantityDrafts({});
    setVisibleItems(items);
    setRemoteChanges(false);
  }

  function keepQuantityDrafts() {
    setRemoteChanges(false);
  }

  function clearQuantityDraft(id: string) {
    setQuantityDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  function closeReview() {
    if (isSaving || canRetry) return;
    setReview(null);
    setError(null);
  }

  function retry() {
    if (pendingAction.current && !inFlight.current) {
      void execute(pendingAction.current);
    }
  }

  return {
    visibleItems,
    selectedIds,
    quantityDrafts,
    error,
    isSaving,
    canRetry,
    review,
    remoteChanges,
    updateVisibleItem,
    addVisibleItem,
    removeVisibleItem,
    setSelected,
    clearSelection,
    updateQuantityDraft,
    clearQuantityDraft,
    discardQuantityDrafts,
    keepQuantityDrafts,
    setReview,
    closeReview,
    retry,
    submit,
  };
}
