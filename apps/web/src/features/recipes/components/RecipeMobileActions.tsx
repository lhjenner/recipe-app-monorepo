import { type RefObject } from 'react';
import MobileActionsMenu from '../../../shared/components/MobileActionsMenu';

interface RecipeMobileActionsProps {
  recipeId: string;
  editState: unknown;
  isArchived: boolean;
  isFavourite: boolean;
  isSaving: boolean;
  hasOutstandingAddition: boolean;
  groceryLocked: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onFavourite: () => void;
  onArchive: () => void;
  openReview: (intent?: 'add' | 'remove') => void;
}

function RecipeMobileActions({
  recipeId, editState, isArchived, isFavourite, isSaving, hasOutstandingAddition,
  groceryLocked, buttonRef, onFavourite, onArchive, openReview,
}: RecipeMobileActionsProps) {
  return (
    <MobileActionsMenu label="Recipe actions" className="recipe-mobile-actions" buttonRef={buttonRef}
      items={[
        { kind: 'link', label: 'Edit', to: `/recipes/${recipeId}/edit`, state: { from: editState } },
        ...(!isArchived ? [
          { kind: 'button' as const, label: isFavourite ? 'Remove Favourite' : 'Add Favourite',
            disabled: isSaving, onClick: onFavourite },
          { kind: 'button' as const, label: 'Add to Grocery List',
            disabled: groceryLocked, onClick: () => openReview() },
          { kind: 'button' as const, label: 'Remove from Grocery List',
            disabled: groceryLocked || !hasOutstandingAddition, onClick: () => openReview('remove') },
        ] : []),
        { kind: 'button', label: isArchived ? 'Restore' : 'Archive', danger: !isArchived,
          disabled: isSaving, onClick: onArchive },
      ]}
    />
  );
}

export default RecipeMobileActions;
