import { z } from 'zod';
import type { DiaryEntry } from '../services/diaryApi';

const energySchema = z.object({ kcal: z.number().nonnegative() });

function readCalories(energySnapshotJson: string | null): number | null {
  if (energySnapshotJson === null) return null;
  try {
    const snapshot = energySchema.safeParse(JSON.parse(energySnapshotJson));
    return snapshot.success ? snapshot.data.kcal : null;
  } catch (caught) {
    if (caught instanceof SyntaxError) return null;
    throw caught;
  }
}

export function summarizeEnergy(entries: DiaryEntry[]) {
  const calculated = entries.map((entry) => ({ entry, kcal: readCalories(entry.energySnapshotJson) }));
  const hasKnownEnergy = calculated.some(({ kcal }) => kcal !== null);
  return {
    entries: calculated,
    total: hasKnownEnergy
      ? calculated.reduce((sum, { kcal }) => sum + (kcal ?? 0), 0) : null,
    incomplete: calculated.some(({ entry, kcal }) => kcal === null || entry.completeness !== 'Complete'),
  };
}
