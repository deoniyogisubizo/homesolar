/**
 * Currency helpers.
 *
 * Two currencies matter here and they must never be confused:
 *
 * - The **rate feed currency** (USD). The market feed quotes every supported
 *   currency as "units per 1 USD", so the conversion table is anchored to USD.
 * - The **store currency** (RWF by default, configurable in admin settings).
 *   Every amount the app persists - product and variant prices, cart totals,
 *   order and invoice totals, coupon amounts, shipping rates - is denominated
 *   in this currency.
 *
 * A rate is only ever applied when an amount is converted from the store
 * currency into a shopper's display currency. Rendering an amount in the store
 * currency must never apply a rate.
 */
export const RATE_FEED_CURRENCY = "USD" as const;
export const DEFAULT_STORE_CURRENCY = "RWF" as const;

export type CurrencyCode =
  | "RWF"
  | "USD"
  | "KES"
  | "TZS"
  | "UGX"
  | "BIF"
  | "CDF"
  | "SOS"
  | "SSP"
  | "ETB"
  | "ERN"
  | "DJF"
  | "MGA"
  | "MWK"
  | "MZN"
  | "ZMW";

export type CurrencyInfo = {
  code: CurrencyCode;
  name: string;
  symbol: string;
  decimals: number;
};

export type ExchangeRates = Record<CurrencyCode, number>;

export const CURRENCY_CODES: CurrencyCode[] = [
  "RWF",
  "USD",
  "KES",
  "TZS",
  "UGX",
  "BIF",
  "CDF",
  "SOS",
  "SSP",
  "ETB",
  "ERN",
  "DJF",
  "MGA",
  "MWK",
  "MZN",
  "ZMW",
];

export const CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  RWF: { code: "RWF", name: "Rwandan Franc", symbol: "FRw", decimals: 0 },
  USD: { code: "USD", name: "US Dollar", symbol: "$", decimals: 2 },
  KES: { code: "KES", name: "Kenyan Shilling", symbol: "KSh", decimals: 2 },
  TZS: { code: "TZS", name: "Tanzanian Shilling", symbol: "TSh", decimals: 0 },
  UGX: { code: "UGX", name: "Ugandan Shilling", symbol: "USh", decimals: 0 },
  BIF: { code: "BIF", name: "Burundian Franc", symbol: "FBu", decimals: 0 },
  CDF: { code: "CDF", name: "Congolese Franc", symbol: "FC", decimals: 2 },
  SOS: { code: "SOS", name: "Somali Shilling", symbol: "Sh", decimals: 0 },
  SSP: { code: "SSP", name: "South Sudanese Pound", symbol: "£", decimals: 2 },
  ETB: { code: "ETB", name: "Ethiopian Birr", symbol: "Br", decimals: 2 },
  ERN: { code: "ERN", name: "Eritrean Nakfa", symbol: "Nfk", decimals: 2 },
  DJF: { code: "DJF", name: "Djiboutian Franc", symbol: "Fdj", decimals: 0 },
  MGA: { code: "MGA", name: "Malagasy Ariary", symbol: "Ar", decimals: 0 },
  MWK: { code: "MWK", name: "Malawian Kwacha", symbol: "MK", decimals: 2 },
  MZN: { code: "MZN", name: "Mozambican Metical", symbol: "MT", decimals: 2 },
  ZMW: { code: "ZMW", name: "Zambian Kwacha", symbol: "ZK", decimals: 2 },
};

export const CURRENCY_LIST = CURRENCY_CODES.map((code) => CURRENCIES[code]);

// Fallback rates (units per 1 USD) used when the live market feed is unavailable.
export const RATES_UPDATED_AT = "2026-11-14T00:00:00.000Z";

export const FALLBACK_RATES: ExchangeRates = {
  RWF: 1479.74,
  USD: 1,
  KES: 129.99,
  TZS: 2642.09,
  UGX: 4024.6,
  BIF: 3008.88,
  CDF: 2250.68,
  SOS: 571.81,
  SSP: 5751.93,
  ETB: 161.22,
  ERN: 15,
  DJF: 177.72,
  MGA: 4574.23,
  MWK: 1747.01,
  MZN: 63.74,
  ZMW: 20.44,
};

export function isCurrencyCode(value: string): value is CurrencyCode {
  return CURRENCY_CODES.includes(value as CurrencyCode);
}

/**
 * Resolves the currency persisted amounts are denominated in. Falls back to the
 * default store currency when the configured code is not supported.
 */
export function resolveStoreCurrency(value: unknown): CurrencyCode {
  const code = typeof value === "string" ? value.trim().toUpperCase() : "";
  return isCurrencyCode(code) ? code : DEFAULT_STORE_CURRENCY;
}

export function sanitizeRates(input: Record<string, unknown> | null | undefined): ExchangeRates {
  const rates: ExchangeRates = { ...FALLBACK_RATES };
  if (!input) return rates;

  for (const code of CURRENCY_CODES) {
    const value = input[code];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      rates[code] = value;
    }
  }

  return rates;
}

export function getRate(currency: CurrencyCode, rates: ExchangeRates = FALLBACK_RATES) {
  const rate = rates[currency] ?? FALLBACK_RATES[currency];
  return Number.isFinite(rate) && rate > 0 ? rate : FALLBACK_RATES[currency];
}

/**
 * Converts an amount denominated in `from` into `to`. Rates are units per
 * 1 USD, so any pair of currencies can be converted through the USD anchor.
 */
export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: ExchangeRates = FALLBACK_RATES,
) {
  if (!Number.isFinite(amount)) return 0;
  if (from === to) return amount;

  const fromRate = getRate(from, rates);
  const toRate = getRate(to, rates);
  return (amount / fromRate) * toRate;
}

/** Converts a store-currency amount (product price, cart total, ...) into `currency`. */
export function convertStoreAmount(
  amountInStoreCurrency: number,
  storeCurrency: CurrencyCode,
  currency: CurrencyCode,
  rates: ExchangeRates = FALLBACK_RATES,
) {
  return convertCurrency(amountInStoreCurrency, storeCurrency, currency, rates);
}

/** How an amount is labelled: the ISO code ("RWF 300") or a symbol ("FRw 300"). */
export type CurrencyDisplay = "code" | "symbol";

/**
 * Formats an amount that is already denominated in `currency` without converting it.
 *
 * `symbol` overrides the currency's built-in symbol with the one configured in
 * the admin settings (for example "FRw" for RWF).
 */
export function formatAmount(
  amount: number,
  currency: CurrencyCode,
  display: CurrencyDisplay = "code",
  symbol?: string,
) {
  const info = CURRENCIES[currency];
  const value = Number.isFinite(amount) ? amount : 0;
  const digits = {
    minimumFractionDigits: info.decimals,
    maximumFractionDigits: info.decimals,
  };

  if (display === "symbol" && symbol) {
    return `${symbol} ${new Intl.NumberFormat("en-US", digits).format(value)}`;
  }

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    currencyDisplay: display,
    ...digits,
  }).format(value);
}

/**
 * Converts a store-currency amount into `currency` and formats it. When the
 * target currency is the store currency the amount is rendered untouched.
 */
export function formatStoreAmount(
  amountInStoreCurrency: number,
  storeCurrency: CurrencyCode,
  currency: CurrencyCode,
  rates: ExchangeRates = FALLBACK_RATES,
  display: CurrencyDisplay = "code",
  symbol?: string,
) {
  const value = convertStoreAmount(amountInStoreCurrency, storeCurrency, currency, rates);
  return formatAmount(value, currency, display, symbol);
}

export function formatStoreAmountRange(
  priceInStoreCurrency: number,
  priceMaxInStoreCurrency: number | null | undefined,
  storeCurrency: CurrencyCode,
  currency: CurrencyCode,
  rates: ExchangeRates = FALLBACK_RATES,
) {
  return priceMaxInStoreCurrency && priceMaxInStoreCurrency > priceInStoreCurrency
    ? `${formatStoreAmount(priceInStoreCurrency, storeCurrency, currency, rates)} \u2013 ${formatStoreAmount(priceMaxInStoreCurrency, storeCurrency, currency, rates)}`
    : formatStoreAmount(priceInStoreCurrency, storeCurrency, currency, rates);
}

const MARKET_RATES_URL = "https://open.er-api.com/v6/latest/USD";

type MarketRatesPayload = {
  result?: string;
  rates?: Record<string, unknown>;
  time_last_update_utc?: string;
};

export type MarketRatesResult = {
  rates: ExchangeRates;
  updatedAt: string;
  source: "market" | "fallback";
};

export async function fetchMarketRates(): Promise<MarketRatesResult> {
  try {
    const response = await fetch(MARKET_RATES_URL);

    if (!response.ok) {
      throw new Error(`Market rate feed returned ${response.status}`);
    }

    const payload = (await response.json()) as MarketRatesPayload;

    if (payload.result && payload.result !== "success") {
      throw new Error(`Market rate feed returned ${payload.result}`);
    }

    if (!payload.rates) {
      throw new Error("Market rate feed did not include rates");
    }

    return {
      rates: sanitizeRates(payload.rates),
      updatedAt: payload.time_last_update_utc ?? new Date().toISOString(),
      source: "market",
    };
  } catch {
    return {
      rates: FALLBACK_RATES,
      updatedAt: RATES_UPDATED_AT,
      source: "fallback",
    };
  }
}
