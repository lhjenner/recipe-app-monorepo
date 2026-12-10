import { useEffect, useRef, type ReactNode, type RefObject } from 'react';

interface ModalContainerProps {
  labelledBy: string;
  className: string;
  initialFocusSelector?: string;
  returnFocusRef?: RefObject<HTMLElement | null>;
  locked: boolean;
  closeOnBackdrop?: boolean;
  onClose: () => void;
  children: ReactNode;
}

function restoreFocus(ref: RefObject<HTMLElement | null> | undefined, previousFocus: Element | null) {
  const target = ref?.current ?? previousFocus;
  if (target instanceof HTMLElement && target.isConnected) target.focus();
}

function ModalContainer({
  labelledBy, className, initialFocusSelector, returnFocusRef, locked, closeOnBackdrop = false, onClose, children,
}: ModalContainerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current!;
    const previousFocus = document.activeElement;
    dialog.showModal();
    if (initialFocusSelector) {
      dialog.querySelector<HTMLElement>(initialFocusSelector)?.focus();
    }
    return () => {
      dialog.close();
      restoreFocus(returnFocusRef, previousFocus);
    };
  }, [initialFocusSelector, returnFocusRef]);

  return (
    <dialog
      ref={dialogRef}
      className={className}
      aria-modal="true"
      aria-labelledby={labelledBy}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!locked) {
          onClose();
        }
      }}
      onClick={(event) => {
        if (closeOnBackdrop && !locked && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      {children}
    </dialog>
  );
}

export default ModalContainer;
