import type { RefObject } from 'react';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import FloatingAction from '../../../shared/components/FloatingAction';
import MobileActionsMenu from '../../../shared/components/MobileActionsMenu';
import { useIsMobile } from '../../../shared/hooks/useIsMobile';
import type { SupermarketStore } from '../../ingredients/services/ingredientsApi';
import GroceryMobileActions from './GroceryMobileActions';

interface GroceryListControlsProps {
  stores: SupermarketStore[];
  selectedStoreId: string | null;
  onSelectStore: (storeId: string) => void;
  storeError: string | null;
  onRetryStores: () => void;
  onAdd: (fromFloating: boolean) => void;
  onOpenCommonItems: (fromFloating: boolean) => void;
  onOpenPendingItems: (fromFloating: boolean) => void;
  pendingCount: number;
  addButtonRef: RefObject<HTMLButtonElement | null>;
  commonItemsButtonRef: RefObject<HTMLButtonElement | null>;
  pendingItemsButtonRef: RefObject<HTMLButtonElement | null>;
  floatingButtonRef: RefObject<HTMLButtonElement | null>;
  onClear: () => void;
  outstandingCount: number;
  disabled: boolean;
  canAdd: boolean;
  showCompleted: boolean;
  onShowCompletedChange: (show: boolean) => void;
  completedDate: string;
  onCompletedDateChange: (date: string) => void;
}

function GroceryListControls({
  stores,
  selectedStoreId,
  onSelectStore,
  storeError,
  onRetryStores,
  onAdd,
  onOpenCommonItems,
  onOpenPendingItems,
  pendingCount,
  addButtonRef,
  commonItemsButtonRef,
  pendingItemsButtonRef,
  floatingButtonRef,
  onClear,
  outstandingCount,
  disabled,
  canAdd,
  showCompleted,
  onShowCompletedChange,
  completedDate,
  onCompletedDateChange,
}: GroceryListControlsProps) {
  const isMobile = useIsMobile();
  return (
    <>
      <header className="grocery-page-heading">
        <div className="grocery-heading-content">
          <h1 id="grocery-list-heading">Grocery List</h1>
          <p>Outstanding items are grouped by their selected store and department.</p>
        </div>
        {isMobile ? (
          <GroceryMobileActions
            onAdd={() => onAdd(false)}
            onOpenCommonItems={() => onOpenCommonItems(false)}
            onOpenPendingItems={() => onOpenPendingItems(false)}
            pendingCount={pendingCount}
            onClear={onClear}
            outstandingCount={outstandingCount}
            disabled={disabled}
            canAdd={canAdd}
            addButtonRef={addButtonRef}
            commonItemsButtonRef={commonItemsButtonRef}
            pendingItemsButtonRef={pendingItemsButtonRef}
          />
        ) : (
          <div className="grocery-page-actions">
            <button ref={addButtonRef} className="btn btn-primary" type="button" onClick={() => onAdd(false)} disabled={!canAdd || disabled}>
              Add items
            </button>
            <button ref={commonItemsButtonRef} className="btn btn-secondary" type="button" onClick={() => onOpenCommonItems(false)}>
              Common items
            </button>
            <button ref={pendingItemsButtonRef} className="btn btn-secondary" type="button" onClick={() => onOpenPendingItems(false)}>
              Pending items{pendingCount > 0 ? ` (${pendingCount})` : ''}
            </button>
            <Link className="btn btn-secondary" to="/grocery-list/history">Purchase history</Link>
            {outstandingCount > 0 && (
              <button className="btn btn-danger" type="button" onClick={onClear} disabled={disabled}>
                Clear outstanding list
              </button>
            )}
          </div>
        )}
      </header>

      <FloatingAction anchorRef={addButtonRef} alwaysVisible={isMobile}>
        <MobileActionsMenu label="Quick add grocery items" className="grocery-floating-actions"
          buttonRef={floatingButtonRef}
          triggerClassName="btn btn-primary floating-action-trigger"
          triggerIcon={<Plus aria-hidden="true" />}
          items={[
            { kind: 'button', label: 'Add items', disabled: !canAdd || disabled, onClick: () => onAdd(true) },
            { kind: 'button', label: 'Common items', onClick: () => onOpenCommonItems(true) },
            { kind: 'button', label: pendingCount > 0 ? `Pending items (${pendingCount})` : 'Pending items', onClick: () => onOpenPendingItems(true) },
          ]}
        />
      </FloatingAction>

      <div className="grocery-list-controls">
        <label className="grocery-store-select" htmlFor="grocery-store">
          <span>Group for store</span>
          <select
            id="grocery-store"
            value={selectedStoreId ?? ''}
            onChange={(event) => onSelectStore(event.currentTarget.value)}
          >
            <option value="">Choose a store</option>
            {stores.map((store) => <option value={store.id} key={store.id}>{store.name}</option>)}
          </select>
        </label>
        {storeError && (
          <p className="grocery-inline-error" role="alert">
            {storeError}
            <button className="btn btn-secondary" type="button" onClick={onRetryStores}>Retry stores</button>
          </p>
        )}
      </div>

      <div className="grocery-list-controls grocery-completed-controls">
        <label className="toggle">
          <input
            type="checkbox"
            checked={showCompleted}
            onChange={(event) => onShowCompletedChange(event.currentTarget.checked)}
          />
          <span id="grocery-completed-label">{showCompleted ? 'Show completed for:' : 'Show completed'}</span>
        </label>
        {showCompleted && (
          <input
            className="grocery-completed-date"
            type="date"
            aria-labelledby="grocery-completed-label"
            value={completedDate}
            onChange={(event) => onCompletedDateChange(event.currentTarget.value)}
          />
        )}
      </div>
    </>
  );
}

export default GroceryListControls;
