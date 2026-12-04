# Production deployment checklist

## Environment (validate at startup)

- [ ] `MONGODB_URI` — Atlas connection string; function region and Atlas region verified to match
- [ ] `APP_SECRET`, `CUSTOMER_APP_SECRET`, `INVOICE_SIGNING_SECRET` (falls back to `APP_SECRET`; set separately in production)
- [ ] `NEXT_PUBLIC_SITE_URL` — final production origin (used for canonical URLs, feeds, invoices)
- [ ] `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — server only, never logged or committed; the upload path throws at upload time when missing (startup validation is a follow-up)
- [ ] `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` — public cloud name for the image loader
- [ ] `CLOUDINARY_UPLOAD_FOLDER` (default `solar-store`) / `MEDIA_STORAGE=cloudinary`
- [ ] `IMAGE_DELIVERY=cloudinary|proxy` — default `cloudinary`; proxy mode requires the CDN rule (see hosting doc)
- [ ] `NEXT_PUBLIC_RUM_SAMPLE_RATE` (default 0.2)
- [ ] `CRON_SECRET` for `/api/cron/*`, `INDEXNOW_KEY`, Google OAuth, SMTP, WhatsApp as needed
- [ ] `.env.local` values are set in the hosting dashboard, not committed

## Build and deploy

- [ ] `npm run qa` green (typecheck, lint, build, test-DB reseed, integrity, SEO, unit, e2e, a11y)
- [ ] `next build` completes with zero errors; warnings reviewed (pre-existing test-route "use cache" notices on `/api/test/order` only)
- [ ] `npm run budgets` reviewed — known failures (CSS, framework JS, fonts) documented in `PERFORMANCE_REPORT.md`
- [ ] `npm run images:warm` run **after** deploy (warms every Cloudinary variant)
- [ ] Smoke-check the live home, category and product pages return 200
- [ ] Rollback procedure ready: redeploy previous build; Atlas data is untouched by deploys

## Security

- [ ] HTTPS enforced; HSTS on
- [ ] Security headers present (CSP allows self + Cloudinary + `worker-src 'self'`, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy)
- [ ] `noindex` + `no-store` on `/invoice/*` and `/delivery/*` (configured in `next.config.ts`)
- [ ] Atlas network access restricted to the hosting provider's egress IPs; connection limits checked against the plan tier
- [ ] No `Set-Cookie` on cacheable responses (public pages are static/ISR)

## Caching

- [ ] Public pages static/ISR (build route table verified)
- [ ] `_next/static`, fonts, Cloudinary assets: `max-age=31536000, immutable`
- [ ] Service worker active: install/update flow verified, kill switch endpoint reachable, `/admin`, `/api`, auth, checkout, order, invoice, delivery, wishlist never cached

## Post-deploy verification (real Rwandan connection)

- [ ] TTFB and full page load measured from Kigali and Musanze (home, category, product, cart)
- [ ] Lighthouse on `slow4g` + `3g` with CPU throttling; numbers recorded in `PERFORMANCE_REPORT.md`
- [ ] Click-to-paint ≤ 100 ms on repeat navigation; back/forward restore ≤ 100 ms
- [ ] Cloudinary first-hit vs cached-hit compared after warm-up
- [ ] RUM samples arriving (Admin → Performance)

## Operations

- [ ] Atlas backups enabled; retention documented
- [ ] Error monitoring connected (host provider logs + error beacon)
- [ ] Cache purge procedure: on-demand revalidation from admin already covers category/product/homepage/navigation tags
- [ ] Cloudinary usage watched (transformations and bandwidth) — admin warning hook is a follow-up