"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  CURRENCIES,
  DEFAULT_STORE_CURRENCY,
  FALLBACK_RATES,
  convertStoreAmount,
  formatAmount,
  formatStoreAmount,
  isCurrencyCode,
  sanitizeRates,
  type CurrencyCode,
  type CurrencyDisplay,
  type ExchangeRates,
} from "@/lib/calculator";

const STORAGE_KEY = "homesolar.currency";

type RatesPayload = {
  rates?: Record<string, unknown> | null;
};

type CurrencyContextValue = {
  /** Currency every persisted amount is denominated in. */
  storeCurrency: CurrencyCode;
  /** Currency the shopper is currently viewing prices in. */
  currency: CurrencyCode;
  rates: ExchangeRates;
  ratesSource: "market" | "fallback";
  updatedAt: string | null;
  setCurrency: (currency: CurrencyCode) => void;
  /** Converts a store-currency amount into the shopper's display currency. */
  convert: (amountInStoreCurrency: number) => number;
  /** Formats a store-currency amount in the shopper's display currency. */
  format: (amountInStoreCurrency: number) => string;
  /** Formats an amount that is already denominated in the store currency. */
  formatStore: (amountInStoreCurrency: number) => string;
};

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export function CurrencyProvider({
  children,
  storeCurrency = DEFAULT_STORE_CURRENCY,
  currencyFormat = "code",
  currencySymbol,
}: {
  children: ReactNode;
  storeCurrency?: CurrencyCode;
  /** Admin "Price display" preference: the ISO code or the currency symbol. */
  currencyFormat?: CurrencyDisplay;
  /** Symbol configured for the store currency, for example "FRw". */
  currencySymbol?: string;
}) {
  const [currency, setCurrencyState] = useState<CurrencyCode>(storeCurrency);
  const [rates, setRates] = useState<ExchangeRates>(FALLBACK_RATES);
  const [ratesSource, setRatesSource] = useState<"market" | "fallback">("fallback");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored && isCurrencyCode(stored)) {
        queueMicrotask(() => setCurrencyState(stored));
      }
    } catch {
      // Storage can be unavailable in private browsing; the default is still valid.
    }

    let active = true;

    fetch("/api/rates", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: RatesPayload & { source?: string; updatedAt?: string } | null) => {
        if (!active || !data) return;
        setRates(sanitizeRates(data.rates));
        setRatesSource(data.source === "market" ? "market" : "fallback");
        setUpdatedAt(data.updatedAt ?? null);
      })
      .catch(() => {
        // Keep the fallback rates when the live feed cannot be reached.
      });

    return () => {
      active = false;
    };
  }, []);

  const setCurrency = useCallback((next: CurrencyCode) => {
    setCurrencyState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Persisting the choice is optional.
    }
  }, []);

  const value = useMemo<CurrencyContextValue>(
    () => {
      const storeSymbol = currencySymbol?.trim() || CURRENCIES[storeCurrency].symbol;
      // The configured symbol only makes sense for the store currency; every
      // other currency uses its own built-in symbol.
      const symbolFor = (target: CurrencyCode) =>
        target === storeCurrency ? storeSymbol : undefined;

      return {
        storeCurrency,
        currency,
        rates,
        ratesSource,
        updatedAt,
        setCurrency,
        convert: (amount: number) => convertStoreAmount(amount, storeCurrency, currency, rates),
        format: (amount: number) =>
          formatStoreAmount(amount, storeCurrency, currency, rates, currencyFormat, symbolFor(currency)),
        formatStore: (amount: number) =>
          formatAmount(amount, storeCurrency, currencyFormat, storeSymbol),
      };
    },
    [storeCurrency, currency, rates, ratesSource, updatedAt, setCurrency, currencyFormat, currencySymbol],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) {
    throw new Error("useCurrency must be used within a CurrencyProvider");
  }
  return context;
}
