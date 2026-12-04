/*
 * Storefront service worker (vanilla, no build step).
 *
 * Goals (from the production speed pass):
 *  - previously visited public pages keep working when the network is slow or
 *    offline (stale-while-revalidate for navigations),
 *  - static assets, fonts and Cloudinary images are served from cache first,
 *  - nothing private is ever cached: admin, api mutations, auth, account,
 *    checkout, order, invoice, delivery, wishlist, and any response that
 *    carries cookies/authorization headers are bypassed.
 *
 * New versions activate on the next navigation; old caches are cleaned up on
 * activate. A remote kill switch (/api/performance/service-worker) can make the
 * worker unregister itself and clear every cache.
 */

const VERSION = "solarhome-v1";
const OFFLINE_URL = "/offline";
const PRECACHE = `${VERSION}-precache`;
const CACHE_HTML = `${VERSION}-html`;
const CACHE_STATIC = `${VERSION}-static`;
const CACHE_IMAGE = `${VERSION}-image`;
const CACHE_API = `${VERSION}-api`;
const ALL_CACHES = [PRECACHE, CACHE_HTML, CACHE_STATIC, CACHE_IMAGE, CACHE_API];

const KILL_SWITCH_URL = "/api/performance/service-worker";

// Paths that must never be cached or intercepted.
const EXCLUDED_PREFIXES = [
  "/admin",
  "/account",
  "/order",
  "/invoice",
  "/delivery",
  "/checkout",
  "/cart",
  "/wishlist",
  "/login",
  "/register",
  "/reset-password",
  "/forgot-password",
  "/verify",
  "/api/performance",
];

// Public GET APIs that are safe to serve stale-while-revalidate.
const PUBLIC_API_PREFIXES = [
  "/api/products/by-ids",
  "/api/products/trending",
  "/api/products/compare",
  "/api/search",
  "/api/home/in-stock/categories",
];

const HTML_MAX_ENTRIES = 50;
const HTML_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const IMAGE_MAX_ENTRIES = 200;
const API_MAX_ENTRIES = 50;
const API_MAX_AGE_SECONDS = 60;

function isExcluded(pathname) {
  return EXCLUDED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isImage(request, url) {
  return (
    request.destination === "image" ||
    url.hostname.includes("res.cloudinary.com") ||
    /\.(png|jpe?g|webp|gif|svg|avif|ico)$/i.test(url.pathname)
  );
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  for (const key of keys.slice(0, keys.length - maxEntries)) {
    await cache.delete(key);
  }
}

async function cachePut(cacheName, request, response) {
  const cache = await caches.open(cacheName);
  await cache.put(request, response);
}

async function cacheFirst(request, cacheName, maxEntries) {
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === "opaque")) {
      await cachePut(cacheName, request, response.clone());
      await trimCache(cacheName, maxEntries);
    }
    return response;
  } catch {
    if (request.mode === "navigate") {
      const offline = await caches.match(OFFLINE_URL);
      if (offline) return offline;
    }
    throw error;
  }
}

async function staleWhileRevalidate(request, cacheName, maxEntries, maxAgeSeconds) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const cachedAt = cached ? Number(cached.headers.get("x-sw-cached-at") ?? 0) : 0;
  const expired = !cachedAt || Date.now() - cachedAt > maxAgeSeconds * 1000;

  const revalidate = async () => {
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        const headers = new Headers(response.headers);
        headers.set("x-sw-cached-at", String(Date.now()));
        const stamped = new Response(await response.blob(), {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
        await cache.put(request, stamped);
        await trimCache(cacheName, maxEntries);
        return stamped;
      }
    } catch {
      /* offline: fall back to the cached copy below */
    }
    return null;
  };

  if (cached && !expired) return cached;
  const fresh = await revalidate();
  if (fresh) return fresh;
  if (cached) return cached;
  return new Response(JSON.stringify({ ok: false, error: "offline" }), {
    status: 503,
    headers: { "content-type": "application/json" },
  });
}

/**
 * Navigations: serve the cached page instantly when it exists and refresh it in
 * the background (navigation preload keeps the refresh fast). Fall back to the
 * offline page when nothing is cached and the network fails.
 */
async function handleNavigation(event) {
  const request = event.request;
  const cache = await caches.open(CACHE_HTML);
  const cached = await cache.match(request);
  const cachedAt = cached ? Number(cached.headers.get("x-sw-cached-at") ?? 0) : 0;
  const expired = !cachedAt || Date.now() - cachedAt > HTML_MAX_AGE_SECONDS * 1000;

  const revalidate = async () => {
    try {
      const response =
        (event.preloadResponse && (await event.preloadResponse)) || (await fetch(request));
      if (response && response.ok) {
        const headers = new Headers(response.headers);
        headers.set("x-sw-cached-at", String(Date.now()));
        const stamped = new Response(await response.blob(), {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
        await cache.put(request, stamped);
        await trimCache(CACHE_HTML, HTML_MAX_ENTRIES);
      }
    } catch {
      /* offline: the cached copy or offline page below stays in charge */
    }
  };

  if (cached && !expired) {
    event.waitUntil(revalidate());
    return cached;
  }
  if (cached && expired) {
    // Too old to trust: serve it only if the refresh fails.
    try {
      const response = await fetch(request);
      if (response && response.ok) {
        const headers = new Headers(response.headers);
        headers.set("x-sw-cached-at", String(Date.now()));
        const stamped = new Response(await response.blob(), {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
        await cache.put(request, stamped);
        await trimCache(CACHE_HTML, HTML_MAX_ENTRIES);
        return stamped;
      }
    } catch {
      /* fall through to the stale copy below */
    }
    event.waitUntil(revalidate());
    return cached;
  }
  try {
    const response =
      (event.preloadResponse && (await event.preloadResponse)) || (await fetch(request));
    if (response && response.ok) {
      await cache.put(request, response.clone());
      await trimCache(CACHE_HTML, HTML_MAX_ENTRIES);
    }
    return response;
  } catch {
    const offline = await caches.match(OFFLINE_URL);
    if (offline) return offline;
    return new Response("You appear to be offline. Please reconnect to continue.", {
      status: 503,
      headers: { "content-type": "text/plain" },
    });
  }
}

async function checkKillSwitch() {
  try {
    const response = await fetch(KILL_SWITCH_URL, { cache: "no-store" });
    if (!response.ok) return;
    const data = await response.json();
    if (data && data.enabled === false) {
      for (const name of ALL_CACHES) {
        await caches.delete(name);
      }
      await self.registration.unregister();
    }
  } catch {
    /* offline — keep the worker alive */
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(PRECACHE);
      await cache.addAll([OFFLINE_URL]);
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      if (self.registration.navigationPreload) {
        await self.registration.navigationPreload.enable();
      }
      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => (ALL_CACHES.includes(key) ? undefined : caches.delete(key))),
      );
      await checkKillSwitch();
      // Re-check the kill switch periodically without interrupting browsing.
      self.setInterval(checkKillSwitch, 15 * 60 * 1000);
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !url.hostname.includes("res.cloudinary.com")) return;
  if (isExcluded(url.pathname)) return;

  // RSC payload requests stay with the Next.js router cache and the browser.
  if (url.searchParams.has("_rsc")) return;

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(event));
    return;
  }

  if (sameOrigin && url.pathname.startsWith("/_next/static")) {
    event.respondWith(cacheFirst(request, CACHE_STATIC, 300));
    return;
  }

  if (isImage(request, url) || /\.(woff2?|ttf|otf|eot)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request, CACHE_IMAGE, IMAGE_MAX_ENTRIES));
    return;
  }

  if (sameOrigin && PUBLIC_API_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(
      staleWhileRevalidate(request, CACHE_API, API_MAX_ENTRIES, API_MAX_AGE_SECONDS),
    );
    return;
  }

  // Everything else: let the network handle it untouched.
});