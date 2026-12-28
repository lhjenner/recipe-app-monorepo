import type { KeyboardEvent } from 'react';

export function trapFlyoutFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab') {
    return;
  }

  const focusableElements = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)'),
  );
  const firstFocusableElement = focusableElements[0];
  const lastFocusableElement = focusableElements.at(-1);

  if (!firstFocusableElement || !lastFocusableElement) {
    return;
  }

  if (event.shiftKey && document.activeElement === firstFocusableElement) {
    event.preventDefault();
    lastFocusableElement.focus();
  } else if (!event.shiftKey && document.activeElement === lastFocusableElement) {
    event.preventDefault();
    firstFocusableElement.focus();
  }
}
