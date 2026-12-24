import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { MoreVertical } from 'lucide-react';
import { Link } from 'react-router-dom';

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
  const [isOpen, setIsOpen] = useState(false);
  const actionsId = useId();
  const actionsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !actionsRef.current?.contains(event.target)) setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [buttonRef, isOpen]);

  return (
    <div className="recipe-mobile-actions" ref={actionsRef}>
      <button
        ref={buttonRef}
        type="button"
        className="recipe-mobile-actions-trigger"
        aria-label="Recipe actions"
        aria-expanded={isOpen}
        aria-controls={isOpen ? actionsId : undefined}
        onClick={() => setIsOpen((open) => !open)}
      >
        <MoreVertical aria-hidden="true" />
      </button>
      {isOpen && (
        <div id={actionsId} className="recipe-mobile-actions-menu" role="group" aria-label="Recipe actions">
          <Link className="flyout-navigation-link recipe-mobile-action-item"
            to={`/recipes/${recipeId}/edit`} state={{ from: editState }} onClick={() => setIsOpen(false)}>
            Edit
          </Link>
          {!isArchived && (
            <>
              <button className="flyout-navigation-link recipe-mobile-action-item" type="button"
                disabled={isSaving}
                onClick={() => { setIsOpen(false); buttonRef.current?.focus(); onFavourite(); }}>
                {isFavourite ? 'Remove Favourite' : 'Add Favourite'}
              </button>
              <button className="flyout-navigation-link recipe-mobile-action-item" type="button"
                disabled={groceryLocked}
                onClick={() => { setIsOpen(false); buttonRef.current?.focus(); openReview(); }}>
                Add to Grocery List
              </button>
              <button className="flyout-navigation-link recipe-mobile-action-item" type="button"
                disabled={groceryLocked || !hasOutstandingAddition}
                onClick={() => { setIsOpen(false); buttonRef.current?.focus(); openReview('remove'); }}>
                Remove from Grocery List
              </button>
            </>
          )}
          <button className={`flyout-navigation-link recipe-mobile-action-item${isArchived ? '' : ' recipe-mobile-action-danger'}`} type="button"
            disabled={isSaving}
            onClick={() => { setIsOpen(false); buttonRef.current?.focus(); onArchive(); }}>
            {isArchived ? 'Restore' : 'Archive'}
          </button>
        </div>
      )}
    </div>
  );
}

export default RecipeMobileActions;
