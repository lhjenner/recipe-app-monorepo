import type { RefObject } from 'react';
import GroceryCommonItemRow from './GroceryCommonItemRow';
import GroceryCommonItemForm from './GroceryCommonItemForm';
import GroceryCommonItemsReview from './GroceryCommonItemsReview';
import ModalContainer from '../../../shared/components/ModalContainer';
import { useCommonItemActions } from '../hooks/useCommonItemActions';
import {
  addCommonItems,
  createCommonItem,
  deleteCommonItem,
  updateCommonItemQuantity,
  type GroceryCommonItemsAddCommand,
  type GrocerySavedItem,
  type GrocerySavedItemCreateCommand,
} from '../services/groceryListApi';

interface GroceryCommonItemsModalProps {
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

function GroceryCommonItemsModal({
  items,
  isLoading,
  error: loadError,
  isStale,
  listVersion,
  returnFocusRef,
  onReload,
  onGroceryReload,
  onClose,
}: GroceryCommonItemsModalProps) {
  const actions = useCommonItemActions({ items, onReload, onGroceryReload });
  const locked = actions.isSaving || actions.canRetry;
  const selectedItems = actions.visibleItems.filter((item) => actions.selectedIds.has(item.id));
  function saveNewItem(command: GrocerySavedItemCreateCommand, onSuccess: () => void) {
    if (locked) return;
    actions.submit({
      kind: 'create',
      send: () => createCommonItem(command),
      onSuccess: (savedItem) => {
        actions.addVisibleItem(savedItem);
        onSuccess();
        onReload();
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
      send: () => updateCommonItemQuantity(item.id, command),
      onSuccess: (updatedItem) => {
        actions.updateVisibleItem(updatedItem);
        actions.clearQuantityDraft(item.id);
        onReload();
      },
    });
  }

  function deleteItem(item: GrocerySavedItem) {
    if (locked) return;
    const commandId = crypto.randomUUID();
    actions.submit({
      kind: 'delete',
      send: () => deleteCommonItem(item.id, commandId, item.version),
      onSuccess: () => {
        actions.removeVisibleItem(item.id);
        actions.clearQuantityDraft(item.id);
        onReload();
      },
    });
  }
  function promotionSucceeded() {
    actions.setReview(null);
    actions.clearSelection();
    onReload();
    onGroceryReload();
    onClose();
  }
  function promoteSelected() {
    if (locked || actions.remoteChanges || Object.keys(actions.quantityDrafts).length > 0
      || listVersion === null || selectedItems.length === 0) return;
    const command: GroceryCommonItemsAddCommand = {
      commandId: crypto.randomUUID(),
      expectedListVersion: listVersion,
      items: selectedItems.map((item) => ({ id: item.id, expectedVersion: item.version })),
      reviewedDuplicates: [],
      skippedItemIds: [],
    };
    actions.submit({
      kind: 'promote',
      command,
      send: () => addCommonItems(command),
      onSuccess: promotionSucceeded,
    });
  }
  function submitReview(skippedItemIds: string[]) {
    if (!actions.review || locked) return;
    const command: GroceryCommonItemsAddCommand = {
      ...actions.review.command,
      reviewedDuplicates: actions.review.duplicates,
      skippedItemIds,
    };
    actions.submit({
      kind: 'promote',
      command,
      send: () => addCommonItems(command),
      onSuccess: promotionSucceeded,
    });
  }
  return (
    <ModalContainer
      labelledBy="grocery-common-items-heading"
      className="grocery-common-items-dialog"
      initialFocusSelector="input"
      returnFocusRef={returnFocusRef}
      locked={locked}
      onClose={onClose}
    >
      <header className="grocery-entry-heading">
        <div>
          <h2 id="grocery-common-items-heading">Common Items</h2>
          <p>Save frequently purchased items and add selected quantities to your Grocery List.</p>
        </div>
      </header>

      {loadError && <p className="grocery-inline-error" role="alert">{loadError}</p>}
      {isStale && (
        <p className="grocery-stale-notice" role="status">
          Unable to check for Common Items updates. Your last successful collection is shown.
          <button className="btn btn-secondary" type="button" disabled={locked} onClick={onReload}>
            Retry
          </button>
        </p>
      )}
      {actions.remoteChanges && (
        <p className="grocery-update-notice" role="status">
          Common Items changed elsewhere. Your unsaved quantity input is preserved.
          Review the latest values before making further changes.
          {Object.keys(actions.quantityDrafts).every((id) => items.some((item) => item.id === id)) && (
            <button className="btn btn-secondary" type="button" onClick={actions.keepQuantityDrafts}>
              Keep quantity drafts after review
            </button>
          )}
          <button className="btn btn-secondary" type="button" onClick={actions.discardQuantityDrafts}>
            Discard quantity drafts and use latest values
          </button>
        </p>
      )}
      {actions.error && (
        <p className="grocery-inline-error" role="alert">
          {actions.error.message}
          {Object.values(actions.error.fieldErrors).flat().map((message) => <span key={message}>{message}</span>)}
        </p>
      )}
      {actions.error && actions.canRetry && (
        <p className="grocery-update-notice" role="status">
          The outcome is unknown. Retry the original request before making other changes.
          <button className="btn btn-secondary" type="button" onClick={actions.retry}>Retry original request</button>
        </p>
      )}
      <section className="grocery-common-items-section" aria-label="Saved Common Items">
        <h3>Saved items ({actions.visibleItems.length})</h3>
        {isLoading && actions.visibleItems.length === 0 ? (
          <p role="status">Loading Common Items…</p>
        ) : actions.visibleItems.length === 0 ? (
          <p>No Common Items saved yet.</p>
        ) : (
          <ul className="grocery-common-items">
            {actions.visibleItems.map((item) => (
              <GroceryCommonItemRow
                key={item.id}
                item={item}
                selected={actions.selectedIds.has(item.id)}
                quantity={actions.quantityDrafts[item.id] ?? String(item.quantity)}
                latestQuantity={actions.remoteChanges && actions.quantityDrafts[item.id] !== undefined
                  ? items.find((entry) => entry.id === item.id)?.quantity ?? null
                  : undefined}
                disabled={locked || actions.remoteChanges}
                onSelect={(selected) => actions.setSelected(item.id, selected)}
                onQuantityChange={(quantity) => actions.updateQuantityDraft(item.id, quantity)}
                onQuantityCommit={(quantity) => saveQuantity(item.id, quantity)}
                onDelete={() => deleteItem(item)}
              />
            ))}
          </ul>
        )}
      </section>

      <GroceryCommonItemForm disabled={locked} onCreate={saveNewItem} />

      {listVersion === null && (
        <p role="status">The Grocery List is still loading; selected items can be added once it is available.</p>
      )}
      <div className="grocery-entry-actions grocery-common-item-actions">
        <button
          className="btn btn-secondary"
          type="submit"
          form="grocery-common-item-form"
          disabled={locked}
        >
          Save Common item
        </button>
        <button
          className="btn btn-primary"
          type="button"
          disabled={locked || actions.remoteChanges || Object.keys(actions.quantityDrafts).length > 0
            || selectedItems.length === 0 || listVersion === null}
          onClick={promoteSelected}
        >
          {actions.isSaving ? 'Saving…' : 'Add selected to Grocery List'}
        </button>
        <button className="btn btn-danger-secondary" type="button" disabled={locked} onClick={onClose}>
          Cancel
        </button>
      </div>

      <GroceryCommonItemsReview actions={actions} locked={locked} onSubmit={submitReview} onClose={onClose} />
    </ModalContainer>
  );
}

export default GroceryCommonItemsModal;
