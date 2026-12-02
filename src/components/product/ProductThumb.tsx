"use client";

import Image from "next/image";
import { useState } from "react";

const DEFAULT_SIZES =
  "(min-width: 1440px) 280px, (min-width: 1280px) 20vw, (min-width: 1024px) 25vw, 45vw";

/**
 * Product image that falls back to a neutral tile with the product initial.
 * Most imported products have no photo file, and a broken image would leave a
 * gap in the card instead of a readable placeholder.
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
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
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

  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      className={className}
      onError={() => setFailed(true)}
    />
  );
}