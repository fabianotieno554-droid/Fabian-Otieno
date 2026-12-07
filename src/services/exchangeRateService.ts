import { Currency } from '../types/tour';

export type ExchangeRateMap = Record<Currency, number>;

export interface ExchangeRatesSnapshot {
  base: 'KES';
  rates: ExchangeRateMap;
  updatedAt: string | null;
  fetchedAt: number;
  source: 'live' | 'cache' | 'fallback';
}

export const DEFAULT_CURRENCY_RATES: ExchangeRateMap = {
  KES: 1,
  USD: 1 / 130,
  EUR: 1 / 140,
};

const STORAGE_KEY = 'safariquest_fx_rates_v1';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

function isValidRates(rates: unknown): rates is ExchangeRateMap {
  if (!rates || typeof rates !== 'object') return false;
  const candidate = rates as Record<string, unknown>;
  return (
    typeof candidate.USD === 'number' &&
    Number.isFinite(candidate.USD) &&
    candidate.USD > 0 &&
    typeof candidate.EUR === 'number' &&
    Number.isFinite(candidate.EUR) &&
    candidate.EUR > 0
  );
}

export function getCachedExchangeRates(): ExchangeRatesSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExchangeRatesSnapshot>;
    if (isValidRates(parsed?.rates) && typeof parsed.fetchedAt === 'number') {
      return {
        base: 'KES',
        rates: {
          KES: 1,
          USD: parsed.rates.USD,
          EUR: parsed.rates.EUR,
        },
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
        fetchedAt: parsed.fetchedAt,
        source: 'cache',
      };
    }
  } catch {
    // Ignore localStorage parse/access issues
  }
  return null;
}

function saveCachedExchangeRates(snapshot: ExchangeRatesSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchWithTimeout(url: string, timeoutMs = 5000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchFromBackendProxy(): Promise<ExchangeRatesSnapshot | null> {
  try {
    const res = await fetchWithTimeout('/api/exchange-rates', 5000);
    if (!res.ok) return null;
    const data = await res.json();
    if (isValidRates(data?.rates)) {
      return {
        base: 'KES',
        rates: {
          KES: 1,
          USD: data.rates.USD,
          EUR: data.rates.EUR,
        },
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
        fetchedAt: typeof data.fetchedAt === 'number' ? data.fetchedAt : Date.now(),
        source: data.source === 'fallback' ? 'fallback' : 'live',
      };
    }
  } catch {
    // Fallback to direct browser API request
  }
  return null;
}

async function fetchDirectlyFromPublicApis(): Promise<ExchangeRatesSnapshot | null> {
  // Primary public API: open.er-api.com (no API key required, CORS-enabled)
  try {
    const res = await fetchWithTimeout('https://open.er-api.com/v6/latest/KES', 5000);
    if (res.ok) {
      const data = await res.json();
      if (data?.result === 'success' && isValidRates(data?.rates)) {
        return {
          base: 'KES',
          rates: {
            KES: 1,
            USD: data.rates.USD,
            EUR: data.rates.EUR,
          },
          updatedAt:
            typeof data.time_last_update_utc === 'string'
              ? data.time_last_update_utc
              : new Date().toUTCString(),
          fetchedAt: Date.now(),
          source: 'live',
        };
      }
    }
  } catch {
    // Try secondary CDN API
  }

  // Secondary public API: fawazahmed0 currency-api via jsDelivr CDN
  try {
    const res = await fetchWithTimeout(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/kes.json',
      5000
    );
    if (res.ok) {
      const data = await res.json();
      const usd = data?.kes?.usd;
      const eur = data?.kes?.eur;
      if (typeof usd === 'number' && usd > 0 && typeof eur === 'number' && eur > 0) {
        return {
          base: 'KES',
          rates: {
            KES: 1,
            USD: usd,
            EUR: eur,
          },
          updatedAt: typeof data.date === 'string' ? data.date : new Date().toUTCString(),
          fetchedAt: Date.now(),
          source: 'live',
        };
      }
    }
  } catch {
    // All live APIs unreachable
  }

  return null;
}

export async function fetchExchangeRates(forceRefresh = false): Promise<ExchangeRatesSnapshot> {
  const cached = getCachedExchangeRates();
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached;
  }

  const fromBackend = await fetchFromBackendProxy();
  if (fromBackend && fromBackend.source === 'live') {
    saveCachedExchangeRates(fromBackend);
    return fromBackend;
  }

  const fromDirect = await fetchDirectlyFromPublicApis();
  if (fromDirect) {
    saveCachedExchangeRates(fromDirect);
    return fromDirect;
  }

  if (cached) {
    return cached;
  }

  if (fromBackend) {
    return fromBackend;
  }

  return {
    base: 'KES',
    rates: { ...DEFAULT_CURRENCY_RATES },
    updatedAt: null,
    fetchedAt: Date.now(),
    source: 'fallback',
  };
}
