/**
 * Money is stored and displayed in major units (for example 12.34), but every
 * calculation is performed in integer minor units so binary floating point
 * cannot introduce half-cent drift between the cart, order, invoice, WhatsApp
 * message and structured data.
 */
import { CURRENCIES, isCurrencyCode } from "@/lib/calculator";

export const MONEY_SCALE = 100;

export function toMinor(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return Math.round((value + sign * Number.EPSILON) * MONEY_SCALE);
}

export function fromMinor(minor: number): number {
  if (!Number.isFinite(minor)) return 0;
  return minor / MONEY_SCALE;
}

/** Rounds a major-unit amount to two decimal places. */
export function roundMoney(value: number): number {
  return fromMinor(toMinor(value));
}

export function addMoney(...values: number[]): number {
  return fromMinor(values.reduce((sum, value) => sum + toMinor(value), 0));
}

export function subMoney(left: number, right: number): number {
  return fromMinor(toMinor(left) - toMinor(right));
}

export function mulMoney(unitPrice: number, quantity: number): number {
  return fromMinor(toMinor(unitPrice) * Math.trunc(quantity));
}

export function percentOfMoney(base: number, percent: number): number {
  return fromMinor(Math.round((toMinor(base) * percent) / 100));
}

export function minMoney(...values: number[]): number {
  return fromMinor(Math.min(...values.map(toMinor)));
}

export function maxMoney(...values: number[]): number {
  return fromMinor(Math.max(...values.map(toMinor)));
}

export function clampMoney(value: number, minimum: number, maximum: number): number {
  return minMoney(maxMoney(value, minimum), maximum);
}

export function moneyEquals(left: number, right: number): boolean {
  return toMinor(left) === toMinor(right);
}

export function formatMoney(value: number, minimumFractionDigits = 2): string {
  return roundMoney(value).toLocaleString("en-US", {
    minimumFractionDigits,
    maximumFractionDigits: minimumFractionDigits,
  });
}

/** Alias that forces a number argument - useful when TypeScript can't narrow types. */
export function formatMoneySafe(value: number | string | null | undefined, minimumFractionDigits = 2): string {
  if (value === null || value === undefined) return formatMoney(0, minimumFractionDigits);
  return formatMoney(typeof value === "number" ? value : Number(value) || 0, minimumFractionDigits);
}

export function formatMoneyWithSymbol(value: number | string | null | undefined, symbol: string = "FRw", minimumFractionDigits = 0): string {
  const num = typeof value === "number" ? value : (value === null || value === undefined ? 0 : Number(value) || 0);
  return symbol + formatMoney(num, minimumFractionDigits);
}

/**
 * Decimal places used when rendering a currency. Derived from the currency
 * code (RWF has none, USD has two) rather than from the display symbol, so a
 * custom symbol such as "FRw" cannot silently change the number of decimals.
 */
export function currencyDecimals(currency: string | null | undefined): number {
  const code = (currency ?? "").trim().toUpperCase();
  return isCurrencyCode(code) ? CURRENCIES[code].decimals : 0;
}
