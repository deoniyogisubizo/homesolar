# Algorithm Specification

This document describes the algorithms and formulas used by the Solar Store
commerce engine, personalization features, and business rules. It is the
reference for testing and mutation coverage.

## 1. Money

All monetary math is performed in integer minor units (hundredths) to prevent
binary floating-point drift. See `src/lib/money.ts`.

- `toMinor(value)` = `Math.round(value * 100)` with EPSILON bias correction.
- `mulMoney(unit, qty)` = `toMinor(unit) * Math.trunc(qty)` -> `fromMinor`.
  Quantity is truncated so fractional quantities (invalid input) yield 0.
- `percentOfMoney(base, percent)` = `Math.round(toMinor(base) * percent / 100)`.
- `addMoney`, `subMoney`, `minMoney`, `maxMoney` operate in minor units.
- `formatMoneyWithSymbol(value, symbol, decimals)` prefixes the rounded value.

## 2. Campaign pricing

`src/lib/pricing.ts`

- Campaign status ladder: `expired` (endedAt set) > `paused` (inactive/pausedAt)
  > `scheduled` (now < startsAt) > `active` (now <= endsAt) > `expired`.
- Discounts:
  - percent: `percentOfMoney(basePrice, clamp(value, 0, 100))`
  - fixed: `max(value, 0)`
  - discount capped at `basePrice`.
- Selection: executable campaigns (active, respecting `stackWithCoupons`)
  filtered by scope (`store` | `products` | `categories`) minus
  `excludedProductIds`. Winner = highest priority, tie broken by largest
  discount amount. Effective price = `subMoney(basePrice, discount)`.

## 3. Coupon evaluation

`src/lib/coupons.ts`

- Status ladder: `archived` > `paused` > `exhausted` (usageCount >= usageLimit)
  > `scheduled` > `expired` > `active`.
- Eligible subtotal = sum of `mulMoney(unit, qty)` for lines matching scope.
- Free shipping coupons return `discount = 0, freeShipping = true`.
- Percent coupons: `percentOfMoney(eligible, clamp(value, 0, 100))`, then capped
  at `eligible` and `maxDiscount`.
- Fixed coupons: `max(value, 0)`, capped at `eligible` and `maxDiscount`.
- Minimum subtotal, per-customer limit, and usage limits are all enforced.

## 4. Cart quoting

`src/lib/cart/quote.ts`

- Per line: `unitPrice` = campaign effective price, `lineTotal` =
  `mulMoney(effectivePrice, quantity)`, `campaignDiscount` =
  `mulMoney(originalPrice - effectivePrice, quantity)`.
- Subtotal = sum of original line totals.
- `payableSubtotal` = `subMoney(subMoney(subtotal, campaignDiscount), couponDiscount)`,
  floored at 0.
- Tax = `percentOfMoney(payableSubtotal, taxRate)`.
- Total = `addMoney(payableSubtotal, shippingCost, tax)`.

## 5. Coupon redemption (atomic)

`src/lib/orders/coupon-redemption.ts`

- Total limit enforced by a single conditional `findOneAndUpdate` on
  `{ status: "active", startsAt <= now, endsAt >= now, $expr: usageCount < usageLimit }`
  with `$inc: { usageCount: 1 }`. Losing racers get `null`.
- Per-customer limit enforced by a conditional upsert on
  `{ couponId, identity, count: { $lt: limit } }` with `$inc: { count: 1 }` and a
  unique `(couponId, identity)` index. Duplicate-key errors trigger one retry.
- On order-create failure the reservation is released (decrement both counters).
- `CouponUsage` rows are written after order creation for audit/reporting.

## 6. Cart mutations (atomic)

`src/lib/store.ts`

- Add: conditional `$inc` on `items.$[item].quantity` guarded by
  `items: { $elemMatch: { product, variantSku, quantity: { $lte: available - quantity } } }`.
  If no line matches, a conditional `$push` guarded by
  `items: { $not: { $elemMatch: { product, variantSku } } }` inserts the line.
  Both paths use arrayFilters so concurrent writers cannot lose updates.
- Update quantity: single `$set` on `items.$[item].quantity` with arrayFilters.
- Remove: `$pull` filter.

## 7. Stock deduction and restoration

`src/lib/orders/stock.ts`

- `deductOrderStock` claims the order with `findOneAndUpdate({ stockDeducted: { $ne: true } }, { $set: { stockDeducted: true } })`.
- Per item: conditional atomic decrement with `variants.$[variant]` or `stock`
  and a `$gte` filter; throws `InsufficientStockError` if the filter misses.
- Already-applied items are rolled back on failure and the claim flag reset.
- `restoreOrderStock` mirrors the claim flag and direction.

## 8. Delivery confirmation

`src/lib/delivery.ts`

- Confirmable statuses: `confirmed`, `processing`, `out_for_delivery`.
- Failed PIN: single conditional pipeline increments `deliveryCodeAttempts` and
  sets `deliveryCodeLockedUntil` when attempts >= `pinAttempts` (from settings).
- Success: single conditional `findOneAndUpdate` moves
  `status -> delivered`, sets proof, resets attempts, pushes status history.
  A losing racer returns `alreadyDelivered`.
- Cutoff hours and business-day arithmetic use the `Africa/Kigali` timezone
  via `Intl.DateTimeFormat` (`src/lib/time.ts`).

## 9. Rate limiting

`src/lib/rate-limit.ts`

- `checkRateLimit(key, limit, windowMs)` is a single atomic
  `findOneAndUpdate` pipeline on the `RateLimit` collection:
  - Expired buckets (`expiresAt <= now` or missing) reset to count 1 and a new
    window; otherwise count increments.
  - A TTL index (`expireAfterSeconds: 0`) removes stale rows even without reads.
  - Returns `count <= limit`. Shared across processes and restarts.

## 10. Review ratings

`src/lib/reviews.ts`

- Product `ratingAverage`, `ratingCount`, `reviewCount`, and `rating` are always
  recomputed from `Review.aggregate({ status: "approved" })`.
- New reviews start `pending` and do not move the public score until approved.
- Admin approve/reject/delete all recompute.

## 11. Search ranking

`src/lib/search.ts`

- Primary path: Atlas Search (`products_search` index) with autocomplete on
  `name` (boost 3) and fuzzy text over
  `name/description/shortDescription/tags/brand`.
- Fallback path: MongoDB `$text` search (no regex escaping - `$text` is not a
  regex).
- Score = `textRelevance * 0.6 + popularity * 0.25 + inStock * 0.1 + recency * 0.05`
  with `inStock` as the primary sort key.

## 12. Related products

`src/lib/related-products.ts`

- Co-purchase pairs aggregated from orders in revenue statuses with confidence
  and lift thresholds (`coPurchaseMinOrders`, `confidenceThreshold`,
  `liftThreshold`).
- Fallback: same-category candidates within the price band, scored by tag
  Jaccard similarity (fallback_tag) or flat category weight (fallback_category).
- Fallback uses O(n) category index + product map (previously O(n^2)).

## 13. Trending

`src/lib/trending.ts`

- Weighted event score with exponential time decay:
  `weight * exp(-ageDays / halfLifeDays)`.
- `PopularityScore` and `Product.popularityScore` are updated by `bulkWrite`.

## 14. Solar calculator

`src/app/api/calculator/quote/route.ts`

- Daily consumption = `sum(powerWatts * dailyHours * quantity) / 1000` (kWh).
- System kW = `dailyConsumption / (peakSunHours * (1 - losses))` where
  `losses = 0.15`, `peakSunHours = 5`.
- Panel count = `ceil(systemKw * 1000 / 550)`.
- Battery kWh = `dailyConsumption * backupHours / DoD` where `DoD = 0.8`.
- Inverter kW = `systemkW * 1.25`.
- Budget tier from estimated cost: `< 500000` starter, `< 1500000` standard,
  else premium.
- Tariff savings = `dailyConsumption * 30 * tariffPerKwh`.
- Payback months = `estimatedCost / tariffSavingsMonthly` (integer).

## 15. Smart feed

`src/app/api/feed/route.ts`

- Candidate pool from session events (decayed weights), category interests from
  the session profile, and popularity fallback.
- Final score = candidate score + `discountPercent * 0.1` (campaign bonus).
- MMR diversity: `lambda * score - (1 - lambda) * maxTagJaccard(selected)`.
- Exploration: `floor(limit * explorationPercent / 100)` shuffled candidates.

## 16. Visit history

`src/app/api/visit-history/route.ts`

- Last 12 unique products, last 8 unique search queries (case-insensitive
  de-duplication, most-recent first).
- Records are ignored when the request carries `DNT: 1` or `Sec-GPC: 1`.
- `DELETE` clears the server-side history for the session.

## 17. Feature toggles

`src/lib/admin/settings-defaults.ts` -> `personalization`

- Master `enabled` gates every feature.
- Sub-features: `recentlyViewed`, `recentSearches`, `smartFeed`, `compare`,
  `solarCalculator`, `leads`, `guides`, `questions`.
- All defaults are conservative (master off), so first-time visitors and
  existing pages are unchanged until an admin opts in.