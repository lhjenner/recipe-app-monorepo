import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

function parsePage(value: string | null): number {
  if (!value || !/^\d+$/.test(value)) {
    return 1;
  }
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

function setOrDelete(params: URLSearchParams, key: string, value: string | null) {
  if (value === null) {
    params.delete(key);
  } else {
    params.set(key, value);
  }
}

export function useRecipeListParams() {
  const [params, setParams] = useSearchParams();
  const urlSearch = params.get('search') ?? '';
  const urlSource = params.get('source');
  const urlTags = params.getAll('tag');
  const urlFavouritesOnly = params.get('favourites') === 'true';
  const [search, setSearchState] = useState(urlSearch);
  const [filters, setFilters] = useState({
    source: urlSource,
    tags: urlTags,
    favouritesOnly: urlFavouritesOnly,
  });
  const [seenUrl, setSeenUrl] = useState({
    search: urlSearch,
    source: urlSource,
    tags: urlTags,
    favouritesOnly: urlFavouritesOnly,
  });

  if (
    seenUrl.search !== urlSearch
    || seenUrl.source !== urlSource
    || seenUrl.tags.join('\u0000') !== urlTags.join('\u0000')
    || seenUrl.favouritesOnly !== urlFavouritesOnly
  ) {
    setSeenUrl({
      search: urlSearch,
      source: urlSource,
      tags: urlTags,
      favouritesOnly: urlFavouritesOnly,
    });
    setSearchState(urlSearch);
    setFilters({
      source: urlSource,
      tags: urlTags,
      favouritesOnly: urlFavouritesOnly,
    });
  }

  const update = useCallback((changes: {
    search?: string;
    page?: number;
    source?: string | null;
    tags?: string[];
    favouritesOnly?: boolean;
  }, replace: boolean) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (changes.search !== undefined) {
        setOrDelete(next, 'search', changes.search || null);
      }
      if (changes.page !== undefined) {
        setOrDelete(next, 'page', changes.page > 1 ? String(changes.page) : null);
      }
      if (changes.source !== undefined) {
        setOrDelete(next, 'source', changes.source);
      }
      if (changes.tags !== undefined) {
        next.delete('tag');
        changes.tags.forEach((tag) => next.append('tag', tag));
      }
      if (changes.favouritesOnly !== undefined) {
        setOrDelete(next, 'favourites', changes.favouritesOnly ? 'true' : null);
      }
      return next;
    }, { replace });
  }, [setParams]);

  const setPage = useCallback(
    (page: number, options: { replace?: boolean } = {}) => update({ page }, options.replace ?? false),
    [update],
  );
  const setSearch = useCallback((nextSearch: string) => {
    setSearchState(nextSearch);
    update({ search: nextSearch, page: 1 }, true);
  }, [setSearchState, update]);
  const setSource = useCallback((source: string | null) => {
    setFilters((current) => ({ ...current, source }));
    update({ source, page: 1 }, true);
  }, [setFilters, update]);
  const setTags = useCallback((tags: string[]) => {
    setFilters((current) => ({ ...current, tags }));
    update({ tags, page: 1 }, true);
  }, [setFilters, update]);
  const setFavouritesOnly = useCallback((favouritesOnly: boolean) => {
    setFilters((current) => ({ ...current, favouritesOnly }));
    update({ favouritesOnly, page: 1 }, true);
  }, [setFilters, update]);
  const clearFilters = useCallback(() => {
    setFilters({ source: null, tags: [], favouritesOnly: false });
    update({ source: null, tags: [], favouritesOnly: false, page: 1 }, true);
  }, [setFilters, update]);

  return {
    search,
    page: parsePage(params.get('page')),
    source: filters.source,
    tags: filters.tags,
    favouritesOnly: filters.favouritesOnly,
    setSearch,
    setPage,
    setSource,
    setTags,
    setFavouritesOnly,
    clearFilters,
  };
}
