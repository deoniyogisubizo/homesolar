"use client";

import { useEffect, useState } from "react";
import { MarketplaceShowcase } from "@/components/home/marketplace/MarketplaceShowcase";
import type { MarketplaceShowcaseData } from "@/lib/marketplace-showcase";

/**
 * The marketplace showcase section under the hero - always shown.
 * Fetches data from API to avoid static generation issues.
 */
export function PromoSlot() {
  const [data, setData] = useState<MarketplaceShowcaseData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/marketplace-showcase")
      .then((res) => res.json())
      .then((data) => {
        setData(data);
        setLoading(false);
      })
      .catch(() => {
        setLoading(false);
      });
  }, []);

  if (loading) {
    return (
      <div className="container-page py-5 lg:py-6" aria-hidden="true">
        <div className="mb-3 h-[42px] animate-pulse rounded-[8px] bg-tile" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-[22%_repeat(3,minmax(0,1fr))_1.5fr] lg:gap-4">
          <div className="h-[380px] animate-pulse rounded-[12px] bg-tile md:col-span-2 lg:col-span-1" />
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="h-[380px] animate-pulse rounded-[12px] bg-tile" />
          ))}
          <div className="h-[380px] animate-pulse rounded-[12px] bg-tile" />
        </div>
      </div>
    );
  }

  if (!data) return null;

  return <MarketplaceShowcase data={data} />;
}