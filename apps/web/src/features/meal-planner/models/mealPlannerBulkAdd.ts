import { z } from 'zod';
import type { GroceryRecipeAddCommand } from '../../grocery-list/services/groceryListApi';
import type { MealPlanDay, MealPlannerRange } from '../services/mealPlannerApi';

export type BulkOccurrence = MealPlanDay['occurrences'][number] & { date: string };

export interface BulkResult {
  occurrenceId: string;
  date: string;
  recipeName: string;
  mealType: 'lunch' | 'dinner';
  outcome: 'added' | 'skipped' | 'failed';
  reason: string | null;
}

export interface BulkDuplicate {
  occurrenceId: string;
  recipeName: string;
  date: string;
  mealType: 'lunch' | 'dinner';
  reason: 'already-on-list' | 'repeated-selection';
}

export type BulkStage = 'selection' | 'checking' | 'duplicates' | 'processing' | 'summary';

export interface BulkOperation {
  start: string;
  items: BulkOccurrence[];
  index: number;
  results: BulkResult[];
  pendingCommand: GroceryRecipeAddCommand | null;
  stage: BulkStage;
  duplicates: BulkDuplicate[];
  authorizedOccurrenceIds: string[];
}

const occurrenceSchema = z.object({
  id: z.uuid(),
  recipeId: z.uuid(),
  name: z.string(),
  isArchived: z.boolean(),
  isAvailable: z.boolean(),
  mealType: z.enum(['lunch', 'dinner']),
  position: z.number().int(),
  date: z.iso.date(),
});
const resultSchema = z.object({
  occurrenceId: z.uuid(),
  date: z.iso.date(),
  recipeName: z.string(),
  mealType: z.enum(['lunch', 'dinner']),
  outcome: z.enum(['added', 'skipped', 'failed']),
  reason: z.string().nullable(),
});
const commandSchema = z.object({
  commandId: z.uuid(),
  expectedListVersion: z.number().int().nonnegative(),
  expectedRecipeVersion: z.number().int().nonnegative(),
  expectedIngredientFingerprint: z.string().regex(/^[A-F0-9]{64}$/),
  confirmRepeat: z.boolean(),
  mealPlanRecipeOccurrenceId: z.uuid().optional(),
});
const duplicateSchema = z.object({
  occurrenceId: z.uuid(),
  recipeName: z.string(),
  date: z.iso.date(),
  mealType: z.enum(['lunch', 'dinner']),
  reason: z.enum(['already-on-list', 'repeated-selection']),
});

export const bulkOperationSchema = z.object({
  start: z.iso.date(),
  items: z.array(occurrenceSchema),
  index: z.number().int().nonnegative(),
  results: z.array(resultSchema),
  pendingCommand: commandSchema.nullable(),
  stage: z.enum(['selection', 'checking', 'duplicates', 'processing', 'summary']),
  duplicates: z.array(duplicateSchema),
  authorizedOccurrenceIds: z.array(z.uuid()),
}).refine((operation) => operation.index <= operation.items.length
  && (!operation.pendingCommand || operation.index < operation.items.length));

export function createBulkOperation(start: string, range: MealPlannerRange): BulkOperation | null {
  const items = range.days
    .flatMap((day) => day.occurrences.map((item) => ({ ...item, date: day.date })))
    .sort((left, right) => left.date.localeCompare(right.date)
      || (left.mealType === right.mealType ? 0 : left.mealType === 'lunch' ? -1 : 1)
      || left.position - right.position);
  return items.length > 0
    ? {
        start,
        items,
        index: 0,
        results: [],
        pendingCommand: null,
        stage: 'selection',
        duplicates: [],
        authorizedOccurrenceIds: [],
      }
    : null;
}

export function findBulkDuplicates(
  items: BulkOccurrence[],
  previews: Map<string, { hasOutstandingAddition: boolean; eligibleIngredientCount: number }>,
): BulkDuplicate[] {
  const seenRecipes = new Set<string>();
  const duplicates: BulkDuplicate[] = [];
  for (const item of items) {
    const preview = previews.get(item.recipeId);
    if (!preview || preview.eligibleIngredientCount === 0) continue;
    if (preview.hasOutstandingAddition || seenRecipes.has(item.recipeId)) {
      duplicates.push({
        occurrenceId: item.id,
        recipeName: item.name,
        date: item.date,
        mealType: item.mealType,
        reason: preview.hasOutstandingAddition ? 'already-on-list' : 'repeated-selection',
      });
    }
    seenRecipes.add(item.recipeId);
  }
  return duplicates;
}

export function makeBulkResult(
  item: BulkOccurrence,
  outcome: BulkResult['outcome'],
  reason: string | null,
): BulkResult {
  return {
    occurrenceId: item.id,
    date: item.date,
    recipeName: item.name,
    mealType: item.mealType,
    outcome,
    reason,
  };
}

export function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
