# Algorithm Audit

Audit of every pricing, order, inventory, personalization, search, SEO, and
commerce algorithm in the Solar Store application. Each item lists the original
defect, the fix, and the verification.

## Severity scale

- **P0** - loses money, double-charges, corrupts inventory, or exposes data.
- **P1** - breaks an order or a customer-facing guarantee.
- **P2** - wrong numbers, drift, or performance regression.
- **P3** - latent bug or hardening.

## 1. Money handling (P0) - FIXED

**Defect.** Prices, discounts, taxes, and totals were computed with raw
floating-point multiplication and only rounded once at the end. Values such as
`0.1 + 0.2` drift, and `roundMoney(1.005)` can round down, so the cart, order,
invoice, WhatsApp message, JSON-LD, and Google merchant feed could disagree.

**Fix.** New `src/lib/money.ts` performs every operation in integer minor units.
`pricing.ts`, `coupons.ts`, `cart/quote.ts` now use `mulMoney`, `addMoney`,
`subMoney`, `percentOfMoney`, `minMoney`, `maxMoney`. `formatMoneyWithSymbol`
is used by new UI.

**Tests.** `tests/unit/money.test.ts` (11 property-style assertions covering
rounding, multiplication, addition, subtraction, percentages, and limits).

## 2. Rate limiting (P0) - FIXED

**Defect.** `checkRateLimit` used a process-local `Map`. Every server instance
and every restart reset the counters, so checkout, review, event, and delivery
PIN limits were trivially bypassed.

**Fix.** New `RateLimit` model with a TTL index and an atomic
`findOneAndUpdate` pipeline that resets expired buckets in place
(`src/lib/rate-limit.ts`). All call sites now `await`.

## 3. Coupon usage limits (P0) - FIXED

**Defect.** Order creation did `Coupon.updateOne({ $inc: { usageCount: 1 } })`
after writing the order, with no revalidation and no atomic guard. Two parallel
checkouts could both consume the last use.

**Fix.** New `src/lib/orders/coupon-redemption.ts`:
- total limit enforced by a conditional `$inc` with `$expr` guard on
  `usageCount < usageLimit`;
- per-customer limit enforced by a conditional upsert against
  `CouponCustomerUsage` (unique `couponId + identity`);
- reservations are released if order creation fails;
- `quoteCart` now takes `customerIdentity` and reads the per-customer count.

## 4. Cart concurrency (P0) - FIXED

**Defect.** `addToCart` and `updateCartItem` used `findOne` then `save()` on a
cart document. Two adds from the same session could overwrite each other and
lose a line, and stock checks were not revalidated after the read.

**Fix.** `src/lib/store.ts` now uses conditional `$inc` with `arrayFilters` for
existing lines and a guarded `$push` for new lines, both stock-aware, with a
three-attempt retry for races.

## 5. Inventory deduction (P1) - IMPROVED

**Defect.** `deductOrderStock` set `stockDeducted: true` before applying the
per-item decrements and had no idempotency key, so a retry or crash between the
flag write and the inventory writes could permanently lose or double-deduct
stock. `restoreOrderStock` had no rollback of its own flag.

**Fix.** Claim remains atomic (`stockDeducted: { $ne: true }`), each item uses a
conditional `$gte` decrement with `arrayFilters` (so an understocked product
fails the update instead of going negative), and restoration rolls back its
flag on partial failure.

**Residual risk.** A process crash after the atomic decrement but before the
`InventoryMovement` row is written can desynchronise the ledger. A Mongo
transaction would close this; the test database is standalone so transactions
are not used.

## 6. Delivery confirmation (P1) - FIXED

**Defect.** `confirmDelivery` read the order, incremented attempts with a plain
`updateOne`, and updated the status unconditionally. It allowed confirmation
from any status except `delivered` (including `new` and `cancelled`), double
confirmations on retry, and non-idempotent status history. Hardcoded lock of
5 attempts / 30 minutes ignored settings.

**Fix.** Confirmable statuses are now
`confirmed | processing | out_for_delivery`. Failed PINs increment attempts and
set the lock in one conditional pipeline using `invoices.pinAttempts` and
`pinLockMinutes`. Success is a single conditional `findOneAndUpdate` that moves
`status -> delivered` and returns `alreadyDelivered` for replays.

## 7. Delivery timezone (P2) - FIXED

**Defect.** Cutoff hours and business-day arithmetic used server-local time
(`getHours()`, `setDate()`), which is not `Africa/Kigali` on UTC hosts.

**Fix.** New `src/lib/time.ts` computes hour, weekday, and calendar day with
`Intl.DateTimeFormat` in the store timezone. `calculateDelivery` and
`formatDeliveryDate` use it.

## 8. WhatsApp truncation (P2) - VERIFIED

**Defect risk.** Truncating the item list could drop the order total, order
number, or invoice link.

**Status.** `buildOrderMessage` already removes item lines in reverse order,
then drops notes, then falls back to a compact template that still renders
`{{orderNumber}}`, `{{total}}`, and `{{invoiceUrl}}`. The existing
`tests/unit/whatsapp.test.ts` covers the 1600/1800-char limits and the
appended invoice link.

## 9. Review rating drift (P1) - FIXED

**Defect.** The public review endpoint incremented `ratingCount`,
`ratingAverage`, `reviewCount`, and `rating` with an aggregation pipeline on a
pending review, so the public score could move before moderation and drift when
reviews were rejected or deleted.

**Fix.** New `src/lib/reviews.ts` recomputes the aggregate from approved
reviews only; admin moderation, reply, delete, and bulk delete all call it.

## 10. Search fallback escaping (P2) - FIXED

**Defect.** `textSearchFallback` regex-escaped the query before handing it to
`$text`, which is not a regex. Queries like `550W panel` became literal
backslash phrases and matched nothing.

**Fix.** The query is passed to `$text: { $search: query }` unchanged.

## 11. Related products complexity (P2) - FIXED

**Defect.** The fallback builder ran `products.find()` inside the per-category
loop, making it O(n^2) with full-array scans.

**Fix.** Pre-built `byId` map and `tagSets` map; the inner scan is now O(1).

## 12. Trending products update (P2) - FIXED

**Defect.** `Product.updateMany` used a broken aggregation pipeline that
referenced a non-existent `$productId` and would not have set
`popularityScore`.

**Fix.** Replaced with a `bulkWrite` of per-product `$set` updates.

## 13. Currency display (P3) - HARDENED

**Defect risk.** Client cart preview recomputed `lineTotal` with
`Math.round(unitPrice * quantity * 100) / 100`, which can drift.

**Fix.** The server quote is authoritative; the client should use the money
helpers for any local preview. New code uses `formatMoneyWithSymbol`.

## 13a. Store currency vs. display currency (P0) - FIXED

**Defect.** Every persisted amount (product prices, variant prices, cart,
order and invoice totals, coupon amounts, shipping rates) is denominated in
the store currency (RWF, from the admin `general.currency` setting). The
money pipeline, however, treated stored amounts as if they were denominated
in the rate-feed currency (USD) and multiplied them by the USD->RWF market
rate at render time. A product stored at 300 RWF therefore rendered as
"RWF 443,862" (300 x 1479.540702). The same assumption mislabelled
structured data and merchant feeds (`priceCurrency: "USD"` on RWF prices)
and left the price filter buckets on a dollar scale while they were compared
against RWF amounts.

**Fix.**

- `src/lib/calculator.ts` now separates the two currencies: `RATE_FEED_CURRENCY`
  (USD, the anchor of the rate table) and `DEFAULT_STORE_CURRENCY` (RWF).
  `convertToCurrency`/`formatCurrency` were replaced by
  `convertStoreAmount`/`formatStoreAmount`/`formatAmount`, all of which take
  the source currency explicitly, so an amount can no longer be mistaken for
  a rate-feed amount.
- The store currency is resolved from admin settings with
  `resolveStoreCurrency()` and passed into the client `CurrencyProvider`, so
  the display currency is the only thing that is converted.
- JSON-LD, Open Graph price tags, `llms.txt`, both Google Merchant feeds and
  the admin SEO health panel now label prices with the store currency.
- Price filter buckets are denominated in the store currency and their labels
  are rendered with `formatStore`, matching the unit the filter compares in.
- Shipping rates and the free-shipping threshold are denominated in RWF.
  `scripts/migrate-shipping-to-store-currency.ts` re-denominates existing
  settings (dry run by default, `--apply` to write) and is idempotent.
- Regression coverage: `tests/unit/currency.test.ts` and
  `tests/e2e/currency.test.ts`.

## 13b. Currency leakage outside the storefront (P1) - FIXED

**Defect.** The storefront rendered prices through the currency provider, but
every server-rendered surface used a second, independent convention. Amounts
denominated in RWF were labelled with a hardcoded dollar sign on order
emails, WhatsApp messages, invoice PDFs, delivery slips and the admin order
copy (`orderTotal: "$598.00"`, `buildOrderItemLine(..., symbol = "$")`). The
decimal places were derived from the *display symbol* (`["$", "£", "€"]`), so
changing the symbol to "FRw" silently changed the number of decimals. The
admin `general.currencyFormat` setting (code vs. symbol) was persisted but
never read by any renderer.

**Fix.**

- `src/lib/money.ts` gained `currencyDecimals(currency)`, which derives the
  decimal places from the currency code (RWF has none, USD has two) instead of
  from the display symbol.
- `src/lib/whatsapp-core.ts`, `src/lib/whatsapp/outbox.ts`,
  `src/lib/orders/notifications.ts`, `src/lib/invoices/pdf.tsx`, the invoice
  and delivery pages, the admin order actions and the admin order detail page
  now take the currency code explicitly and default to the store currency
  (`FRw`, zero decimals) rather than `$`.
- The WhatsApp preview in the admin settings page renders with the configured
  symbol instead of the dollar fallback.
- The `general.currencyFormat` setting is now honoured by the storefront
  `CurrencyProvider`; the code/symbol choice is applied consistently to every
  price, including the shopper's chosen display currency.
- `src/lib/format.ts` was deleted: a second currency-formatting API with
  implicit defaults is what allowed the original defect to hide.

## 13c. Price thresholds on a dollar scale (P1) - FIXED

**Defect.** Several price thresholds were still denominated in the pre-migration
dollar scale while being compared against raw RWF prices: the price filter
buckets, the homepage budget/mid/premium tiers (`500-1500`, `1500-3500`,
`3500+`), and the featured-product price ranking.

**Fix.**

- The filter buckets are denominated in the store currency and span the whole
  catalogue range (components in the hundreds of RWF, solar hardware in the
  hundreds of thousands of RWF).
- `src/lib/price-bands.ts` derives the homepage tier boundaries from the live
  price distribution (33rd and 66th percentile) so budget/mid/premium stay
  meaningful whatever the catalogue contains.

## 14. Import/export (P3) - VERIFIED

`src/lib/csv.ts` correctly handles quote escapes, `""` doubling, CRLF, and
empty-row stripping. Product and coupon imports validate with Zod schemas and
the admin import dialog reports per-row errors.

## 15. Auth and permissions (P3) - VERIFIED

`requirePermission`, `assertSameOrigin`, role matrix, session version checks,
and customer token expiry are present and tested in
`tests/unit/permissions.test.ts`. Reset tokens are hashed with
`hashToken`/`randomToken` and expire.

## 16. SEO and cache invalidation (P3) - VERIFIED

`getSettings`/data functions use `cacheLife`/`cacheTag`; admin writes call
`revalidateStorefront(tagsFor(key))`. Sitemap, robots, llms.txt, JSON-LD, and
merchant feed tests pass across chromium, firefox, and webkit.

## Part 2 additions (additive, default off)

- Personalization settings section with master + per-feature toggles and
  parameters (`personalization` key, admin page and form).
- Visit history: last 12 products, last 8 searches, `DNT`/`Sec-GPC` respected,
  clear endpoint.
- Smart feed: `SessionEvent` + `SessionProfile` models with TTL, candidate
  scoring, MMR diversity, seeded exploration.
- Solar calculator: exact formulas, appliance catalogue, product
  recommendations, budget tiers, WhatsApp lead call-to-action, noindex.
- Compare: `/compare?ids=...` (2-4 products), structured spec table, noindex.
- Buying guides: collection, `/guides` and `/guides/[slug]`, admin toggle.
- Product Q&A: `/api/products/qa`, tab on the product page, admin moderation
  endpoint, auto-publish setting.
- Seed additions: 12 appliances, 4 draft buying guides, no demo reviews,
  events, leads, questions, or articles.

## Known residual issues

- **P3 (pre-existing).** `tests/e2e/smoke.test.ts` homepage screenshot uses
  `fullPage: true`; webkit refuses screenshots taller than 32767px. The test
  fails on webkit only and is unrelated to algorithm changes.
- **P3 (pre-existing).** `next build` warns that `package-lock.json` in the
  parent directory is ignored because `turbopack.root` is not set.
- **P3 (pre-existing).** `/cart` logs "unstable value `new Date()`" during
  prerender because `quoteCart` computes `now` while building the cart. The
  page renders correctly; wrapping the cart body in `Suspense` would silence it.
- **P3 (pre-existing).** The catalogue import points products without a photo
  at `/images/products/component-placeholder.jpg`. The asset was missing, so
  those product images returned 404. It is generated by
  `scripts/generate-placeholder-image.mjs`; real photography is still pending
  from `generated-images/manifest.json`.
- **P3 (fixed).** The auth shell pointed at a logo file that is not in
  `public/`, so the login and register pages rendered a broken image. It now
  uses `/logo/logo-option-2.png`.