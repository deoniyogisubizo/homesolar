"use client";

import { useCurrency } from "@/components/currency/CurrencyProvider";
import { currencyDecimals, formatMoney } from "@/lib/money";

export function Price({
  value,
  className,
  testId,
}: {
  value: number;
  className?: string;
  testId?: string;
}) {
  const { format } = useCurrency();
  return (
    <span className={className} data-testid={testId}>
      {format(value)}
    </span>
  );
}

export function PriceRange({
  price,
  priceMax,
  className,
  testId,
}: {
  price: number;
  priceMax?: number | null;
  className?: string;
  testId?: string;
}) {
  const { format } = useCurrency();
  const label =
    priceMax && priceMax > price
      ? `${format(price)} \u2013 ${format(priceMax)}`
      : format(price);

  return (
    <span className={className} data-testid={testId}>
      {label}
    </span>
  );
}

/**
 * Price tag used on product cards. Deliberately not a boxed widget: the
 * currency sits as a small muted label and the amount carries the weight,
 * with tabular numerals so prices line up across a product grid.
 */
export function PriceTag({
  price,
  priceMax,
  className,
  testId,
}: {
  price: number;
  priceMax?: number | null;
  className?: string;
  testId?: string;
}) {
  const { currency, convert } = useCurrency();
  const decimals = currencyDecimals(currency);

  const minimum = convert(price);
  const maximum = priceMax && priceMax > price ? convert(priceMax) : null;
  const amount = maximum
    ? `${formatMoney(minimum, decimals)} \u2013 ${formatMoney(maximum, decimals)}`
    : formatMoney(minimum, decimals);

  return (
    <span
      className={`inline-flex min-w-0 max-w-full items-baseline justify-center gap-1.5 ${className ?? ""}`}
      data-testid={testId}
    >
      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted sm:text-[11px]">
        {currency}
      </span>
      <span className="truncate text-[17px] font-bold leading-none tabular-nums text-ink sm:text-[19px]">
        {amount}
      </span>
    </span>
  );
}
