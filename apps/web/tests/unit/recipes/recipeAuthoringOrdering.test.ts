import { describe, expect, test } from 'vitest';
import { moveItem, moveItemToStep, reorderSteps } from '../../../src/features/recipes/recipeAuthoringOrdering';
import type { RecipeWriteStep } from '../../../src/features/recipes/services/recipesApi';

function item(id: string, text: string) {
  return {
    id,
    position: 0,
    kind: 'ingredient' as const,
    ingredientId: `019a0000-0000-7000-8000-${id.padStart(12, '0')}`,
    text,
    quantityText: '2',
    unitText: 'g',
    notesText: 'keep',
  };
}

function step(id: string, items: ReturnType<typeof item>[], instructions = '', position = 0): RecipeWriteStep {
  return {
    id,
    position,
    instructions,
    items: items.map((value, position) => ({ ...value, position })),
  };
}

describe('recipe authoring ordering', () => {
  test('reorders a whole step with identities and instructions intact', () => {
    const steps = [
      step('step-a', [item('000000000001', 'Rice')], 'Boil'),
      step('step-b', [item('000000000002', 'Beans')], 'Mix', 1),
    ];

    const result = reorderSteps(steps, 0, 1);

    expect(result.map((value) => value.id)).toEqual(['step-b', 'step-a']);
    expect(result[1].instructions).toBe('Boil');
    expect(result[1].items[0].id).toBe('000000000001');
    expect(result.map((value) => value.position)).toEqual([0, 1]);
  });

  test('reorders an item within a step without changing its complete value', () => {
    const steps = [step('step-a', [
      item('000000000001', 'Rice'),
      item('000000000002', 'Beans'),
    ])];

    const result = moveItem(steps, 0, 0, 0, 2);

    expect(result[0].items.map((value) => value.text)).toEqual(['Beans', 'Rice']);
    expect(result[0].items[1]).toMatchObject({
      id: '000000000001',
      quantityText: '2',
      unitText: 'g',
      notesText: 'keep',
    });
  });

  test('moves an item between steps and leaves the source step present', () => {
    const steps = [
      step('step-a', [item('000000000001', 'Rice')], 'First'),
      step('step-b', [item('000000000002', 'Beans')], 'Second', 1),
    ];

    const result = moveItemToStep(steps, 0, 0, 1);

    expect(result[0].items).toEqual([]);
    expect(result[0].instructions).toBe('First');
    expect(result[1].instructions).toBe('Second');
    expect(result[1].items.map((value) => value.text)).toEqual(['Beans', 'Rice']);
  });
});
