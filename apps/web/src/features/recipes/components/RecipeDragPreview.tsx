import { createPortal } from 'react-dom';
import { GripVertical } from '../../../shared/components/icons';

export default function RecipeDragPreview({ x, y, label }: { x: number; y: number; label: string }) {
  return createPortal(
    <div
      className="recipe-authoring-drag-preview"
      data-testid="recipe-drag-preview"
      aria-hidden="true"
      style={{
        left: Math.max(8, Math.min(x - 90, window.innerWidth - 188)),
        top: Math.max(8, Math.min(y - 70, window.innerHeight - 60)),
      }}
    >
      <GripVertical />
      <span>{label}</span>
    </div>,
    document.body,
  );
}
