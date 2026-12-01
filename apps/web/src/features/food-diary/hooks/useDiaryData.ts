import { useEffect, useState } from 'react';
import {
  DiaryApiError,
  getDiaryDay,
  listDiaryProfiles,
  type DiaryDay,
  type DiaryProfile,
} from '../services/diaryApi';

export function useDiaryProfiles(preferenceKey: string) {
  const [reload, setReload] = useState<{ token: number; preferredId?: string }>({ token: 0 });
  const [selection, setSelection] = useState<{ preferenceKey: string; id: string } | null>(null);
  const [result, setResult] = useState<{
    key: string;
    profiles: DiaryProfile[];
    selectedId: string;
    error: string;
  } | null>(null);
  const requestKey = JSON.stringify([preferenceKey, reload.token, reload.preferredId]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const profiles = await listDiaryProfiles(true);
        if (!active) return;
        const remembered = reload.preferredId ?? window.localStorage.getItem(preferenceKey);
        const activeProfiles = profiles.filter((profile) => profile.archivedAtUtc === null);
        const selectedId = activeProfiles.find((profile) => profile.id === remembered)?.id
          ?? activeProfiles[0]?.id ?? '';
        setResult({ key: requestKey, profiles, selectedId, error: '' });
      } catch (caught) {
        if (active) {
          setResult({
            key: requestKey,
            profiles: [],
            selectedId: '',
            error: caught instanceof DiaryApiError ? caught.message : 'Could not load profiles.',
          });
        }
      }
    }
    void load();
    return () => { active = false; };
  }, [preferenceKey, reload.preferredId, requestKey]);

  const current = result?.key === requestKey ? result : null;
  const selectedId = current
    ? current.profiles.find((profile) => profile.id === selection?.id
      && selection.preferenceKey === preferenceKey && profile.archivedAtUtc === null)?.id
      ?? current.selectedId
    : '';

  return {
    profiles: current?.profiles ?? [],
    selectedId,
    loading: current === null,
    error: current?.error ?? '',
    selectProfile: (id: string) => {
      setSelection({ preferenceKey, id });
      window.localStorage.setItem(preferenceKey, id);
    },
    reloadProfiles: (preferredId?: string) => {
      setSelection(null);
      setReload((previous) => ({ token: previous.token + 1, preferredId }));
    },
  };
}

export function useDiaryDay(profileId: string, date: string) {
  const [reloadToken, setReloadToken] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    day: DiaryDay | null;
    error: string;
  } | null>(null);
  const requestKey = JSON.stringify([profileId, date, reloadToken]);

  useEffect(() => {
    if (!profileId) return;
    let active = true;
    void getDiaryDay(profileId, date)
      .then((day) => {
        if (active) setResult({ key: requestKey, day, error: '' });
      })
      .catch((caught: unknown) => {
        if (active) {
          setResult({
            key: requestKey,
            day: null,
            error: caught instanceof DiaryApiError ? caught.message : 'Could not load the diary.',
          });
        }
      });
    return () => { active = false; };
  }, [profileId, date, requestKey]);

  const current = profileId && result?.key === requestKey ? result : null;
  return {
    day: current?.day ?? null,
    error: current?.error ?? '',
    reloadDay: () => setReloadToken((token) => token + 1),
  };
}
