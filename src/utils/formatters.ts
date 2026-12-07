import { Currency } from '../types/tour';
import { CURRENCY_RATES } from '../data/toursData';

let activeRates: Record<Currency, number> = { ...CURRENCY_RATES };

export function setLiveCurrencyRates(rates: Record<Currency, number>): void {
  activeRates = {
    KES: 1,
    USD: rates.USD > 0 ? rates.USD : CURRENCY_RATES.USD,
    EUR: rates.EUR > 0 ? rates.EUR : CURRENCY_RATES.EUR,
  };
}

export function getLiveCurrencyRates(): Record<Currency, number> {
  return activeRates;
}

export function convertFromKES(
  amountKES: number,
  currency: Currency,
  customRates?: Record<Currency, number>
): number {
  const rateMap = customRates || activeRates;
  const rate = rateMap[currency] ?? CURRENCY_RATES[currency] ?? 1;
  return amountKES * rate;
}

export function convertUsdToKES(
  usdAmount: number,
  customRates?: Record<Currency, number>
): number {
  const rateMap = customRates || activeRates;
  const usdRate = rateMap.USD > 0 ? rateMap.USD : CURRENCY_RATES.USD;
  return Math.round(usdAmount / usdRate);
}

export function convertEurToKES(
  eurAmount: number,
  customRates?: Record<Currency, number>
): number {
  const rateMap = customRates || activeRates;
  const eurRate = rateMap.EUR > 0 ? rateMap.EUR : CURRENCY_RATES.EUR;
  return Math.round(eurAmount / eurRate);
}

export function formatCurrency(
  amountKES: number,
  currency: Currency,
  customRates?: Record<Currency, number>
): string {
  const converted = convertFromKES(amountKES, currency, customRates);

  if (currency === 'KES') {
    return `KES ${Math.round(converted).toLocaleString()}`;
  }

  const formattedNumber = converted.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (currency === 'USD') {
    return `$${formattedNumber}`;
  }
  if (currency === 'EUR') {
    return `€${formattedNumber}`;
  }
  return formattedNumber;
}

export function formatUsdAmount(
  usdAmount: number,
  currency: Currency,
  customRates?: Record<Currency, number>
): string {
  if (currency === 'USD') {
    return `$${usdAmount.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  const rateMap = customRates || activeRates;
  const usdRate = rateMap.USD > 0 ? rateMap.USD : CURRENCY_RATES.USD;
  const eurRate = rateMap.EUR > 0 ? rateMap.EUR : CURRENCY_RATES.EUR;

  if (currency === 'KES') {
    return `KES ${Math.round(usdAmount / usdRate).toLocaleString()}`;
  }

  const convertedEUR = usdAmount * (eurRate / usdRate);
  return `€${convertedEUR.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatEurAmount(
  eurAmount: number,
  currency: Currency,
  customRates?: Record<Currency, number>
): string {
  if (currency === 'EUR') {
    return `€${eurAmount.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  const rateMap = customRates || activeRates;
  const usdRate = rateMap.USD > 0 ? rateMap.USD : CURRENCY_RATES.USD;
  const eurRate = rateMap.EUR > 0 ? rateMap.EUR : CURRENCY_RATES.EUR;

  if (currency === 'KES') {
    return `KES ${Math.round(eurAmount / eurRate).toLocaleString()}`;
  }

  const convertedUSD = eurAmount * (usdRate / eurRate);
  return `$${convertedUSD.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
