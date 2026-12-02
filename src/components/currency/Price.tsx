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
      className={`inline-grid h-9 w-full min-w-0 grid-cols-[42%_58%] items-stretch overflow-hidden rounded-full border-2 border-brand/20 bg-tile shadow-[0_2px_10px_rgba(11,31,58,0.08)] sm:h-10 sm:w-auto sm:min-w-[180px] sm:grid-cols-2 ${className ?? ""}`}
      data-testid={testId}
    >
      <span className="flex h-full min-w-0 items-center justify-center px-0.5 text-[9px] font-bold uppercase tracking-[0.06em] text-brand sm:px-2 sm:text-[11px] sm:tracking-[0.1em]">
        {currency}
      </span>
      <span className="flex h-full min-w-0 items-center justify-center border-l border-brand/15 bg-white px-1 text-[12px] font-extrabold leading-none text-brand sm:px-2 sm:text-[15px]">
        <span className="truncate">{amount}</span>
      </span>
    </div>
  );
}
