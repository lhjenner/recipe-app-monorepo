import { useEffect, useState, type MouseEvent } from 'react';

const desktopNutrition = 1;
const mobileNutrition = 2;
const mobileServing = 4;
let firstEditorMount = true;

function readMask(): number {
  const state: unknown = window.history.state;
  if (state && typeof state === 'object' && 'ingredientAccordionMask' in state) {
    const mask = state.ingredientAccordionMask;
    if (typeof mask === 'number' && Number.isInteger(mask) && mask >= 0 && mask <= 7) {
      return mask;
    }
  }
  return 0;
}

function writeMask(mask: number) {
  const state: unknown = window.history.state;
  const existing = state && typeof state === 'object' && !Array.isArray(state) ? state : {};
  window.history.replaceState({ ...existing, ingredientAccordionMask: mask }, '');
}

export function useIngredientAccordionState() {
  const [restore] = useState(() => {
    const navigation = performance.getEntriesByType('navigation')[0];
    return firstEditorMount && navigation instanceof PerformanceNavigationTiming
      && navigation.type === 'reload' && navigation.name === window.location.href;
  });
  const [initialMask, setInitialMask] = useState(() => restore ? readMask() : 0);
  const [resetVersion, setResetVersion] = useState(0);

  useEffect(() => {
    firstEditorMount = false;
    if (!restore) {
      writeMask(0);
    }
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        setInitialMask(0);
        setResetVersion((current) => current + 1);
        writeMask(0);
      }
    }
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [restore]);

  function remember(bit: number, event: MouseEvent<HTMLElement>) {
    const details = event.currentTarget.closest('details');
    if (!details) {
      throw new Error('Accordion summary must be inside a details element.');
    }
    const mask = readMask();
    writeMask(details.open ? mask & ~bit : mask | bit);
  }

  return {
    resetVersion,
    desktopOpen: Boolean(initialMask & desktopNutrition),
    mobileNutritionOpen: Boolean(initialMask & mobileNutrition),
    mobileServingOpen: Boolean(initialMask & mobileServing),
    rememberDesktop: (event: MouseEvent<HTMLElement>) => remember(desktopNutrition, event),
    rememberMobileNutrition: (event: MouseEvent<HTMLElement>) => remember(mobileNutrition, event),
    rememberMobileServing: (event: MouseEvent<HTMLElement>) => remember(mobileServing, event),
  };
}
