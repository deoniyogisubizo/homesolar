import type { NextConfig } from "next";

// next/image only optimizes images from configured remote hosts (Next.js 16).
// res.cloudinary.com serves every product/category image after the reseed;
// the legacy hosts below cover the hand-entered Excel image URLs that are
// still in the database until the reseed replaces them.
const imageHosts = [
  "res.cloudinary.com",
  "i.ebayimg.com",
  "media.rs-online.com",
  "botland.store",
  "cdn.awsli.com.br",
];

const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  {
    key: "Content-Security-Policy",
    value: `default-src 'self'; img-src 'self' data: blob: https:; font-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}; connect-src 'self' https:; worker-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`,
  },
];

const noindexHeaders = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

const privatePaths = [
  "/cart",
  "/checkout",
  "/account/:path*",
  "/order/:path*",
  "/search",
  "/wishlist",
  "/admin/:path*",
  "/api/:path*",
];

const noindexPaths = ["/invoice/:path*", "/delivery/:path*"];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["sharp", "nodemailer", "bcryptjs", "mongoose", "@react-pdf/renderer", "qrcode"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    // Reuse the client router cache on soft navigations and back/forward so
    // visited pages paint from cache (instant navigation work, section 4).
    staleTimes: { dynamic: 30, static: 180 },
  },
  images: {
    // Images live on Cloudinary as immutable versioned URLs; the custom
    // loader rebuilds the exact per-slot transformation deterministically so
    // the browser cache and back navigation reuse the response. The Next.js
    // optimizer is bypassed entirely (no double processing).
    loader: "custom",
    loaderFile: "./src/lib/images/cloudinary.ts",
    // Small, deliberate set of widths matching the real rendered slots.
    deviceSizes: [160, 320, 480, 640, 828, 1080, 1440],
    imageSizes: [160, 320, 480],
    minimumCacheTTL: 31536000,
    remotePatterns: imageHosts.map((hostname) => ({
      protocol: "https",
      hostname,
      pathname: "/**",
    })),
  },
  async rewrites() {
    return {
      // `app/sitemap.ts` splits the sitemap with `generateSitemaps`; Next.js
      // serves those chunks at /sitemap/[id].xml without an index, so the
      // public sitemap address is rewritten onto the index route.
      beforeFiles: [{ source: "/sitemap.xml", destination: "/sitemap-index.xml" }],
    };
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      ...privatePaths.map((source) => ({ source, headers: noindexHeaders })),
      ...noindexPaths.map((source) => ({
        source,
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "no-store" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      })),
      {
        source: "/delivery/:path*",
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" }],
      },
      {
        // The inventory photo portal captures product images with the camera,
        // which the blanket camera=() above would otherwise block.
        source: "/admin/:path*",
        headers: [{ key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" }],
      },
    ];
  },
};

export default nextConfig;
