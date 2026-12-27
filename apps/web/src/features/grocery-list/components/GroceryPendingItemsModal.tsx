import type { RefObject } from 'react';
import ModalContainer from '../../../shared/components/ModalContainer';
import GroceryCommonItemRow from './GroceryCommonItemRow';
import GroceryCommonItemForm from './GroceryCommonItemForm';
import GroceryDuplicateReviewPanel from './GroceryDuplicateReviewPanel';
import { usePendingItemActions } from '../hooks/usePendingItemActions';
import {
  addPendingItems,
  createPendingItem,
  deletePendingItem,
  updatePendingItemQuantity,
  type GroceryPendingItemsAddCommand,
  type GrocerySavedItem,
  type GrocerySavedItemCreateCommand,
} from '../services/groceryListApi';

interface Props {
  items: GrocerySavedItem[];
  isLoading: boolean;
  error: string | null;
  isStale: boolean;
  listVersion: number | null;
  returnFocusRef?: RefObject<HTMLButtonElement | null>;
  onReload: () => void;
  onGroceryReload: () => void;
  onClose: () => void;
}

function GroceryPendingItemsModal(props: Props) {
  const actions = usePendingItemActions(props);
  const locked = actions.isSaving || actions.canRetry;
  const selectedItems = actions.visibleItems.filter((item) => actions.selectedIds.has(item.id));

  function saveNewItem(command: GrocerySavedItemCreateCommand, onSuccess: () => void) {
    if (locked) return;
    actions.submit({
      kind: 'create',
      send: () => createPendingItem(command),
      onSuccess: (savedItem) => {
        actions.addVisibleItem(savedItem);
        onSuccess();
        props.onReload();
      },
    });
  }
  function saveQuantity(itemId: string, quantity: number) {
    const item = actions.visibleItems.find((entry) => entry.id === itemId);
    if (locked || actions.remoteChanges) return;
    if (!item || quantity === item.quantity) {
      actions.clearQuantityDraft(itemId);
      return;
    }
    const command = {
      commandId: crypto.randomUUID(),
      expectedItemVersion: item.version,
      quantity,
    };
    actions.submit({
      kind: 'update',
      send: () => updatePendingItemQuantity(item.id, command),
      onSuccess: (updatedItem) => {
        actions.updateVisibleItem(updatedItem);
        actions.clearQuantityDraft(item.id);
        props.onReload();
      },
    });
  }
  function deleteItem(item: GrocerySavedItem) {
    if (locked) return;
    const commandId = crypto.randomUUID();
    actions.submit({
      kind: 'delete',
      send: () => deletePendingItem(item.id, commandId, item.version),
      onSuccess: () => {
        actions.removeVisibleItem(item.id);
        actions.clearQuantityDraft(item.id);
        props.onReload();
      },
    });
  }
  function promote(itemsToPromote: GrocerySavedItem[]) {
    if (locked || actions.remoteChanges || Object.keys(actions.quantityDrafts).length > 0
      || props.listVersion === null || itemsToPromote.length === 0) return;
    const command: GroceryPendingItemsAddCommand = {
      commandId: crypto.randomUUID(),
      expectedListVersion: props.listVersion,
      items: itemsToPromote.map((item) => ({ id: item.id, expectedVersion: item.version })),
      reviewedDuplicates: [],
      skippedItemIds: [],
    };
    actions.submit({
      kind: 'promote',
      command,
      send: () => addPendingItems(command),
      onSuccess: () => {
        actions.setReview(null);
        actions.clearSelection();
        props.onReload();
        props.onGroceryReload();
        props.onClose();
      },
    });
  }
  function submitReview(skippedItemIds: string[]) {
    if (!actions.review || locked) return;
    const command: GroceryPendingItemsAddCommand = {
      ...actions.review.command,
      reviewedDuplicates: actions.review.duplicates,
      skippedItemIds,
    };
    actions.submit({
      kind: 'promote',
      command,
      send: () => addPendingItems(command),
      onSuccess: () => {
        actions.setReview(null);
        props.onReload();
        props.onGroceryReload();
        props.onClose();
      },
    });
  }
  const review = actions.review;
  return (
    <ModalContainer labelledBy="grocery-pending-items-heading" className="grocery-common-items-dialog"
      initialFocusSelector="input" returnFocusRef={props.returnFocusRef} locked={locked} onClose={props.onClose}>
      <header className="grocery-entry-heading">
        <div>
          <h2 id="grocery-pending-items-heading">Pending Items</h2>
          <p>Keep items for later and promote them to your Grocery List when ready to buy.</p>
        </div>
      </header>
      {props.error && <p className="grocery-inline-error" role="alert">{props.error}</p>}
      {props.isStale && <p className="grocery-stale-notice" role="status">
        Unable to check for Pending Items updates. Your last successful collection is shown.
        <button className="btn btn-secondary" type="button" disabled={locked} onClick={props.onReload}>Retry</button>
      </p>}
      {actions.remoteChanges && (
        <p className="grocery-update-notice" role="status">
          Pending Items changed elsewhere. Your unsaved quantity input is preserved.
          Review the latest values before making further changes.
          {Object.keys(actions.quantityDrafts).every((id) => props.items.some((item) => item.id === id)) && (
            <button className="btn btn-secondary" type="button" onClick={actions.keepQuantityDrafts}>
              Keep quantity drafts after review
            </button>
          )}
          <button className="btn btn-secondary" type="button" onClick={actions.discardQuantityDrafts}>
            Discard quantity drafts and use latest values
          </button>
        </p>
      )}
      {actions.error && <p className="grocery-inline-error" role="alert">
        {actions.error.message}
        {Object.values(actions.error.fieldErrors).flat().map((message) => <span key={message}>{message}</span>)}
      </p>}
      {actions.canRetry && <p className="grocery-update-notice" role="status">
        The outcome is unknown. Retry the original request before making other changes.
        <button className="btn btn-secondary" type="button" onClick={actions.retry}>Retry original request</button>
      </p>}
      <section className="grocery-common-items-section" aria-label="Saved Pending Items">
        <h3>Saved items ({actions.visibleItems.length})</h3>
        {props.isLoading && actions.visibleItems.length === 0 ? <p role="status">Loading Pending Items…</p>
          : actions.visibleItems.length === 0 ? <p>No Pending Items saved yet.</p>
          : <ul className="grocery-common-items">
            {actions.visibleItems.map((item) => (
              <GroceryCommonItemRow key={item.id} item={item} kindLabel="Pending"
                selected={actions.selectedIds.has(item.id)}
                quantity={actions.quantityDrafts[item.id] ?? String(item.quantity)}
                latestQuantity={actions.remoteChanges && actions.quantityDrafts[item.id] !== undefined
                  ? props.items.find((entry) => entry.id === item.id)?.quantity ?? null : undefined}
                disabled={locked || actions.remoteChanges}
                onSelect={(selected) => actions.setSelected(item.id, selected)}
                onQuantityChange={(quantity) => actions.updateQuantityDraft(item.id, quantity)}
                onQuantityCommit={(quantity) => saveQuantity(item.id, quantity)}
                onDelete={() => deleteItem(item)} />
            ))}
          </ul>}
      </section>
      <GroceryCommonItemForm disabled={locked} kindLabel="Pending"
        formId="grocery-pending-item-form" onCreate={saveNewItem} />
      <div className="grocery-entry-actions grocery-common-item-actions">
        <button className="btn btn-secondary" type="submit" form="grocery-pending-item-form" disabled={locked}>Save Pending item</button>
        <button className="btn btn-primary" type="button"
          disabled={locked || actions.remoteChanges || Object.keys(actions.quantityDrafts).length > 0
            || selectedItems.length === 0 || props.listVersion === null}
          onClick={() => promote(selectedItems)}>Add selected to Grocery List</button>
        <button className="btn btn-primary" type="button"
          disabled={locked || actions.remoteChanges || Object.keys(actions.quantityDrafts).length > 0
            || actions.visibleItems.length === 0 || props.listVersion === null}
          onClick={() => promote(actions.visibleItems)}>Add all to Grocery List</button>
        <button className="btn btn-danger-secondary" type="button" disabled={locked} onClick={props.onClose}>Cancel</button>
      </div>
      {review && <GroceryDuplicateReviewPanel
        reviews={review.duplicates.filter((item) =>
          !review.skippedItemIds.includes(review.command.items[item.entryIndex].id))}
        otherCount={review.command.items.length - review.duplicates.length}
        removedCount={review.skippedItemIds.length}
        locked={locked}
        error={actions.error?.message ?? null}
        canRetry={actions.canRetry}
        onRemove={(entryIndex) => {
          const itemId = review.command.items[entryIndex].id;
          actions.setReview({
            ...review,
            skippedItemIds: [...new Set([...review.skippedItemIds, itemId])],
          });
        }}
        onConfirm={() => submitReview(review.skippedItemIds)}
        onSkip={() => submitReview(review.duplicates.map((item) => review.command.items[item.entryIndex].id))}
        onCancel={props.onClose}
        onBack={actions.closeReview}
        onRetry={actions.retry}
      />}
    </ModalContainer>
  );
}

export default GroceryPendingItemsModal;
