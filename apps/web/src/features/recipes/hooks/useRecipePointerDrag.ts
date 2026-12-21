import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { getDragContainer, useDragContainerPreview } from '../../../shared/hooks/useDragContainerPreview';
import { getRecipeDropTarget, type RecipeDrag, type RecipeDropTarget } from './useRecipeDropFeedback';
import type { RecipeWriteStep } from '../services/recipesApi';

interface Options {
  isMobile: boolean;
  steps: RecipeWriteStep[];
  onStart: (payload: RecipeDrag) => void;
  onTarget: (target: RecipeDropTarget | null) => void;
  onDrop: (payload: RecipeDrag, target: RecipeDropTarget) => void;
  onFinish: () => void;
}

export function useRecipePointerDrag(options: Options) {
  const latest = useRef(options);
  const gesture = useRef<{
    pointerId: number; payload: RecipeDrag; x: number; y: number;
  } | null>(null);
  const [isActive, setIsActive] = useState(false);
  const preview = useDragContainerPreview();

  useEffect(() => { latest.current = options; });

  useEffect(() => {
    if (!isActive) return;
    let frame: number;
    let previousTime: number | null = null;
    function scroll(time: number) {
      const active = gesture.current;
      if (!active) return;
      const elapsed = previousTime === null ? 0 : Math.min(time - previousTime, 32);
      previousTime = time;
      const topEdge = 110;
      const bottomEdge = window.innerHeight - 65;
      const speed = active.y < topEdge
        ? -Math.min(1, (topEdge - active.y) / 65)
        : active.y > bottomEdge ? Math.min(1, (active.y - bottomEdge) / 65) : 0;
      if (speed) {
        window.scrollBy({ top: speed * elapsed * 0.6, behavior: 'instant' });
        updateTarget(active);
      }
      frame = window.requestAnimationFrame(scroll);
    }
    frame = window.requestAnimationFrame(scroll);
    return () => window.cancelAnimationFrame(frame);
  }, [isActive]);

  function updateTarget(active: NonNullable<typeof gesture.current>) {
    const target = getRecipeDropTarget(
      document.elementFromPoint(active.x, active.y), active.y, active.payload, latest.current.steps,
    );
    latest.current.onTarget(target);
    return target;
  }

  function start(event: PointerEvent<HTMLButtonElement>, payload: RecipeDrag) {
    if ((!latest.current.isMobile && event.pointerType === 'mouse')
      || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const container = getDragContainer(
      event.currentTarget,
      payload.kind === 'step' ? '.recipe-authoring-step-container' : '.recipe-authoring-item',
    );
    preview.start(container, event.clientX, event.clientY);
    gesture.current = { pointerId: event.pointerId, payload, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    latest.current.onStart(payload);
    setIsActive(true);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    active.x = event.clientX;
    active.y = event.clientY;
    preview.move(active.x, active.y);
    updateTarget(active);
  }

  function cancel(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    preview.finish();
    setIsActive(false);
    latest.current.onFinish();
  }

  function end(event: PointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    active.x = event.clientX;
    active.y = event.clientY;
    const target = updateTarget(active);
    if (target) latest.current.onDrop(active.payload, target);
    cancel(event);
  }

  return { start, move, end, cancel };
}
