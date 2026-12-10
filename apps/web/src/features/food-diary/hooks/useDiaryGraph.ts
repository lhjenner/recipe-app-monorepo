import { useEffect, useState, type RefObject } from 'react';
import {
  DiaryApiError,
  getDiaryGraph,
  type DiaryGraph,
  type DiaryGraphMode,
} from '../services/diaryApi';

export function useDiaryGraph(
  profileId: string,
  mode: DiaryGraphMode,
  from: string,
  to: string,
  cache: RefObject<Map<string, DiaryGraph>>,
) {
  const key = JSON.stringify([profileId, mode, from, to]);
  const [result, setResult] = useState<{
    key: string;
    data: DiaryGraph | null;
    error: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => {
        const cached = cache.current.get(key);
        if (cached) return cached;
        return getDiaryGraph(profileId, mode, from, to, controller.signal);
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.profileId !== profileId || data.mode !== mode || data.from !== from || data.to !== to) {
          throw new DiaryApiError('The graph response did not match the requested profile and range.', 502);
        }
        cache.current.set(key, data);
        if (active) setResult({ key, data, error: '' });
      })
      .catch((caught: unknown) => {
        if (active && !controller.signal.aborted) {
          setResult({
            key,
            data: null,
            error: caught instanceof DiaryApiError ? caught.message : 'Could not load the graph.',
          });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [cache, from, key, mode, profileId, to]);

  const current = result?.key === key ? result : null;
  const previousData = current === null && result?.data?.profileId === profileId
    && result.data.mode === mode ? result.data : null;
  return {
    data: current?.data ?? null,
    previousData,
    error: current?.error ?? '',
    loading: current === null,
  };
}
