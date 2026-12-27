import { useId } from 'react';
import { Trash2 } from '../../../shared/components/icons';
import { toTitleCase } from '../../../shared/utils/titleCase';
import type { GrocerySavedItem } from '../services/groceryListApi';

interface GroceryCommonItemRowProps {
  item: GrocerySavedItem;
  kindLabel?: 'Common' | 'Pending';
  selected: boolean;
  quantity: string;
  latestQuantity?: number | null;
  disabled: boolean;
  onSelect: (selected: boolean) => void;
  onQuantityChange: (quantity: string) => void;
  onQuantityCommit: (quantity: number) => void;
  onDelete: () => void;
}

function GroceryCommonItemRow({
  item,
  kindLabel = 'Common',
  selected,
  quantity,
  latestQuantity,
  disabled,
  onSelect,
  onQuantityChange,
  onQuantityCommit,
  onDelete,
}: GroceryCommonItemRowProps) {
  const quantityId = useId();
  const name = toTitleCase(item.name);
  const parsedQuantity = Number(quantity);
  const validQuantity = Number.isInteger(parsedQuantity) && parsedQuantity >= 1 && parsedQuantity <= 9999;

  function stepQuantity(amount: -1 | 1) {
    if (!validQuantity) return;
    const next = parsedQuantity + amount;
    if (next < 1 || next > 9999) return;
    onQuantityChange(String(next));
    onQuantityCommit(next);
  }

  function commitQuantity() {
    if (validQuantity) {
      onQuantityCommit(parsedQuantity);
    }
  }

  return (
    <li className="grocery-common-item">
      <label className="grocery-common-item-select">
        <input
          type="checkbox"
          checked={selected}
          disabled={disabled}
          onChange={(event) => onSelect(event.currentTarget.checked)}
          aria-label={`Select ${name}`}
        />
        <span>{name}</span>
      </label>
      <div className="grocery-common-item-quantity">
        <div className="grocery-quantity-stepper">
          <button
            className="btn btn-secondary"
            type="button"
            aria-label={`Decrease quantity for ${name}`}
            disabled={disabled || !validQuantity || parsedQuantity <= 1}
            onClick={() => stepQuantity(-1)}
          >
            -
          </button>
          <input
            id={quantityId}
            type="number"
            min="1"
            max="9999"
            step="1"
            inputMode="numeric"
            aria-label={`Quantity for ${name}`}
            value={quantity}
            disabled={disabled}
            onChange={(event) => onQuantityChange(event.currentTarget.value)}
            onBlur={commitQuantity}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
          <button
            className="btn btn-secondary"
            type="button"
            aria-label={`Increase quantity for ${name}`}
            disabled={disabled || !validQuantity || parsedQuantity >= 9999}
            onClick={() => stepQuantity(1)}
          >
            +
          </button>
        </div>
        {!validQuantity && (
          <span className="grocery-inline-error" role="alert">
            Enter a whole-number quantity from 1 to 9,999.
          </span>
        )}
        {latestQuantity !== undefined && (
          <span>
            {latestQuantity === null ? 'Deleted elsewhere' : `Latest saved quantity: ${latestQuantity}`}
          </span>
        )}
      </div>
      <button
        className="btn btn-danger-secondary btn-responsive-icon"
        type="button"
        aria-label={`Delete ${name} from ${kindLabel} Items`}
        disabled={disabled}
        onClick={onDelete}
      >
        <Trash2 aria-hidden="true" />
        <span className="icon-button-label">Delete</span>
      </button>
    </li>
  );
}

export default GroceryCommonItemRow;
