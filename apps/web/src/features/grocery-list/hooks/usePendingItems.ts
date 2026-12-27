import { useEffect, useRef, useState } from 'react';
import { getPendingItems, type GrocerySavedItem } from '../services/groceryListApi';

const POLL_INTERVAL_MS = 15_000;

export function usePendingItems() {
  const [data, setData] = useState<GrocerySavedItem[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isStale, setIsStale] = useState(false);
  const refreshRef = useRef<(() => void) | null>(null);
  const hasDataRef = useRef(false);

  useEffect(() => {
    let active = true;
    let intervalId: number | null = null;
    let controller: AbortController | null = null;
    let requestInFlight = false;

    function clearIntervalTimer() {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    }
    function retireRequest() {
      controller?.abort();
      controller = null;
      requestInFlight = false;
    }
    async function refresh() {
      if (!active || document.visibilityState !== 'visible' || requestInFlight) return;
      requestInFlight = true;
      const requestController = new AbortController();
      controller = requestController;
      setIsLoading(!hasDataRef.current);
      try {
        const next = await getPendingItems(requestController.signal);
        if (!active || requestController.signal.aborted) return;
        hasDataRef.current = true;
        setData(next);
        setError(null);
        setIsStale(false);
      } catch (requestError: unknown) {
        if (active && !requestController.signal.aborted) {
          setError(requestError instanceof Error
            ? requestError.message
            : 'Unable to load Pending Items. Please try again.');
          setIsStale(true);
        }
      } finally {
        if (controller === requestController) {
          controller = null;
          requestInFlight = false;
          if (active) setIsLoading(false);
        }
      }
    }
    function startInterval() {
      if (intervalId === null && document.visibilityState === 'visible') {
        intervalId = window.setInterval(() => void refresh(), POLL_INTERVAL_MS);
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
    function handleFocus() {
      void refresh();
    }
    refreshRef.current = () => {
      retireRequest();
      void refresh();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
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
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  return {
    data,
    isLoading,
    error,
    isStale,
    reload: () => refreshRef.current?.(),
  };
}
