import { useCallback, type RefObject } from 'react';
import MobileActionsMenu from '../../../shared/components/MobileActionsMenu';

interface GroceryMobileActionsProps {
  onAdd: () => void;
  onOpenCommonItems: () => void;
  onOpenPendingItems: () => void;
  pendingCount: number;
  onClear: () => void;
  outstandingCount: number;
  disabled: boolean;
  canAdd: boolean;
  addButtonRef: RefObject<HTMLButtonElement | null>;
  commonItemsButtonRef: RefObject<HTMLButtonElement | null>;
  pendingItemsButtonRef: RefObject<HTMLButtonElement | null>;
}

function GroceryMobileActions({
  onAdd, onOpenCommonItems, onOpenPendingItems, onClear, outstandingCount, pendingCount,
  disabled, canAdd, addButtonRef, commonItemsButtonRef, pendingItemsButtonRef,
}: GroceryMobileActionsProps) {
  const setTriggerRef = useCallback((element: HTMLButtonElement | null) => {
    addButtonRef.current = element;
    commonItemsButtonRef.current = element;
    pendingItemsButtonRef.current = element;
  }, [addButtonRef, commonItemsButtonRef, pendingItemsButtonRef]);

  return (
    <MobileActionsMenu label="Grocery List actions" className="grocery-mobile-actions"
      onTriggerRefChange={setTriggerRef}
      items={[
        { kind: 'button', label: 'Add items', disabled: !canAdd || disabled, onClick: onAdd },
        { kind: 'button', label: 'Common items', onClick: onOpenCommonItems },
        { kind: 'button', label: pendingCount > 0 ? `Pending items (${pendingCount})` : 'Pending items', onClick: onOpenPendingItems },
        { kind: 'link', label: 'Purchase history', to: '/grocery-list/history' },
        ...(outstandingCount > 0
          ? [{ kind: 'button' as const, label: 'Clear outstanding list', danger: true, disabled, onClick: onClear }]
          : []),
      ]}
    />
  );
}

export default GroceryMobileActions;
