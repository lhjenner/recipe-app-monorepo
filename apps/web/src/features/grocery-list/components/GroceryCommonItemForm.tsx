import { useId, useState } from 'react';
import LookupTypeahead from '../../ingredients/components/LookupTypeahead';
import { toTitleCase } from '../../../shared/utils/titleCase';
import { useGroceryIngredientOptions } from '../hooks/useGroceryIngredientOptions';
import type { GrocerySavedItemCreateCommand } from '../services/groceryListApi';
import GroceryQuantityStepper from './GroceryQuantityStepper';

interface GroceryCommonItemFormProps {
  disabled: boolean;
  kindLabel?: 'Common' | 'Pending';
  formId?: string;
  onCreate: (command: GrocerySavedItemCreateCommand, onSuccess: () => void) => void;
}

function GroceryCommonItemForm({
  disabled,
  kindLabel = 'Common',
  formId = 'grocery-common-item-form',
  onCreate,
}: GroceryCommonItemFormProps) {
  const [name, setName] = useState('');
  const [ingredientId, setIngredientId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('1');
  const [validationError, setValidationError] = useState<string | null>(null);
  const quantityId = useId();
  const ingredientOptions = useGroceryIngredientOptions(name);
  const eligibleIngredients = ingredientOptions.items.filter((item) =>
    !item.excludeFromGroceryList && !item.archived);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled) return;
    const cleanName = toTitleCase(name.trim().replaceAll(/\s+/g, ' '));
    const parsedQuantity = Number(quantity);
    if (!cleanName || !Number.isInteger(parsedQuantity) || parsedQuantity < 1 || parsedQuantity > 9999) {
      setValidationError('Enter an item name and a whole-number quantity from 1 to 9,999.');
      return;
    }

    setValidationError(null);
    onCreate({
      commandId: crypto.randomUUID(),
      name: cleanName,
      quantity: parsedQuantity,
      ingredientId,
    }, () => {
      setName('');
      setIngredientId(null);
      setQuantity('1');
    });
  }

  return (
    <form id={formId} className="grocery-common-item-form" onSubmit={submit} noValidate>
      <h3>Save a {kindLabel} Item</h3>
      {validationError && <p className="grocery-inline-error" role="alert">{validationError}</p>}
      <div className={`grocery-entry-name${ingredientId ? ' is-linked' : ''}`}>
        <LookupTypeahead
          label="Name"
          accessibleLabel="Name"
          options={eligibleIngredients}
          value={name}
          selectedId={ingredientId}
          maxLength={200}
          disabled={disabled}
          onChange={(selectedId, value) => {
            setName(value);
            setIngredientId(selectedId);
            setValidationError(null);
          }}
        />
        {ingredientId && (
          <span
            className="grocery-linked-ingredient"
            role="img"
            aria-label="Linked to existing Ingredient"
            title="Linked to existing Ingredient"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <path d="m5 12 4 4L19 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        )}
      </div>
      {ingredientOptions.error && <p className="grocery-inline-error" role="alert">{ingredientOptions.error}</p>}
      <div className="grocery-form-field">
        <label htmlFor={quantityId}>Quantity</label>
        <GroceryQuantityStepper id={quantityId} value={quantity} disabled={disabled} onChange={setQuantity} />
      </div>
    </form>
  );
}

export default GroceryCommonItemForm;
