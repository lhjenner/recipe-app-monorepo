import { useRef, useState } from 'react';
import {
  GroceryListApiError,
  type GroceryCommandReceipt,
  type GroceryDuplicateReview,
  type GroceryPendingItemsAddCommand,
  type GrocerySavedItem,
} from '../services/groceryListApi';

interface PendingPromotionReview {
  command: GroceryPendingItemsAddCommand;
  duplicates: GroceryDuplicateReview[];
  skippedItemIds: string[];
}

type PendingAction =
  | { kind: 'create'; send: () => Promise<GrocerySavedItem>; onSuccess: (item: GrocerySavedItem) => void }
  | { kind: 'update'; send: () => Promise<GrocerySavedItem>; onSuccess: (item: GrocerySavedItem) => void }
  | { kind: 'delete'; send: () => Promise<void>; onSuccess: () => void }
  | { kind: 'promote'; command: GroceryPendingItemsAddCommand; send: () => Promise<GroceryCommandReceipt>; onSuccess: () => void };

export function usePendingItemActions({
  items,
  onReload,
  onGroceryReload,
}: {
  items: GrocerySavedItem[];
  onReload: () => void;
  onGroceryReload: () => void;
}) {
  const [visibleItems, setVisibleItems] = useState(items);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState<GroceryListApiError | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [review, setReview] = useState<PendingPromotionReview | null>(null);
  const [remoteChanges, setRemoteChanges] = useState(false);
  const pendingAction = useRef<PendingAction | null>(null);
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
    if (Object.keys(quantityDrafts).length > 0) setRemoteChanges(true);
  }

  async function execute(action: PendingAction) {
    if (inFlight.current) return;
    inFlight.current = true;
    setIsSaving(true);
    setError(null);
    try {
      if (action.kind === 'create' || action.kind === 'update') {
        action.onSuccess(await action.send());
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
          requestError instanceof Error ? requestError.message : 'Unable to save Pending Items.',
          0,
        );
      if (failure.status >= 400 && failure.status < 500) {
        pendingAction.current = null;
        setCanRetry(false);
        if (action.kind === 'promote' && failure.duplicateReviews.length > 0) {
          setReview({ command: action.command, duplicates: failure.duplicateReviews, skippedItemIds: [] });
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

  function submit(action: PendingAction) {
    if (!inFlight.current && !canRetry) void execute(action);
  }
  function setSelected(id: string, selected: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (selected) next.add(id);
      else next.delete(id);
      return next;
    });
  }
  function clearQuantityDraft(id: string) {
    setQuantityDrafts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }
  function closeReview() {
    if (!isSaving && !canRetry) {
      setReview(null);
      setError(null);
    }
  }
  function retry() {
    if (pendingAction.current && !inFlight.current) void execute(pendingAction.current);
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
    updateVisibleItem: (item: GrocerySavedItem) =>
      setVisibleItems((current) => current.map((entry) => entry.id === item.id ? item : entry)),
    addVisibleItem: (item: GrocerySavedItem) =>
      setVisibleItems((current) => [...current.filter((entry) => entry.id !== item.id), item]
        .sort((left, right) => left.name.localeCompare(right.name))),
    removeVisibleItem: (id: string) => {
      setVisibleItems((current) => current.filter((item) => item.id !== id));
      setSelectedIds((current) => new Set([...current].filter((itemId) => itemId !== id)));
    },
    setSelected,
    clearSelection: () => setSelectedIds(new Set()),
    updateQuantityDraft: (id: string, quantity: string) =>
      setQuantityDrafts((current) => ({ ...current, [id]: quantity })),
    clearQuantityDraft,
    discardQuantityDrafts: () => {
      setQuantityDrafts({});
      setVisibleItems(items);
      setRemoteChanges(false);
    },
    keepQuantityDrafts: () => setRemoteChanges(false),
    setReview,
    closeReview,
    retry,
    submit,
  };
}
