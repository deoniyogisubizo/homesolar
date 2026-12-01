"use client";

import { useState, type MouseEvent } from "react";
import { Check, Heart, Loader2, ScanSearch } from "lucide-react";
import Link from "next/link";

const buttonClass =
  "flex h-8 w-8 items-center justify-center rounded-[4px] bg-white text-navy shadow-[0_4px_14px_rgba(1,38,78,0.15)] transition-colors hover:bg-navy hover:text-white";

/** Wishlist toggle, revealed with the rest of the card actions on hover. */
export function ProductWishlistButton({
  productId,
  productName,
}: {
  productId: string;
  productName: string;
}) {
  const [status, setStatus] = useState<"idle" | "loading" | "wishlist">("idle");

  const addToWishlist = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setStatus("loading");

    try {
      const response = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId }),
      });
      if (!response.ok) throw new Error("Unable to add to wishlist");
      window.dispatchEvent(new Event("wishlist:changed"));
      setStatus("wishlist");
      window.setTimeout(() => setStatus("idle"), 1600);
    } catch {
      setStatus("idle");
    }
  };

  return (
    <button
      type="button"
      onClick={addToWishlist}
      aria-label={`Add ${productName} to wishlist`}
      className={`${buttonClass} translate-x-1 opacity-0 transition-all duration-200 group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:translate-x-0 group-focus-within:opacity-100`}
    >
      {status === "loading" ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : status === "wishlist" ? (
        <Check className="h-3.5 w-3.5" />
      ) : (
        <Heart className="h-3.5 w-3.5" />
      )}
    </button>
  );
}

/** Straight to the product page, with a hover hint inviting the click. */
export function ProductViewDetailsLink({
  slug,
  productName,
}: {
  slug: string;
  productName: string;
}) {
  return (
    <div className="group/view relative opacity-50 transition-opacity duration-200 hover:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100">
      <Link
        href={`/product/${slug}`}
        onClick={(event) => event.stopPropagation()}
        aria-label={`View ${productName} details`}
        className="flex h-8 w-8 items-center justify-center rounded-none border-2 border-dashed border-navy/40 bg-white text-navy/70 transition-all duration-200 hover:border-brand hover:text-brand hover:shadow-[0_10px_24px_rgba(1,38,78,0.20)] sm:h-11 sm:w-11"
      >
        <ScanSearch className="h-4 w-4 sm:h-5 sm:w-5" />
      </Link>
      <span className="pointer-events-none absolute bottom-[calc(100%+10px)] right-0 whitespace-nowrap rounded-[4px] bg-navy px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-white opacity-0 shadow-[0_6px_20px_rgba(1,38,78,0.25)] transition-opacity duration-150 group-hover/view:opacity-100">
        Click to view product details
      </span>
    </div>
  );
}