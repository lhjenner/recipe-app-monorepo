import { useEffect, useId, useRef, type ReactNode } from 'react';

export type ConfirmTone = 'primary' | 'danger';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  disabled?: boolean;
  alternativeAction?: { label: string; onClick: () => void };
  onConfirm: () => void;
  onCancel: () => void;
}

function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  disabled = false,
  alternativeAction,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();
  const cancelButton = (
    <button ref={cancelRef} className="btn btn-danger-secondary" type="button" onClick={onCancel} disabled={disabled}>
      {cancelLabel}
    </button>
  );
  const confirmButton = (
    <button className={`btn btn-${tone}`} type="button" onClick={onConfirm} disabled={disabled}>
      {confirmLabel}
    </button>
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
      // Default to the non-destructive choice so a stray Enter never confirms.
      cancelRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className={`confirm-dialog${alternativeAction ? ' confirm-dialog-with-alternative' : ''}`}
      aria-labelledby={titleId}
      aria-describedby={message ? messageId : undefined}
      onCancel={(event) => {
        // Escape: let the owner decide, so the open prop stays the source of truth.
        event.preventDefault();
        if (!disabled) onCancel();
      }}
      onClick={(event) => {
        if (!disabled && event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="confirm-dialog-body">
        <h2 id={titleId} className="confirm-dialog-title">{title}</h2>
        {message && <div id={messageId} className="confirm-dialog-message">{message}</div>}
        <div className="confirm-dialog-actions">
          {confirmButton}
          {cancelButton}
          {alternativeAction && (
            <button className="btn btn-danger" type="button" onClick={alternativeAction.onClick} disabled={disabled}>
              {alternativeAction.label}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}

export default ConfirmDialog;
