import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';
import RecipeListViews from '../../../src/features/recipes/components/RecipeListViews';
import {
  RecipeApiError,
  setRecipeFavourite,
  type RecipeSummary,
} from '../../../src/features/recipes/services/recipesApi';

vi.mock('../../../src/features/recipes/services/recipesApi', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../../src/features/recipes/services/recipesApi')>(),
  setRecipeFavourite: vi.fn(),
}));

const recipe: RecipeSummary = {
  id: '019a0000-0000-7000-8000-000000000001',
  name: 'Tofu Bowl',
  sourceText: null,
  tags: [],
  isFavourite: false,
  dateAddedAtUtc: null,
  imageUrl: null,
  version: 7,
};

const setFavouriteMock = vi.mocked(setRecipeFavourite);

beforeEach(() => {
  vi.clearAllMocks();
});

test('changes only the clicked star when favourite state succeeds', async () => {
  setFavouriteMock.mockResolvedValue({
    id: recipe.id,
    isFavourite: true,
    version: 8,
  });

  render(
    <MemoryRouter>
      <RecipeListViews
        recipes={[recipe]}
        listSearch=""
        grid={false}
        favouritesOnly={false}
      />
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole('button', {
    name: 'Add Tofu Bowl to favourites',
  }));

  await waitFor(() => expect(setFavouriteMock).toHaveBeenCalledWith(
    recipe.id,
    true,
    7,
  ));
  expect(screen.getByRole('button', {
    name: 'Remove Tofu Bowl from favourites',
  })).toHaveAttribute('aria-pressed', 'true');
});

test('removes the card locally when unfavouriting under the favourites-only filter', async () => {
  setFavouriteMock.mockResolvedValue({
    id: recipe.id,
    isFavourite: false,
    version: 8,
  });

  render(
    <MemoryRouter>
      <RecipeListViews
        recipes={[{ ...recipe, isFavourite: true }]}
        listSearch=""
        grid={true}
        favouritesOnly={true}
      />
    </MemoryRouter>,
  );

  fireEvent.click(screen.getByRole('button', {
    name: 'Remove Tofu Bowl from favourites',
  }));

  await waitFor(() => expect(screen.queryByLabelText('Tofu Bowl')).not.toBeInTheDocument());
});

test('reports favourite changes so filtered results can reconcile', async () => {
  const onFavouriteChanged = vi.fn();
  setFavouriteMock.mockResolvedValue({ id: recipe.id, isFavourite: false, version: 8 });
  render(
    <MemoryRouter>
      <RecipeListViews
        recipes={[{ ...recipe, isFavourite: true }]}
        listSearch=""
        grid={false}
        favouritesOnly
        onFavouriteChanged={onFavouriteChanged}
      />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Remove Tofu Bowl from favourites' }));
  await waitFor(() => expect(onFavouriteChanged).toHaveBeenCalledWith(
    expect.objectContaining({ id: recipe.id, isFavourite: false, version: 8 }),
  ));
});

test('keeps the existing star and offers a reload when a favourite conflicts', async () => {
  const onRefreshRequested = vi.fn();
  setFavouriteMock.mockRejectedValue(new RecipeApiError('Recipe changed elsewhere.', 409));
  render(
    <MemoryRouter>
      <RecipeListViews
        recipes={[recipe]}
        listSearch=""
        grid={false}
        favouritesOnly={false}
        onRefreshRequested={onRefreshRequested}
      />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Add Tofu Bowl to favourites' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Recipe changed elsewhere.');
  expect(screen.getByRole('button', { name: 'Add Tofu Bowl to favourites' }))
    .toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Reload recipes' }));
  expect(onRefreshRequested).toHaveBeenCalledOnce();
});
