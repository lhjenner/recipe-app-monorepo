import { useEffect, useState } from 'react';
import { getIngredientList, type LookupValue } from '../../ingredients/services/ingredientsApi';
import { getRecipeList } from '../../recipes/services/recipesApi';

const PAGE_SIZE = 100;

async function loadOptions(
  fetchPage: (page: number) => Promise<{ items: LookupValue[]; totalCount: number }>,
  signal: AbortSignal,
): Promise<LookupValue[]> {
  const options: LookupValue[] = [];
  for (let page = 1; ; page += 1) {
    signal.throwIfAborted();
    const result = await fetchPage(page);
    options.push(...result.items.map(({ id, name }) => ({ id, name })));
    if (page * PAGE_SIZE >= result.totalCount) return options;
  }
}

export function useDiaryFoodChoices() {
  const [ingredients, setIngredients] = useState<LookupValue[]>([]);
  const [recipes, setRecipes] = useState<LookupValue[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      loadOptions((page) => getIngredientList({
        search: '', page, pageSize: PAGE_SIZE, archived: false,
      }, controller.signal), controller.signal),
      loadOptions((page) => getRecipeList({
        search: '', page, pageSize: PAGE_SIZE,
      }, controller.signal), controller.signal),
    ]).then(([ingredientOptions, recipeOptions]) => {
      if (!controller.signal.aborted) {
        setIngredients(ingredientOptions);
        setRecipes(recipeOptions);
        setLoading(false);
      }
    }).catch((caught: unknown) => {
      if (!controller.signal.aborted) {
        setError(caught instanceof Error ? caught.message : 'Could not load food choices.');
        setLoading(false);
        controller.abort();
      }
    });
    return () => controller.abort();
  }, []);

  return { ingredients, recipes, error, loading };
}
