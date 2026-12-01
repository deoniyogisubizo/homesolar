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
 * Price tag used on product cards: a rounded container split into two columns,
 * the currency label on the left and the amount on the right.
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
    <div
      className={`flex h-7 items-center overflow-hidden rounded-full border border-line bg-tile ${className ?? ""}`}
      data-testid={testId}
    >
      <span className="flex h-full shrink-0 items-center self-stretch px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
        {currency}
      </span>
      <span className="flex h-full min-w-0 flex-1 items-center justify-end bg-white px-3 text-[12px] font-bold leading-none text-ink">
        <span className="truncate">{amount}</span>
      </span>
    </div>
  );
}
