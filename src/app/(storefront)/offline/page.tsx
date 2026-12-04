import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Offline",
  description: "You appear to be offline. Reconnect to continue browsing the catalogue.",
  path: "/offline",
  noindex: true,
});

export default function OfflinePage() {
  return (
    <div className="container-page flex min-h-[52vh] flex-col items-center justify-center py-16 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand">Offline</p>
      <h1 className="mt-3 text-[28px] font-semibold tracking-[-0.03em] text-ink sm:text-[34px]">
        You appear to be offline. Please reconnect to continue.
      </h1>
      <p className="mt-3 max-w-[420px] text-[13px] leading-6 text-muted">
        Pages you already visited are still available, and your cart is saved on this device.
        Reconnect to place an order.
      </p>
      <div className="mt-7 flex gap-3">
        <Link href="/" className="inline-flex h-11 items-center rounded-full bg-navy px-7 text-[10px] font-semibold uppercase tracking-[0.14em] text-white">
          Back home
        </Link>
        <Link href="/categories" className="inline-flex h-11 items-center rounded-full border border-line px-7 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink">
          Browse categories
        </Link>
      </div>
    </div>
  );
}