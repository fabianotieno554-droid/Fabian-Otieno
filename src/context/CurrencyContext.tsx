import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Currency } from '../types/tour';
import {
  ExchangeRateMap,
  DEFAULT_CURRENCY_RATES,
  getCachedExchangeRates,
  fetchExchangeRates,
} from '../services/exchangeRateService';
import {
  formatCurrency,
  formatUsdAmount,
  formatEurAmount,
  convertUsdToKES,
  convertEurToKES,
  setLiveCurrencyRates,
} from '../utils/formatters';

interface CurrencyContextType {
  currentCurrency: Currency;
  setCurrentCurrency: (currency: Currency) => void;
  rates: ExchangeRateMap;
  lastUpdated: string | null;
  isLoadingRates: boolean;
  rateSource: 'live' | 'cache' | 'fallback';
  formatPrice: (amountKES: number, overrideCurrency?: Currency) => string;
  formatUsdPrice: (usdAmount: number, overrideCurrency?: Currency) => string;
  formatEurPrice: (eurAmount: number, overrideCurrency?: Currency) => string;
  usdToKES: (usdAmount: number) => number;
  eurToKES: (eurAmount: number) => number;
  refreshRates: () => Promise<void>;
}

const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

const CURRENCY_STORAGE_KEY = 'safariquest_currency';

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentCurrency, setCurrentCurrencyState] = useState<Currency>(() => {
    try {
      const saved = localStorage.getItem(CURRENCY_STORAGE_KEY);
      if (saved === 'KES' || saved === 'USD' || saved === 'EUR') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'KES';
  });

  const initialCache = getCachedExchangeRates();
  const [rates, setRates] = useState<ExchangeRateMap>(() => {
    const initial = initialCache?.rates || DEFAULT_CURRENCY_RATES;
    setLiveCurrencyRates(initial);
    return initial;
  });
  const [lastUpdated, setLastUpdated] = useState<string | null>(
    initialCache?.updatedAt || null
  );
  const [rateSource, setRateSource] = useState<'live' | 'cache' | 'fallback'>(
    initialCache ? 'cache' : 'fallback'
  );
  const [isLoadingRates, setIsLoadingRates] = useState<boolean>(false);

  const setCurrentCurrency = useCallback((currency: Currency) => {
    setCurrentCurrencyState(currency);
    try {
      localStorage.setItem(CURRENCY_STORAGE_KEY, currency);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const loadRates = useCallback(async (forceRefresh = false) => {
    setIsLoadingRates(true);
    try {
      const snapshot = await fetchExchangeRates(forceRefresh);
      setLiveCurrencyRates(snapshot.rates);
      setRates(snapshot.rates);
      setLastUpdated(snapshot.updatedAt);
      setRateSource(snapshot.source);
    } finally {
      setIsLoadingRates(false);
    }
  }, []);

  useEffect(() => {
    loadRates(false);
  }, [loadRates]);

  const formatPrice = useCallback(
    (amountKES: number, overrideCurrency?: Currency) => {
      return formatCurrency(amountKES, overrideCurrency || currentCurrency, rates);
    },
    [currentCurrency, rates]
  );

  const formatUsdPrice = useCallback(
    (usdAmount: number, overrideCurrency?: Currency) => {
      return formatUsdAmount(usdAmount, overrideCurrency || currentCurrency, rates);
    },
    [currentCurrency, rates]
  );

  const formatEurPrice = useCallback(
    (eurAmount: number, overrideCurrency?: Currency) => {
      return formatEurAmount(eurAmount, overrideCurrency || currentCurrency, rates);
    },
    [currentCurrency, rates]
  );

  const usdToKES = useCallback(
    (usdAmount: number) => {
      return convertUsdToKES(usdAmount, rates);
    },
    [rates]
  );

  const eurToKES = useCallback(
    (eurAmount: number) => {
      return convertEurToKES(eurAmount, rates);
    },
    [rates]
  );

  const refreshRates = useCallback(async () => {
    await loadRates(true);
  }, [loadRates]);

  return (
    <CurrencyContext.Provider
      value={{
        currentCurrency,
        setCurrentCurrency,
        rates,
        lastUpdated,
        isLoadingRates,
        rateSource,
        formatPrice,
        formatUsdPrice,
        formatEurPrice,
        usdToKES,
        eurToKES,
        refreshRates,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = (): CurrencyContextType => {
  const context = useContext(CurrencyContext);
  if (!context) {
    throw new Error('useCurrency must be used within a CurrencyProvider');
  }
  return context;
};
