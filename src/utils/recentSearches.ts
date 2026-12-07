import { CITIES_DATA } from '../data/toursData';

export const RECENT_SEARCHES_STORAGE_KEY = 'safariquest_recent_city_searches';
export const MAX_RECENT_SEARCHES = 5;

export interface RecentCitySearch {
  cityId: string;
  cityName: string;
  country: string;
  searchedAt: string;
}

const CITY_LOOKUP = new Map(CITIES_DATA.map((city) => [city.id, city]));

function persistRecentSearches(items: RecentCitySearch[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(items));
  } catch (err) {
    console.warn('Unable to save recent city searches to localStorage:', err);
  }
}

export function getRecentCitySearches(): RecentCitySearch[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set<string>();
    const valid: RecentCitySearch[] = [];

    for (const entry of parsed) {
      const cityId = typeof entry === 'string' ? entry : entry?.cityId;
      if (typeof cityId !== 'string' || seen.has(cityId)) continue;
      const city = CITY_LOOKUP.get(cityId);
      if (!city) continue;
      seen.add(cityId);
      valid.push({
        cityId: city.id,
        cityName: city.name,
        country: city.country,
        searchedAt:
          typeof entry?.searchedAt === 'string'
            ? entry.searchedAt
            : new Date().toISOString(),
      });
      if (valid.length >= MAX_RECENT_SEARCHES) break;
    }

    return valid;
  } catch {
    return [];
  }
}

export function addRecentCitySearch(cityId: string): RecentCitySearch[] {
  const current = getRecentCitySearches();
  const city = CITY_LOOKUP.get(cityId);
  if (!city) return current;

  const next: RecentCitySearch[] = [
    {
      cityId: city.id,
      cityName: city.name,
      country: city.country,
      searchedAt: new Date().toISOString(),
    },
    ...current.filter((item) => item.cityId !== city.id),
  ].slice(0, MAX_RECENT_SEARCHES);

  persistRecentSearches(next);
  return next;
}

export function removeRecentCitySearch(cityId: string): RecentCitySearch[] {
  const next = getRecentCitySearches().filter((item) => item.cityId !== cityId);
  persistRecentSearches(next);
  return next;
}

export function clearRecentCitySearches(): RecentCitySearch[] {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(RECENT_SEARCHES_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }
  return [];
}
