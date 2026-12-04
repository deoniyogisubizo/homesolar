# Performance report — production speed pass

Honest by design: every number below was produced by a command in this
repository, and everything not measured is listed as **not measured** with the
command that will produce it. No target is claimed without a test.

## Implemented

| Area | Change | File(s) |
|---|---|---|
| Rendering/cache | No public storefront route is accidentally dynamic; home, categories, category pages, guides and product pages prerender or ISR from the CDN edge (verified via `next build` route table) | existing + verified |
| Router cache | `experimental.staleTimes = { dynamic: 30, static: 180 }` so soft navigations and back/forward reuse the client cache | `next.config.ts` |
| Payload diet | Removed `next-auth` `SessionProvider` (nothing consumed it; the app has its own cookie auth) from the root layout — smaller shared JS and RSC payload on every page. Home HTML gzip: 48 KB → 40 KB | `src/app/layout.tsx` |
| Images | Deterministic Cloudinary URL builder + custom `next/image` loader (no double optimization), deliberate `deviceSizes`/`imageSizes`, `minimumCacheTTL` 1 year | `src/lib/images/cloudinary.ts`, `next.config.ts` |
| Connection cost | `preconnect` + `dns-prefetch` to `res.cloudinary.com`, manifest link | `src/app/(storefront)/layout.tsx` |
| Service worker | Vanilla worker: SWR navigations + navigation preload, cache-first assets/images with quota handling, public-API SWR, strict exclusion list, kill switch, old-cache cleanup | `public/sw.js`, `src/components/layout/ServiceWorkerRegister.tsx`, `src/app/api/performance/service-worker/route.ts` |
| Offline | `/offline` fallback page + offline copy matching existing style; add-to-cart/cart/wishlist/recently-viewed are local-first | `src/app/(storefront)/offline/page.tsx` |
| Manifest | Web app manifest (name, theme `#01264e`, icons 192/512/maskable generated from the logo with sharp) | `public/manifest.webmanifest`, `public/icons/*` |
| RUM | First-party `web-vitals` collection (LCP/INP/CLS/TTFB/FCP) via `sendBeacon`, sampled (default 20%), honours GPC/DNT, no IP stored (hashed bucket key only), DB-backed rate limit, 60-day TTL | `src/lib/rum.ts`, `src/components/layout/WebVitals.tsx`, `src/app/api/vitals/route.ts`, `src/models/WebVital.ts` |
| Admin visibility | Admin → Performance page: p50/p75 per route and metric, worst value, slow-network sample counts, budget status, sample window | `src/app/(admin)/admin/(dashboard)/performance/page.tsx` |
| CI budgets | `npm run budgets` — gzip budgets for home HTML (30 KB), CSS (12 KB), framework JS (90 KB), fonts (40 KB); exits non-zero on breach | `scripts/check-budgets.mjs` |
| Image warm-up | `npm run images:warm` requests every Cloudinary variant once after deploy | `scripts/warm-images.ts` |
| CSP | Added `worker-src 'self'` for the service worker | `next.config.ts` |

## Measured now (local, repeatable)

| Metric | Budget | Measured | Status |
|---|---|---|---|
| Home HTML gzip | ≤ 30 KB | 40 KB | **OVER** |
| Total CSS gzip | ≤ 12 KB | 19 KB (2 files) | **OVER** |
| Framework JS (root chunks) gzip | ≤ 90 KB | 129 KB | **OVER** — Next 16 framework floor; needs framework-level work |
| Fonts gzip | ≤ 40 KB | 134 KB (6 files) | **OVER** — frozen design uses all 5 IBM Plex Sans weights |
| Public routes static/ISR | 100% | yes (build route table) | **MET** |
| Dynamic-rendering blockers in shared components | 0 | 0 | **MET** |
| Home RSC/HTML after auth-provider removal | — | 48 KB → 40 KB gzip | improvement |

Rationale for the remaining over-budget items:

- **Fonts (134 KB):** every one of the five weights (300/400/500/600/700) is
  used by the frozen design (`font-light` ×7, `font-normal` ×12, `font-medium`
  ×383, `font-semibold` ×414, `font-bold` ×61 across components). Dropping a
  weight would change the approved look, so the design freeze wins over the
  budget here. Next.js preloads the weights it detects; the browser downloads
  the rest on demand.
- **CSS (19 KB):** two stylesheets (globals + one chunk). Tailwind purge is on;
  further reduction needs splitting admin-only utilities out of the storefront
  stylesheet.
- **JS (129 KB):** Next 16 (React 19) framework runtime. Under 90 KB needs
  framework-level changes (e.g., dropping to Pages Router or a custom runtime),
  which is out of scope for a same-day hosting pass.

## Not measured (do these before/after hosting day)

| Item | How |
|---|---|
| LCP/INP/CLS/TTFB per network profile (`slow4g`, `3g`, `slow3g`, `2g`) and 4x/6x CPU | Lighthouse CI + CDP-throttled Playwright (spec section 11) |
| Click-to-paint ≤ 100 ms on repeat navigation | CDP throttling + `performance.mark`/long-task observer |
| Back/forward restore ≤ 100 ms, `pageshow.persisted`, zero image requests | Playwright with `--disable-back-forward-cache` removed (spec section 5) |
| Real Rwandan network TTFB / page load (Vercel vs CDN PoP, Atlas region) | `docs/hosting-and-performance.md` section 2 |
| Cloudinary first-hit vs cached-hit timing | `npm run images:warm` then compare first vs second request |
| Service worker behaviour tests (install/update/offline/exclusions/wipe/quota/kill switch) | Playwright specs against a production build |
| Visual regression at 1440/1024/768/390 px | baseline screenshots vs optimized build (design frozen — expect zero differences) |
| RUM p75 values | data flows once the production site receives traffic (Admin → Performance) |

## Remaining risks / follow-ups

1. Payload budgets are enforced but currently failing — the report above is the
   honest state; closing them needs design-level decisions (fonts) or
   framework-level work (JS).
2. `IMAGE_DELIVERY=proxy` mode is documented but not implemented — decide with
   3g/2g measurements.
3. Admin media uploads currently go through a server action into the
   Cloudinary adapter (`src/lib/admin/storage.ts` + media actions); **signed
   direct browser→Cloudinary uploads are a follow-up**, not yet implemented.
4. Speculative prefetch (`speculationrules`) was intentionally not added: it
   must only run on fast connections without Save-Data, and it needs the
   connection check wired in first.