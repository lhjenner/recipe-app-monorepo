import { z } from 'zod';
import { apiFetch } from '../../../shared/services/apiClient';

const profileSchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  archivedAtUtc: z.iso.datetime({ offset: true }).nullable(),
  version: z.number().int().nonnegative(),
});

const profileListSchema = z.object({
  profiles: z.array(profileSchema),
});

const entrySchema = z.object({
  id: z.uuid(),
  kind: z.enum(['ingredient', 'recipe', 'freeText']),
  ingredientId: z.uuid().nullable(),
  recipeId: z.uuid().nullable(),
  displayDescription: z.string(),
  requestedAmountJson: z.string(),
  energySnapshotJson: z.string().nullable(),
  completeness: z.string(),
  calculationSnapshotJson: z.string(),
  version: z.number().int().nonnegative(),
});

const mealSchema = z.object({
  id: z.uuid(),
  diaryDate: z.iso.date(),
  localTime: z.string(),
  mealNumber: z.number().int().positive(),
  version: z.number().int().nonnegative(),
  entries: z.array(entrySchema),
});

const weightAverageSchema = z.object({
  averageKg: z.number().positive().nullable(),
  availableDays: z.number().int().min(0).max(7),
  estimatedDays: z.number().int().min(0).max(7),
}).refine((average) =>
  average.estimatedDays <= average.availableDays
  && (average.availableDays === 0) === (average.averageKg === null));

const daySchema = z.object({
  profileId: z.uuid(),
  date: z.iso.date(),
  weightKg: z.number().nullable(),
  weightVersion: z.number().int().nonnegative().nullable(),
  weightAverage: weightAverageSchema,
  meals: z.array(mealSchema),
});

export type DiaryProfile = z.infer<typeof profileSchema>;
export type DiaryDay = z.infer<typeof daySchema>;

export class DiaryApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, status: number, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = 'DiaryApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function readProblem(response: Response, fallback: string): Promise<DiaryApiError> {
  const problem = await response.json().catch(() => null);
  const errors = problem && typeof problem === 'object'
    ? (problem as { errors?: Record<string, string[]> }).errors ?? {}
    : {};
  const detail = problem && typeof problem === 'object'
    ? (problem as { title?: string; detail?: string }).detail
      ?? Object.values(errors).flat()[0]
      ?? (problem as { title?: string }).title
    : null;
  return new DiaryApiError(detail ?? fallback, response.status, errors);
}

async function send(path: string, method: string, body?: object): Promise<Response> {
  try {
    return await apiFetch(path, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new DiaryApiError('The food diary service is unavailable.', 0);
  }
}

export async function listDiaryProfiles(includeArchived = false): Promise<DiaryProfile[]> {
  const response = await send(`/api/diary-profiles?includeArchived=${includeArchived}`, 'GET');
  if (!response.ok) throw await readProblem(response, 'Could not load diary profiles.');
  const result = profileListSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The profile response was invalid.', 502);
  return result.data.profiles;
}

export async function createDiaryProfile(displayName: string): Promise<DiaryProfile> {
  const response = await send('/api/diary-profiles', 'POST', { displayName });
  if (!response.ok) throw await readProblem(response, 'Could not create the profile.');
  const result = profileSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The profile response was invalid.', 502);
  return result.data;
}

export async function renameDiaryProfile(
  id: string,
  displayName: string,
  version: number,
): Promise<DiaryProfile> {
  const response = await send(`/api/diary-profiles/${id}`, 'PUT', { displayName, version });
  if (!response.ok) throw await readProblem(response, 'Could not rename the profile.');
  const result = profileSchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The profile response was invalid.', 502);
  return result.data;
}

export async function setDiaryProfileArchived(id: string, archived: boolean): Promise<void> {
  const response = await send(
    `/api/diary-profiles/${id}/${archived ? 'archive' : 'restore'}`,
    'POST',
  );
  if (!response.ok) throw await readProblem(response, 'Could not update the profile.');
}

export async function getDiaryDay(profileId: string, date: string): Promise<DiaryDay> {
  const response = await send(`/api/diary-profiles/${profileId}/days/${date}`, 'GET');
  if (!response.ok) throw await readProblem(response, 'Could not load the diary day.');
  const result = daySchema.safeParse(await response.json());
  if (!result.success) throw new DiaryApiError('The diary response was invalid.', 502);
  return result.data;
}

export async function setDiaryWeight(
  profileId: string,
  date: string,
  weightKg: number,
  version: number | null,
): Promise<void> {
  const response = await send(
    `/api/diary-profiles/${profileId}/weights/${date}`,
    'PUT',
    { weightKg, version },
  );
  if (!response.ok) throw await readProblem(response, 'Could not save the weight.');
}

export async function deleteDiaryWeight(
  profileId: string,
  date: string,
  version: number,
): Promise<void> {
  const response = await send(
    `/api/diary-profiles/${profileId}/weights/${date}?version=${version}`,
    'DELETE',
  );
  if (!response.ok) throw await readProblem(response, 'Could not delete the weight.');
}
