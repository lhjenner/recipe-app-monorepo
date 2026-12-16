import { Carrot, Heading, Plus, Trash2 } from '../../../shared/components/icons';

interface RecipeItemActionsProps {
  onAddIngredient: () => void;
  onAddHeading: () => void;
  onDelete: () => void;
  deleteDisabled: boolean;
}

export default function RecipeItemActions({
  onAddIngredient, onAddHeading, onDelete, deleteDisabled,
}: RecipeItemActionsProps) {
  return (
    <div className="recipe-authoring-item-actions">
      {[
        { label: 'Add ingredient', icon: Carrot, action: onAddIngredient, disabled: false, variant: 'btn-secondary' },
        { label: 'Add heading', icon: Heading, action: onAddHeading, disabled: false, variant: 'btn-secondary' },
        { label: 'Delete item', icon: Trash2, action: onDelete, disabled: deleteDisabled, variant: 'btn-danger-secondary' },
      ].map(({ label, icon: Icon, action, disabled, variant }) => (
        <button
          key={label}
          type="button"
          className={`btn btn-icon ${variant}`}
          aria-label={label}
          disabled={disabled}
          onClick={action}
        >
          <span className="recipe-authoring-item-action-icon" aria-hidden="true">
            <Icon />
            {label !== 'Delete item' && <Plus className="recipe-authoring-item-action-plus" />}
          </span>
          <span className="recipe-authoring-item-action-label">{label}</span>
          <span className="icon-button-tooltip" aria-hidden="true">{label}</span>
        </button>
      ))}
    </div>
  );
}
