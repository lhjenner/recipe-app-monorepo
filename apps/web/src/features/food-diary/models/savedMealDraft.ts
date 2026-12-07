import { z } from 'zod';
import type { LookupValue } from '../../ingredients/services/ingredientsApi';
import type { DiaryEntry, DiaryEntryWrite, DiaryMeal, SavedMealItem } from '../services/diaryApi';
import { toTitleCase } from '../../../shared/utils/titleCase';

const energy = z.object({
  manualKcal: z.number().finite().min(0).optional(),
  manualKj: z.number().finite().min(0).optional(),
}).refine((value) => !(value.manualKcal !== undefined && value.manualKj !== undefined));
const positive = z.number().finite().positive().max(100000)
  .refine((value) => Math.abs(value * 1000 - Math.round(value * 1000)) < 0.000001);
function quantityValue(value: string): number {
  if (/^\d+(?:\.\d{1,3})?$/.test(value)) {
    return Number(value);
  }
  const fraction = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(value);
  if (!fraction) return NaN;
  const denominator = Number(fraction[3]);
  return denominator > 0 ? Number(fraction[1] ?? 0) + Number(fraction[2]) / denominator : NaN;
}
const serving = z.string().trim().min(1).refine((value) => {
  const quantity = quantityValue(value);
  return Number.isFinite(quantity) && quantity > 0 && quantity <= 100000;
});
const units = serving.refine((value) => {
  const quantity = quantityValue(value);
  return Math.round(quantity * 1000) / 1000 === quantity;
});

export type IngredientAmountBasis = 'grams' | 'servings' | 'units';

export function ingredientAmount(basis: IngredientAmountBasis, amount: string) {
  const normalized = amount.trim().replace(/^\./, '0.');
  return basis === 'grams' ? { basis, grams: Number(normalized) }
    : basis === 'units' ? { basis, units: normalized } : { basis, servings: normalized };
}

export function validateDraftEntry(entry: DiaryEntryWrite): string {
  let amount: unknown;
  try { amount = JSON.parse(entry.requestedAmountJson); } catch { return 'Invalid amount data; edit or remove this item.'; }
  const schema = entry.kind === 'ingredient'
    ? z.union([
      z.object({ basis: z.literal('grams'), grams: positive }),
      z.object({ basis: z.literal('servings'), servings: serving }),
      z.object({ basis: z.literal('units'), units }),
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

export function copyRecordedMealEntries(entries: DiaryEntry[]) {
  return entries.map((item) => {
    const entry: DiaryEntryWrite = {
      kind: item.kind, ingredientId: item.ingredientId, recipeId: item.recipeId,
      displayDescription: toTitleCase(item.displayDescription),
      requestedAmountJson: item.requestedAmountJson, version: item.version,
    };
    return { id: item.id, entry, amountLabel: amountLabel(entry), issue: '' };
  });
}

export function isUnchangedRecordedEntry(id: string, entry: DiaryEntryWrite, meal?: DiaryMeal): boolean {
  const original = meal?.entries.find((item) => item.id === id);
  return original !== undefined && hasSameRecordedSource(id, entry, meal)
    && original.displayDescription.trim().toLowerCase() === entry.displayDescription.trim().toLowerCase()
    && original.requestedAmountJson === entry.requestedAmountJson;
}

export function hasSameRecordedSource(id: string, entry: DiaryEntryWrite, meal?: DiaryMeal): boolean {
  const original = meal?.entries.find((item) => item.id === id);
  return original !== undefined && original.kind === entry.kind
    && original.ingredientId === entry.ingredientId && original.recipeId === entry.recipeId;
}

export function amountLabel(entry: DiaryEntryWrite): string | null {
  if (entry.kind === 'freeText') return null;
  try {
    const value: unknown = JSON.parse(entry.requestedAmountJson);
    if (!value || typeof value !== 'object') return null;
    const amount = value as { basis?: unknown; grams?: unknown; servings?: unknown; units?: unknown };
    if (entry.kind === 'ingredient' && amount.basis === 'grams' && typeof amount.grams === 'number') {
      return `${amount.grams} g`;
    }
    if (entry.kind === 'ingredient' && amount.basis === 'units'
      && (typeof amount.units === 'number' || typeof amount.units === 'string')) {
      return `${amount.units} ${Number(amount.units) === 1 ? 'unit' : 'units'}`;
    }
    if (typeof amount.servings === 'number' || typeof amount.servings === 'string') {
      return `${amount.servings} ${Number(amount.servings) === 1 ? 'serving' : 'servings'}`;
    }
  } catch { return null; }
  return null;
}
