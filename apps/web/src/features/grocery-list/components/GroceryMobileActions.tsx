import { useCallback, type RefObject } from 'react';
import MobileActionsMenu from '../../../shared/components/MobileActionsMenu';

interface GroceryMobileActionsProps {
  onAdd: () => void;
  onOpenCommonItems: () => void;
  onClear: () => void;
  outstandingCount: number;
  disabled: boolean;
  canAdd: boolean;
  addButtonRef: RefObject<HTMLButtonElement | null>;
  commonItemsButtonRef: RefObject<HTMLButtonElement | null>;
}

function GroceryMobileActions({
  onAdd, onOpenCommonItems, onClear, outstandingCount, disabled, canAdd, addButtonRef, commonItemsButtonRef,
}: GroceryMobileActionsProps) {
  const setTriggerRef = useCallback((element: HTMLButtonElement | null) => {
    addButtonRef.current = element;
    commonItemsButtonRef.current = element;
  }, [addButtonRef, commonItemsButtonRef]);

  return (
    <MobileActionsMenu label="Grocery List actions" className="grocery-mobile-actions"
      onTriggerRefChange={setTriggerRef}
      items={[
        { kind: 'button', label: 'Add items', disabled: !canAdd || disabled, onClick: onAdd },
        { kind: 'button', label: 'Common items', onClick: onOpenCommonItems },
        { kind: 'link', label: 'Purchase history', to: '/grocery-list/history' },
        ...(outstandingCount > 0
          ? [{ kind: 'button' as const, label: 'Clear outstanding list', danger: true, disabled, onClick: onClear }]
          : []),
      ]}
    />
  );
}

export default GroceryMobileActions;
