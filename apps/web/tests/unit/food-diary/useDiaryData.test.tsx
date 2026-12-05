import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { useDiaryDay, useDiaryProfiles } from '../../../src/features/food-diary/hooks/useDiaryData';
import {
  getDiaryDay,
  listDiaryProfiles,
  type DiaryDay,
  type DiaryProfile,
} from '../../../src/features/food-diary/services/diaryApi';

vi.mock('../../../src/features/food-diary/services/diaryApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/food-diary/services/diaryApi')>(),
  getDiaryDay: vi.fn(),
  listDiaryProfiles: vi.fn(),
}));

const profile: DiaryProfile = {
  id: '019a0000-0000-7000-8000-000000000001',
  displayName: 'Sample Person',
  archivedAtUtc: null,
  version: 1,
};
const day: DiaryDay = {
  profileId: profile.id,
  date: '2026-12-01',
  weightKg: 80,
  weightVersion: 1,
  weightAverage: { averageKg: 80, availableDays: 1, estimatedDays: 0 },
  previousWeightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
  meals: [],
};

beforeEach(() => {
  vi.mocked(getDiaryDay).mockReset();
  vi.mocked(listDiaryProfiles).mockReset();
  window.localStorage.clear();
});

test('loads remembered profiles and selects a preferred profile after reload', async () => {
  const secondProfile = { ...profile, id: '019a0000-0000-7000-8000-000000000002' };
  window.localStorage.setItem('account-one', secondProfile.id);
  vi.mocked(listDiaryProfiles).mockResolvedValue([profile, secondProfile]);
  const { result } = renderHook(() => useDiaryProfiles('account-one'));

  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.selectedId).toBe(secondProfile.id));
  act(() => result.current.reloadProfiles(profile.id));
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.selectedId).toBe(profile.id));
});

test('does not expose another account’s profiles while its request is pending', async () => {
  vi.mocked(listDiaryProfiles).mockResolvedValueOnce([profile])
    .mockImplementationOnce(() => new Promise(() => {}));
  const { result, rerender } = renderHook(({ key }) => useDiaryProfiles(key), {
    initialProps: { key: 'account-one' },
  });
  await waitFor(() => expect(result.current.selectedId).toBe(profile.id));

  rerender({ key: 'account-two' });
  expect(result.current.profiles).toEqual([]);
  expect(result.current.selectedId).toBe('');
  expect(result.current.loading).toBe(true);
});

test('ignores a late diary response after changing date and clears absent selections', async () => {
  let resolveFirst: ((value: DiaryDay) => void) | undefined;
  vi.mocked(getDiaryDay)
    .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
    .mockResolvedValueOnce({ ...day, date: '2026-11-30', weightKg: 79 });
  const { result, rerender } = renderHook(
    ({ profileId, date }) => useDiaryDay(profileId, date),
    { initialProps: { profileId: profile.id, date: day.date } },
  );
  rerender({ profileId: profile.id, date: '2026-11-30' });
  await waitFor(() => expect(result.current.day?.weightKg).toBe(79));
  await act(async () => { resolveFirst?.(day); });
  expect(result.current.day?.weightKg).toBe(79);

  rerender({ profileId: '', date: day.date });
  expect(result.current.day).toBeNull();
  expect(getDiaryDay).toHaveBeenCalledTimes(2);
});
