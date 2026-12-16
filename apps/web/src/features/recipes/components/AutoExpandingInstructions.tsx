import { useLayoutEffect, useRef } from 'react';

interface AutoExpandingInstructionsProps {
  value: string;
  onChange: (value: string) => void;
}

function resizeInstructions(element: HTMLTextAreaElement) {
  if (element.getBoundingClientRect().width === 0) return;

  const styles = getComputedStyle(element);
  const minimum = Number.parseFloat(styles.minHeight);
  const increment = 2 * Number.parseFloat(styles.lineHeight);
  const borders = Number.parseFloat(styles.borderTopWidth) + Number.parseFloat(styles.borderBottomWidth);
  const previousHeight = element.getBoundingClientRect().height;
  const previousTransition = element.style.transition;

  // Measure from the minimum, then restore the current height before animating.
  element.style.transition = 'none';
  element.style.height = `${minimum}px`;
  const requiredHeight = element.scrollHeight + borders;
  const height = minimum + Math.ceil(Math.max(0, requiredHeight - minimum) / increment) * increment;
  element.style.height = `${previousHeight}px`;
  void element.offsetHeight;
  element.style.transition = previousTransition;
  element.style.height = `${height}px`;
}

function AutoExpandingInstructions({ value, onChange }: AutoExpandingInstructionsProps) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    if (ref.current) resizeInstructions(ref.current);
  }, [value]);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    let previousWidth = 0;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width !== previousWidth) {
        previousWidth = entry.contentRect.width;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => resizeInstructions(element));
      }
    });
    const handleFontsLoaded = () => resizeInstructions(element);
    observer.observe(element);
    document.fonts.addEventListener('loadingdone', handleFontsLoaded);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', handleFontsLoaded);
      cancelAnimationFrame(frame);
    };
  }, []);

  return <textarea ref={ref} value={value} onChange={(event) => onChange(event.currentTarget.value)} />;
}

export default AutoExpandingInstructions;
