"use client";

import Image from "next/image";
import { useState } from "react";
import { PRODUCT_PLACEHOLDER_IMAGE } from "@/lib/product-image";

const DEFAULT_SIZES =
  "(min-width: 1440px) 280px, (min-width: 1280px) 20vw, (min-width: 1024px) 25vw, 45vw";

/**
 * Product image that always renders a readable tile.
 *
 * Most imported products have no photo file, and a broken image would leave a
 * gap in the card. Missing photos and failed loads both fall back to the
 * shared "image coming soon" placeholder; the product initial is the last
 * resort if even that asset cannot be served.
 */
export function ProductThumb({
  src,
  alt,
  sizes = DEFAULT_SIZES,
  className = "object-cover",
}: {
  src: string;
  alt: string;
  sizes?: string;
  className?: string;
}) {
  const [stage, setStage] = useState<"photo" | "placeholder" | "initial">(
    src ? "photo" : "placeholder",
  );

  if (stage === "photo" && src) {
    return (
      <Image
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        className={className}
        onError={() => setStage("placeholder")}
      />
    );
  }

  if (stage === "placeholder") {
    return (
      <Image
        src={PRODUCT_PLACEHOLDER_IMAGE}
        alt={`${alt} — image coming soon`}
        fill
        sizes={sizes}
        className="object-contain"
        onError={() => setStage("initial")}
      />
    );
  }

  const initial = alt.trim().charAt(0).toUpperCase();
  return (
    <div
      role="img"
      aria-label={alt}
      className="flex h-full w-full items-center justify-center bg-white"
    >
      <span className="text-[26px] font-light leading-none text-muted/40" aria-hidden="true">
        {initial || "•"}
      </span>
    </div>
  );
}