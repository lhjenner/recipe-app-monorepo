import { useEffect, useRef, useState } from 'react';
import { getCommonItems, type GrocerySavedItem } from '../services/groceryListApi';

const POLL_INTERVAL_MS = 15_000;

export interface CommonItemsState {
  data: GrocerySavedItem[] | null;
  isLoading: boolean;
  error: string | null;
  isStale: boolean;
  lastSuccessfulAt: Date | null;
  updateCount: number;
  reload: () => void;
}

export function useCommonItems(): CommonItemsState {
  const [data, setData] = useState<GrocerySavedItem[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [lastSuccessfulAt, setLastSuccessfulAt] = useState<Date | null>(null);
  const [updateCount, setUpdateCount] = useState(0);
  const refreshRef = useRef<(() => void) | null>(null);
  const hasDataRef = useRef(false);

  useEffect(() => {
    let active = true;
    let intervalId: number | null = null;
    let controller: AbortController | null = null;
    let requestInFlight = false;
    let previousSnapshot: string | null = null;

    function retireRequest() {
      controller?.abort();
      controller = null;
      requestInFlight = false;
    }

    function clearIntervalTimer() {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    }

    function startInterval() {
      if (intervalId === null && document.visibilityState === 'visible') {
        intervalId = window.setInterval(() => void refresh(), POLL_INTERVAL_MS);
      }
    }

    async function refresh() {
      if (!active || document.visibilityState !== 'visible' || requestInFlight) {
        return;
      }

      requestInFlight = true;
      const requestController = new AbortController();
      controller = requestController;
      setIsLoading(!hasDataRef.current);
      try {
        const next = await getCommonItems(requestController.signal);
        if (!active || requestController.signal.aborted) {
          return;
        }

        const snapshot = JSON.stringify(next);
        if (previousSnapshot !== null && previousSnapshot !== snapshot) {
          setUpdateCount((count) => count + 1);
        }
        previousSnapshot = snapshot;
        hasDataRef.current = true;
        setData(next);
        setError(null);
        setIsStale(false);
        setLastSuccessfulAt(new Date());
      } catch (requestError: unknown) {
        if (active && !requestController.signal.aborted) {
          setError(requestError instanceof Error
            ? requestError.message
            : 'Unable to load Common Items. Please try again.');
          setIsStale(true);
        }
      } finally {
        if (controller === requestController) {
          controller = null;
          requestInFlight = false;
          if (active) {
            setIsLoading(false);
          }
        }
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'hidden') {
        clearIntervalTimer();
        retireRequest();
        return;
      }

      void refresh();
      startInterval();
    }

    function handleOnline() {
      retireRequest();
      void refresh();
      startInterval();
    }

    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted && document.visibilityState === 'visible') {
        void refresh();
        startInterval();
      }
    }

    function handleFocus() {
      void refresh();
    }

    refreshRef.current = () => {
      retireRequest();
      void refresh();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('focus', handleFocus);
    if (document.visibilityState === 'visible') {
      void refresh();
      startInterval();
    }

    return () => {
      active = false;
      refreshRef.current = null;
      clearIntervalTimer();
      retireRequest();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  return {
    data,
    isLoading,
    error,
    isStale,
    lastSuccessfulAt,
    updateCount,
    reload: () => refreshRef.current?.(),
  };
}
