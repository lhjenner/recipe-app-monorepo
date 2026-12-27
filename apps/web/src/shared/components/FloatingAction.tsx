import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

interface FloatingActionProps {
  anchorRef: RefObject<HTMLElement | null>;
  alwaysVisible?: boolean;
  children: ReactNode;
}

function FloatingAction({ anchorRef, alwaysVisible = false, children }: FloatingActionProps) {
  const [anchorHidden, setAnchorHidden] = useState(false);
  const floatingRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (alwaysVisible) return;
    const anchor = anchorRef.current;
    if (!anchor) return;

    const header = document.querySelector<HTMLElement>('.app-header');
    let observer: IntersectionObserver;
    const observe = () => {
      observer?.disconnect();
      const headerHeight = header?.getBoundingClientRect().height ?? 0;
      observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting && floatingRef.current?.contains(document.activeElement)) {
          anchor.focus({ preventScroll: true });
        }
        setAnchorHidden(!entry.isIntersecting);
      }, { rootMargin: `-${headerHeight}px 0px 0px 0px` });
      observer.observe(anchor);
    };

    observe();
    const headerObserver = header ? new ResizeObserver(observe) : null;
    if (header) headerObserver?.observe(header);
    return () => {
      observer.disconnect();
      headerObserver?.disconnect();
    };
  }, [anchorRef, alwaysVisible]);

  if (!alwaysVisible && !anchorHidden) return null;
  return <div className="floating-action" ref={floatingRef}>{children}</div>;
}

export default FloatingAction;
