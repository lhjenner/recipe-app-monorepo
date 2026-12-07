import { z } from 'zod';
import type { LookupValue } from '../../ingredients/services/ingredientsApi';
import type { DiaryEntryWrite, SavedMealItem } from '../services/diaryApi';
import { toTitleCase } from '../../../shared/utils/titleCase';

const energy = z.object({
  manualKcal: z.number().finite().min(0).optional(),
  manualKj: z.number().finite().min(0).optional(),
}).refine((value) => !(value.manualKcal !== undefined && value.manualKj !== undefined));
const positive = z.number().finite().positive().max(100000)
  .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 0.000001);
const serving = z.string().trim().min(1).refine((value) => {
  if (/^\d+(?:\.\d{1,3})?$/.test(value)) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 && number <= 100000;
  }
  const fraction = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(value);
  if (!fraction) return false;
  const denominator = Number(fraction[3]);
  const number = Number(fraction[1] ?? 0) + Number(fraction[2]) / denominator;
  return denominator > 0 && number > 0 && number <= 100000;
});

export function validateDraftEntry(entry: DiaryEntryWrite): string {
  let amount: unknown;
  try { amount = JSON.parse(entry.requestedAmountJson); } catch { return 'Invalid amount data; edit or remove this item.'; }
  const schema = entry.kind === 'ingredient'
    ? z.union([
      z.object({ basis: z.literal('grams'), grams: positive }),
      z.object({ basis: z.literal('servings'), servings: serving }),
    ])
    : entry.kind === 'recipe' ? z.object({ servings: positive }) : z.object({});
  if (!schema.safeParse(amount).success || !energy.safeParse(amount).success) {
    return 'Invalid amount or manual energy; edit or remove this item.';
  }
  if ((entry.kind === 'ingredient' && !entry.ingredientId) || (entry.kind === 'recipe' && !entry.recipeId)) {
    return 'Source is unavailable; edit or remove this item, or cancel.';
  }
  return '';
}

export function copySavedMealItems(items: SavedMealItem[], ingredients: LookupValue[], recipes: LookupValue[]) {
  return [...items].sort((a, b) => a.position - b.position).map((item) => {
    const entry: DiaryEntryWrite = {
      kind: item.kind, ingredientId: item.ingredientId, recipeId: item.recipeId,
      displayDescription: toTitleCase(item.displayDescription), requestedAmountJson: item.requestedAmountJson,
    };
    const available = entry.kind === 'freeText'
      || (entry.kind === 'ingredient' ? ingredients.some((source) => source.id === entry.ingredientId)
        : recipes.some((source) => source.id === entry.recipeId));
    return {
      id: crypto.randomUUID(), entry, amountLabel: amountLabel(entry),
      issue: available ? '' : 'Source is unavailable or archived; edit or remove this item, or cancel.',
    };
  });
}

export function amountLabel(entry: DiaryEntryWrite): string | null {
  if (entry.kind === 'freeText') return null;
  try {
    const value: unknown = JSON.parse(entry.requestedAmountJson);
    if (!value || typeof value !== 'object') return null;
    const amount = value as { basis?: unknown; grams?: unknown; servings?: unknown };
    if (entry.kind === 'ingredient' && amount.basis === 'grams' && typeof amount.grams === 'number') {
      return `${amount.grams} g`;
    }
    if (typeof amount.servings === 'number' || typeof amount.servings === 'string') {
      return `${amount.servings} ${Number(amount.servings) === 1 ? 'serving' : 'servings'}`;
    }
  } catch { return null; }
  return null;
}
