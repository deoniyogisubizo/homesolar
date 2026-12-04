# Hosting and performance

## Status: measurements pending (required before hosting day)

The performance work in this repository is **implemented but not yet measured from
real Rwandan networks**. The table below records what exists, what was measured
with local tooling, and what still has to be measured before launch. Nothing in
this document claims a number that was not locally measured.

## 1. What was measured locally (repeatable)

| Measurement | Tool | Result |
|---|---|---|
| Route rendering mode per public route | `next build` output | Home `/` static (ISR 1m); `/categories`, `/category/[slug]`, `/guides`, product pages prerendered or ISR. No public storefront route is a function invocation on a cache hit. |
| Home HTML (gzip/Brotli) | `node scripts/check-budgets.mjs` | **40 KB** (budget 30 KB — over) |
| Total CSS (gzip) | same | **19 KB across 2 files** (budget 12 KB — over) |
| Framework baseline JS (root chunks, gzip) | same | **129 KB** (budget 90 KB — over; Next 16 framework floor) |
| Self-hosted fonts (gzip) | same | **134 KB across 6 files** (budget 40 KB — over; the frozen design needs all 5 IBM Plex Sans weights) |
| Storefront dynamic-rendering blockers | grep for `cookies()`/`headers()`/`beforeunload` in shared components | none found |

## 2. What must be measured before hosting day (not yet done)

These require network access from Rwanda and/or browser tooling; run them and
fill in the table:

1. **TTFB and full page load from Kigali and Musanze** (mobile + desktop) for:
   - Vercel with the function region closest to users,
   - the Atlas cluster region (must match the function region — **verify the
     Atlas region in the Atlas UI; the SRV hostname does not encode it**),
   - a CDN with an East-Africa PoP in front of origin (verify the nearest PoP
     for the candidate CDN before assuming one exists).
2. **Lighthouse CI** on home, category, product, cart, checkout with `slow4g`
   and `3g` + CPU throttling; targets: Performance ≥ 95 desktop `slow4g`,
   ≥ 90 mobile; LCP ≤ 1.5 s (`slow4g`), ≤ 2.5 s (`3g`), ≤ 4 s (`slow3g`),
   ≤ 6 s (custom `2g`); CLS 0.
3. **Click-to-paint on repeat navigation** with CDP throttling (target ≤ 100 ms).
4. **Back/forward restore** with Chromium's back/forward cache enabled
   (Playwright disables it by default; remove `--disable-back-forward-cache`
   for that test) — assert `pageshow.persisted`, zero image requests on restore,
   scroll within 1 px.
5. **Cloudinary first-hit vs cached-hit** timing: run `npm run images:warm`
   after deploy, then compare the first and second request timings for the same
   URL.

## 3. Image delivery mode

`IMAGE_DELIVERY=cloudinary|proxy` is documented in `.env.example`. The loader
(`src/lib/images/cloudinary.ts`) currently supports `cloudinary` only (default):
deterministic, versioned, `f_auto,q_auto,c_limit,w_<n>,fl_progressive,fl_lossy`
URLs straight from `res.cloudinary.com`, with `<link rel="preconnect">` and
`dns-prefetch` already emitted on every storefront page.

**Proxy mode** (serve images from the site's own origin via
`/img/<transformations>/<publicId>` so the existing HTTP connection is reused)
is **not implemented**. Decide the default only after measuring both modes on
the `3g` and `2g` profiles; on those profiles the extra DNS + TCP + TLS to
`res.cloudinary.com` can cost seconds, so proxy mode may win. The CDN rule to
implement if it wins:

```
# pseudo-rule for the CDN in front of the origin
route: /img/*  ->  https://res.cloudinary.com/<cloud>/image/upload/*  (cache: 1 year, immutable)
```

## 4. Compression and protocol

- Brotli is enabled for text assets at the edge by default (Vercel/CDN).
- `_next/static`, fonts and Cloudinary assets are served with
  `Cache-Control: public, max-age=31536000, immutable` (Cloudinary delivery URLs
  are immutable because they carry the version segment).
- Public pages are static/ISR and set no `Set-Cookie`, so the browser
  back/forward cache is not blocked (no `no-store` on cacheable responses).

## 5. Region configuration

- Function region is configurable per deployment (Vercel project settings or
  `preferredRegion` in the route handlers); pick the region closest to Rwandan
  users **and** to the Atlas cluster.
- Atlas: keep the function region and the Atlas region in the same region.
  The free tier has a limited region list — verify availability before
  choosing.

## 6. Service worker and cache policy

Implemented in `public/sw.js` (vanilla, no dependency):

- navigations: stale-while-revalidate with navigation preload, max 50 entries /
  7 days, `/offline` fallback;
- `_next/static`, fonts, Cloudinary images: cache-first, long expiry, image
  cache capped at 200 entries with oldest-first eviction and quota handling;
- public GET APIs (`by-ids`, `trending`, `compare`, `search`, in-stock
  categories): stale-while-revalidate, 60 s max age, 50 entries;
- never cached: `/admin/*`, `/api/*` mutations, auth/account, `/checkout`,
  `/order/*`, `/invoice/*`, `/delivery/*`, `/wishlist`, `/cart`, and any
  response with `Set-Cookie`/private headers (those paths are bypassed
  entirely);
- RSC (`?_rsc=`) requests are left to the Next.js router cache;
- versions activate on the next navigation; kill switch at
  `GET /api/performance/service-worker` (Setting `performance.serviceWorkerEnabled=false`
  makes the worker unregister and clear every cache).

Prices and stock are re-validated server-side at cart and checkout, so a cached
price can never reach an order.