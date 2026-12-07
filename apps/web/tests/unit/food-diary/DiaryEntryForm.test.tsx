import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import DiaryEntryForm from '../../../src/features/food-diary/components/DiaryEntryForm';
import { listSavedMeals } from '../../../src/features/food-diary/services/diaryApi';

vi.mock('../../../src/features/food-diary/services/diaryApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/food-diary/services/diaryApi')>(),
  listSavedMeals: vi.fn(),
}));

const food = { id: '019a0000-0000-7000-8000-000000000010', name: 'Sample Food' };
const props = {
  ingredients: [food], recipes: [food], templateMode: false, choicesLoading: false,
  time: '08:15', onTimeChange: vi.fn(), onError: vi.fn(),
};

test.each(['ingredient', 'recipe', 'freeText', 'savedMeal'])(
  'returns focus to the current %s input after adding an item',
  async (kind) => {
    vi.mocked(listSavedMeals).mockResolvedValue([{
      id: food.id, name: food.name, version: 1,
      items: [0, 1].map((position) => ({
        id: `019a0000-0000-7000-8000-00000000002${position}`,
        position, kind: 'freeText', ingredientId: null, recipeId: null,
        displayDescription: `Item ${position}`, requestedAmountJson: '{}',
      })),
    }]);
    const onAdd = vi.fn();
    render(<DiaryEntryForm {...props} onAdd={onAdd} />);
    fireEvent.change(screen.getByLabelText('Food type'), { target: { value: kind } });
    const input = kind === 'freeText' ? screen.getByLabelText('Description')
      : screen.getByRole('combobox', { name: kind === 'ingredient' ? 'Ingredient' : kind === 'recipe' ? 'Recipe' : 'Saved meal' });
    if (kind === 'freeText') {
      fireEvent.change(input, { target: { value: 'Water' } });
    } else {
      fireEvent.click(input);
      fireEvent.click(await screen.findByRole('option', { name: food.name }));
      if (kind !== 'savedMeal') {
        fireEvent.change(screen.getByLabelText(kind === 'recipe' ? 'Recipe servings' : 'Amount'),
          { target: { value: '.5' } });
        if (kind === 'ingredient') {
          fireEvent.change(screen.getByLabelText('Amount basis'), { target: { value: 'units' } });
        }
      }
    }
    const add = screen.getByRole('button', { name: 'Add item' });
    add.focus();
    fireEvent.click(add);
    expect(onAdd).toHaveBeenCalledOnce();
    expect(input).toHaveFocus();
    expect(input).toHaveValue('');
    expect(screen.getByLabelText('Food type')).toHaveValue(kind);
    if (kind === 'ingredient') {
      expect(onAdd.mock.calls[0][0][0].entry.requestedAmountJson).toBe('{"basis":"units","units":"0.5"}');
    }
  },
);
