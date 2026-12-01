import { describe, expect, it } from "vitest";
import {
  DEFAULT_STORE_CURRENCY,
  FALLBACK_RATES,
  RATE_FEED_CURRENCY,
  convertCurrency,
  convertStoreAmount,
  formatAmount,
  formatStoreAmount,
  formatStoreAmountRange,
  resolveStoreCurrency,
} from "@/lib/calculator";
import { currencyDecimals } from "@/lib/money";

const RWF_RATE = FALLBACK_RATES.RWF;

describe("store currency", () => {
  it("keeps the rate feed anchored to USD and the money base on the store currency", () => {
    expect(RATE_FEED_CURRENCY).toBe("USD");
    expect(DEFAULT_STORE_CURRENCY).toBe("RWF");
  });

  it("resolves the configured store currency and falls back when it is unsupported", () => {
    expect(resolveStoreCurrency("RWF")).toBe("RWF");
    expect(resolveStoreCurrency(" usd ")).toBe("USD");
    expect(resolveStoreCurrency("XYZ")).toBe("RWF");
    expect(resolveStoreCurrency(undefined)).toBe("RWF");
    expect(resolveStoreCurrency(42)).toBe("RWF");
  });
});

describe("conversion", () => {
  it("never converts an amount into its own currency", () => {
    expect(convertStoreAmount(300, "RWF", "RWF", FALLBACK_RATES)).toBe(300);
    expect(convertCurrency(300, "RWF", "RWF", FALLBACK_RATES)).toBe(300);
  });

  it("converts a store-currency amount into another currency", () => {
    expect(convertStoreAmount(300, "RWF", "USD", FALLBACK_RATES)).toBeCloseTo(300 / RWF_RATE, 10);
    expect(convertStoreAmount(1, "USD", "RWF", FALLBACK_RATES)).toBeCloseTo(RWF_RATE, 10);
  });
});

describe("formatting", () => {
  it("renders a store-currency amount without applying a rate", () => {
    // Regression: 300 RWF used to be multiplied by the USD->RWF rate and
    // rendered as "RWF 443,862".
    expect(formatStoreAmount(300, "RWF", "RWF", FALLBACK_RATES)).toBe("RWF\u00a0300");
    expect(formatStoreAmount(300, "RWF", "RWF", FALLBACK_RATES)).not.toContain("443");
  });

  it("converts before formatting when the shopper picks another currency", () => {
    expect(formatStoreAmount(300, "RWF", "USD", FALLBACK_RATES)).toBe("USD\u00a00.20");
    expect(formatStoreAmount(300, "RWF", "USD", FALLBACK_RATES, "symbol")).toBe("$0.20");
  });

  it("formats an amount that is already denominated in the target currency", () => {
    expect(formatAmount(300, "RWF")).toBe("RWF\u00a0300");
    expect(formatAmount(300, "USD")).toBe("USD\u00a0300.00");
  });

  it("formats a range in the display currency", () => {
    expect(formatStoreAmountRange(300, 500, "RWF", "RWF", FALLBACK_RATES)).toBe(
      "RWF\u00a0300 \u2013 RWF\u00a0500",
    );
    expect(formatStoreAmountRange(300, 200, "RWF", "RWF", FALLBACK_RATES)).toBe("RWF\u00a0300");
  });

  it("honours the configured symbol when the display style is a symbol", () => {
    expect(formatAmount(300, "RWF", "symbol", "FRw")).toBe("FRw 300");
    expect(formatAmount(300, "RWF", "code", "FRw")).toBe("RWF\u00a0300");
    expect(formatStoreAmount(300, "RWF", "RWF", FALLBACK_RATES, "symbol", "FRw")).toBe("FRw 300");
  });
});

describe("decimal places", () => {
  it("derives the decimals from the currency code, not from the symbol", () => {
    expect(currencyDecimals("RWF")).toBe(0);
    expect(currencyDecimals("USD")).toBe(2);
    expect(currencyDecimals("KES")).toBe(2);
    expect(currencyDecimals("FRw")).toBe(0);
    expect(currencyDecimals(undefined)).toBe(0);
  });
});
