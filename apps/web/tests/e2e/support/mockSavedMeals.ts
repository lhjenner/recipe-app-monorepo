import type { Page } from '@playwright/test';
import type { DiaryEntryWrite, DiaryMeal, SavedMeal, SavedMealItemWrite } from '../../../src/features/food-diary/services/diaryApi.ts';
import { mockAuthApi } from './mockAuthApi.ts';
import { recipeSummary } from './mockRecipeApi.ts';

export const diaryProfileIds = [
  '019a0000-0000-7000-8000-000000000001',
  '019a0000-0000-7000-8000-000000000002',
];
export const savedIngredientId = '019a0000-0000-7000-8000-000000000010';
export const savedRecipeId = '019a0000-0000-7000-8000-000000000011';

export function sampleSavedMeal(): SavedMeal {
  return {
    id: '019a0000-0000-7000-8000-000000000020',
    name: 'Usual Lunch',
    version: 1,
    items: [
      { id: '019a0000-0000-7000-8000-000000000021', kind: 'ingredient',
        ingredientId: savedIngredientId, recipeId: null, displayDescription: 'Oats',
        requestedAmountJson: '{"basis":"grams","grams":75}', position: 0 },
      { id: '019a0000-0000-7000-8000-000000000022', kind: 'recipe',
        ingredientId: null, recipeId: savedRecipeId, displayDescription: 'Soup',
        requestedAmountJson: '{"servings":1.5}', position: 1 },
      { id: '019a0000-0000-7000-8000-000000000023', kind: 'freeText',
        ingredientId: null, recipeId: null, displayDescription: 'Drink',
        requestedAmountJson: '{"manualKj":418.4}', position: 2 },
    ],
  };
}

export async function mockSavedMeals(page: Page, initial: SavedMeal[] = []) {
  await mockAuthApi(page, { hasSession: true });
  const state = {
    templates: structuredClone(initial),
    meals: new Map<string, DiaryMeal[]>(),
    templateWrites: [] as Array<{ name: string; items: SavedMealItemWrite[]; version?: number }>,
    diaryWrites: [] as Array<{ commandId: string; entries: DiaryEntryWrite[] }>,
    deletedVersions: [] as number[],
    failTemplateSave: false,
    failDiarySave: false,
    ingredientAvailable: true,
    failTemplateRead: false,
  };
  let nextId = 100;
  const id = () => `019a0000-0000-7000-8000-${String(nextId++).padStart(12, '0')}`;

  await page.route('**/api/diary-saved-meals**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'GET') {
      await route.fulfill(state.failTemplateRead
        ? { status: 503, json: { detail: 'Could not load saved meals.' } }
        : { json: state.templates });
      return;
    }
    if (request.method() === 'DELETE') {
      const version = Number(url.searchParams.get('version'));
      const template = state.templates.find((meal) => meal.id === url.pathname.split('/').at(-1));
      if (!template || version !== template.version) {
        await route.fulfill({ status: 409, json: { detail: 'The saved meal changed. Reload it before deleting.' } });
        return;
      }
      state.deletedVersions.push(version);
      state.templates = state.templates.filter((meal) => meal.id !== template.id);
      await route.fulfill({ status: 204 });
      return;
    }
    const body = request.postDataJSON() as typeof state.templateWrites[number];
    state.templateWrites.push(structuredClone(body));
    if (state.failTemplateSave) {
      await route.fulfill({ status: 503, json: { detail: 'Could not save the meal template.' } });
      return;
    }
    const existing = request.method() === 'PUT'
      ? state.templates.find((meal) => meal.id === url.pathname.split('/').at(-1))
      : undefined;
    if (existing && body.version !== existing.version) {
      await route.fulfill({ status: 409, json: { detail: 'The saved meal changed. Reload it before editing.' } });
      return;
    }
    const template: SavedMeal = {
      id: existing?.id ?? id(), name: body.name, version: (existing?.version ?? 0) + 1,
      items: body.items.map((item, position) => ({ ...item, id: id(), position })),
    };
    state.templates = [...state.templates.filter((meal) => meal.id !== template.id), template];
    await route.fulfill({ status: existing ? 200 : 201, json: template });
  });

  await page.route('**/api/diary-profiles**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === '/api/diary-profiles') {
      await route.fulfill({ json: { profiles: diaryProfileIds.map((profileId, index) => ({
        id: profileId, displayName: `Person ${index + 1}`, archivedAtUtc: null, version: 1,
      })) } });
      return;
    }
    const profileId = url.pathname.split('/')[3];
    if (url.pathname.includes('/days/')) {
      await route.fulfill({ json: {
        profileId, date: url.pathname.split('/').at(-1), weightKg: null, weightVersion: null,
        weightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
        previousWeightAverage: { averageKg: null, availableDays: 0, estimatedDays: 0 },
        meals: state.meals.get(profileId) ?? [],
      } });
      return;
    }
    if (url.pathname.endsWith('/meals') && request.method() === 'POST') {
      const body = request.postDataJSON() as {
        diaryDate: string; localTime: string; commandId: string; entries: DiaryEntryWrite[];
      };
      state.diaryWrites.push(structuredClone(body));
      if (state.failDiarySave) {
        await route.fulfill({ status: 503, json: { detail: 'Could not add to diary. Retry this draft.' } });
        return;
      }
      const meals = state.meals.get(profileId) ?? [];
      const meal: DiaryMeal = {
        id: id(), diaryDate: body.diaryDate, localTime: body.localTime,
        mealNumber: meals.length + 1, version: 1,
        entries: body.entries.map((entry) => ({ ...entry, id: id(), version: 1,
          completeness: 'Unknown', energySnapshotJson: null, calculationSnapshotJson: '{}' })),
      };
      state.meals.set(profileId, [...meals, meal]);
      await route.fulfill({ status: 201, json: meal });
      return;
    }
    await route.abort();
  });

  await page.route(/\/api\/(ingredients|recipes)\?/, async (route) => {
    const ingredient = new URL(route.request().url()).pathname.endsWith('/ingredients');
    const items = ingredient
      ? state.ingredientAvailable ? [{ id: savedIngredientId, name: 'Oats', categoryName: null,
        excludeFromGroceryList: false, archived: false, stores: [] }] : []
      : [recipeSummary({ id: savedRecipeId, name: 'Soup' })];
    await route.fulfill({ json: { items, totalCount: items.length, page: 1, pageSize: 100 } });
  });
  return state;
}
