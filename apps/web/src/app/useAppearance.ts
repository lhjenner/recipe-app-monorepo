import { useEffect, useLayoutEffect, useState } from 'react';
import { z } from 'zod';

const appearanceSchema = z.enum(['light', 'dark']);
const storageKey = 'recipe-app.appearance';

export type Appearance = z.infer<typeof appearanceSchema>;

interface AppearanceState {
  appearance: Appearance;
  error: string;
}

function readAppearance(): AppearanceState {
  try {
    const stored = window.localStorage.getItem(storageKey);
    if (stored === null) return { appearance: 'light', error: '' };
    const result = appearanceSchema.safeParse(stored);
    return result.success
      ? { appearance: result.data, error: '' }
      : { appearance: 'light', error: 'The saved appearance is invalid. Choose and save an appearance.' };
  } catch {
    return { appearance: 'light', error: 'Could not read the saved appearance in this browser.' };
  }
}

export function useAppearance() {
  const [state, setState] = useState(readAppearance);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = state.appearance;
  }, [state.appearance]);

  useEffect(() => {
    function syncAppearance(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) {
        setState(readAppearance());
      }
    }

    window.addEventListener('storage', syncAppearance);
    return () => window.removeEventListener('storage', syncAppearance);
  }, []);

  function saveAppearance(appearance: Appearance): boolean {
    try {
      window.localStorage.setItem(storageKey, appearance);
      setState({ appearance, error: '' });
      return true;
    } catch {
      setState((current) => ({ ...current, error: 'Could not save appearance in this browser. Please try again.' }));
      return false;
    }
  }

  return { ...state, saveAppearance };
}
