import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { MoreVertical } from 'lucide-react';
import { Link } from 'react-router-dom';

type MobileAction =
  | { kind: 'link'; label: string; to: string; state?: unknown }
  | { kind: 'button'; label: string; onClick: () => void; disabled?: boolean; danger?: boolean };

interface MobileActionsMenuProps {
  label: string;
  className: string;
  buttonRef?: RefObject<HTMLButtonElement | null>;
  onTriggerRefChange?: (element: HTMLButtonElement | null) => void;
  triggerClassName?: string;
  triggerIcon?: ReactNode;
  items: MobileAction[];
}

function MobileActionsMenu({
  label, className, buttonRef, onTriggerRefChange, triggerClassName, triggerIcon, items,
}: MobileActionsMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const actionsId = useId();
  const actionsRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const setTriggerRef = useCallback((element: HTMLButtonElement | null) => {
    triggerRef.current = element;
    if (buttonRef) buttonRef.current = element;
    onTriggerRefChange?.(element);
  }, [buttonRef, onTriggerRefChange]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !actionsRef.current?.contains(event.target)) setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div className={`mobile-actions ${className}`} ref={actionsRef}>
      <button
        ref={setTriggerRef}
        type="button"
        className={triggerClassName ?? 'mobile-actions-trigger'}
        aria-label={label}
        aria-expanded={isOpen}
        aria-controls={isOpen ? actionsId : undefined}
        onClick={() => setIsOpen((open) => !open)}
      >
        {triggerIcon ?? <MoreVertical aria-hidden="true" />}
      </button>
      {isOpen && (
        <div id={actionsId} className="mobile-actions-menu" role="group" aria-label={label}>
          {items.map((item) => item.kind === 'link' ? (
            <Link key={item.label} className="flyout-navigation-link mobile-action-item"
              to={item.to} state={item.state} onClick={() => setIsOpen(false)}>
              {item.label}
            </Link>
          ) : (
            <button key={item.label}
              className={`flyout-navigation-link mobile-action-item${item.danger ? ' mobile-action-danger' : ''}`}
              type="button" disabled={item.disabled}
              onClick={() => { setIsOpen(false); triggerRef.current?.focus(); item.onClick(); }}>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default MobileActionsMenu;
