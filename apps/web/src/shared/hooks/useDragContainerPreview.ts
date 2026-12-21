import { useEffect, useRef, type DragEvent } from 'react';

export function getDragContainer(handle: HTMLElement, selector: string): HTMLElement {
  const container = handle.closest<HTMLElement>(selector);
  if (!container) throw new Error(`Drag container not found: ${selector}`);
  return container;
}

export function setContainerDragImage(event: DragEvent<HTMLElement>, selector: string) {
  const container = getDragContainer(event.currentTarget, selector);
  const rect = container.getBoundingClientRect();
  event.dataTransfer.setDragImage(container, event.clientX - rect.left, event.clientY - rect.top);
}

export function useDragContainerPreview() {
  const preview = useRef<{ element: HTMLElement; offsetX: number; offsetY: number } | null>(null);

  function finish() {
    preview.current?.element.remove();
    preview.current = null;
  }

  useEffect(() => () => {
    preview.current?.element.remove();
  }, []);

  function move(x: number, y: number) {
    if (!preview.current) return;
    preview.current.element.style.left = `${x - preview.current.offsetX}px`;
    preview.current.element.style.top = `${y - preview.current.offsetY}px`;
  }

  function start(source: HTMLElement, x: number, y: number) {
    finish();
    const rect = source.getBoundingClientRect();
    const clone = source.cloneNode(true);
    if (!(clone instanceof HTMLElement)) throw new Error('Could not clone drag container');
    const originalFields = source.querySelectorAll('input, textarea, select');
    const clonedFields = clone.querySelectorAll('input, textarea, select');
    originalFields.forEach((field, index) => {
      const copy = clonedFields[index];
      if (field instanceof HTMLInputElement && copy instanceof HTMLInputElement) {
        copy.value = field.value;
        copy.checked = field.checked;
      } else if (field instanceof HTMLTextAreaElement && copy instanceof HTMLTextAreaElement) {
        copy.value = field.value;
      } else if (field instanceof HTMLSelectElement && copy instanceof HTMLSelectElement) {
        Array.from(field.options).forEach((option, optionIndex) => {
          copy.options[optionIndex].selected = option.selected;
        });
      }
    });
    [clone, ...clone.querySelectorAll('*')].forEach((element) => {
      element.removeAttribute('id');
      element.removeAttribute('for');
      element.removeAttribute('form');
      element.removeAttribute('name');
      element.removeAttribute('data-testid');
      element.removeAttribute('data-dragging');
      element.removeAttribute('data-drop-indicator');
      element.removeAttribute('data-drop-complete');
    });
    const element = document.createElement('div');
    element.className = 'drag-container-preview';
    element.dataset.testid = 'drag-container-preview';
    element.setAttribute('aria-hidden', 'true');
    element.inert = true;
    element.style.width = `${rect.width}px`;
    const styles = getComputedStyle(source);
    element.style.fontFamily = styles.fontFamily;
    element.style.fontSize = styles.fontSize;
    element.style.fontStyle = styles.fontStyle;
    element.style.fontWeight = styles.fontWeight;
    element.style.color = styles.color;
    element.style.overflowWrap = styles.overflowWrap;
    for (let index = 0; index < styles.length; index += 1) {
      const property = styles.item(index);
      if (property.startsWith('--')) element.style.setProperty(property, styles.getPropertyValue(property));
    }
    element.appendChild(clone);
    document.body.appendChild(element);
    preview.current = { element, offsetX: x - rect.left, offsetY: y - rect.top };
    move(x, y);
  }

  return { start, move, finish };
}
