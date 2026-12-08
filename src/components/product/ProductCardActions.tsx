"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Check, Heart, Loader2, ScanSearch, ShoppingBag, ShoppingCartPlus } from "lucide-react";
import Link from "next/link";
import { BuyNowDialog } from "@/components/product/BuyNowDialog";
import type { Product } from "@/types";

// Hover is gated to fine pointers: iOS/Android leave :hover stuck after a
// tap, so touch devices rely on the :active states below instead.
const buttonClass =
  "flex h-8 w-8 items-center justify-center rounded-[4px] bg-white text-navy shadow-[0_4px_14px_rgba(11,31,58,0.15)] transition-colors pointer-fine:hover:bg-brand pointer-fine:hover:text-white";

/** Buy-now and quick add-to-cart actions pinned to the bottom of the card. */
export function ProductCardBuyRow({
  product,
  outOfStock,
  compact = false,
}: {
  product: Product;
  outOfStock: boolean;
  /** Shorter row for the compact card used by small-part products. */
  compact?: boolean;
}) {
  const [status, setStatus] = useState<"idle" | "adding" | "added">("idle");
  const [buyDialogOpen, setBuyDialogOpen] = useState(false);
  const resetTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current) window.clearTimeout(resetTimer.current);
    },
    [],
  );

  const addProductToCart = async () => {
    const response = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: product.id, quantity: 1 }),
    });
    if (!response.ok) throw new Error("Unable to add to cart");
    window.dispatchEvent(new Event("cart:changed"));
  };

  const buyNow = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (outOfStock || product.price == null || status === "adding") return;

    setStatus("adding");
    try {
      await addProductToCart();
      setBuyDialogOpen(true);
    } catch {
      setStatus("idle");
    } finally {
      setStatus("idle");
    }
  };

  const addToCart = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (outOfStock || product.price == null || status === "adding") return;

    setStatus("adding");
    try {
      await addProductToCart();
      setStatus("added");
      if (resetTimer.current) window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => setStatus("idle"), 1000);
    } catch {
      setStatus("idle");
    }
  };

  return (
    <div
      className={`flex flex-col gap-1.5 sm:flex-row sm:items-center ${
        compact ? "mt-2 sm:h-8 sm:gap-1" : "mt-3 sm:h-10"
      }`}
    >
      {/* Mobile stacks the two actions on separate rows; `sm` restores the
          original side-by-side layout for the desktop grid. */}
      {/* Mobile starts on the bright amber (the colour the desktop button only
          reaches on hover) and dims to deep gold while pressed; `lg` restores
          the original outline button for desktop. */}
      <button
        type="button"
        onClick={buyNow}
        disabled={outOfStock || product.price == null}
        className={`flex w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#F59E0B] bg-[#F59E0B] px-2 text-center font-semibold leading-[1.15] text-[#0B1F3A] opacity-100 transition-colors duration-150 pointer-fine:hover:border-[#D97706] pointer-fine:hover:bg-[#D97706] active:border-[#B45309] active:bg-[#B45309] active:text-[#0B1F3A] disabled:cursor-not-allowed disabled:opacity-50 sm:min-w-0 sm:flex-1 lg:rounded-[3px] lg:border-black lg:bg-transparent lg:text-black lg:opacity-80 lg:pointer-fine:hover:border-[#F59E0B] lg:pointer-fine:hover:bg-[#F59E0B] lg:pointer-fine:hover:text-[#0B1F3A] ${
          compact ? "h-9 text-[13px] sm:h-8" : "h-11 text-[15px] sm:h-10"
        }`}
      >
        <i className="fa-graphite fa-thin fa-bag-shopping" aria-hidden="true">
          <ShoppingBag className="block h-[17px] w-[17px]" strokeWidth={1.2} />
        </i>
        Buy now
      </button>
      {/* Dark navy on mobile against the amber Buy now, amber again on desktop
          where the pair sits side by side. */}
      <button
        type="button"
        onClick={addToCart}
        disabled={outOfStock || product.price == null}
        aria-label="Add to cart"
        className="flex h-11 w-full items-center justify-center gap-1.5 rounded-[8px] border-2 border-[#0B1F3A] bg-[#0B1F3A] px-3 text-[13px] font-semibold text-white transition-colors duration-150 pointer-fine:hover:bg-[#071527] active:bg-[#071527] disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:w-10 sm:shrink-0 sm:px-0 sm:text-[0px] lg:rounded-[10px] lg:border-[#B45309] lg:bg-[#D97706] lg:pointer-fine:hover:bg-[#F59E0B] lg:active:bg-[#B45309]"
      >
        {status === "added" ? (
          <>
            <Check className="h-[18px] w-[18px]" strokeWidth={2} />
            <span className="sm:hidden">Added</span>
          </>
        ) : (
          <>
            <ShoppingCartPlus className="h-[18px] w-[18px]" strokeWidth={1.8} />
            <span className="sm:hidden">Add in Cart</span>
          </>
        )}
      </button>

      <BuyNowDialog
        product={product}
        open={buyDialogOpen}
        onClose={() => setBuyDialogOpen(false)}
        initialQuantity={1}
      />
    </div>
  );
}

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
    <div className="group/view relative opacity-50 transition-opacity duration-200 pointer-fine:hover:opacity-100 pointer-fine:group-hover:opacity-100 group-focus-within:opacity-100">
      <Link
        href={`/product/${slug}`}
        onClick={(event) => event.stopPropagation()}
        aria-label={`View ${productName} details`}
        className="flex h-8 w-8 items-center justify-center rounded-none border-2 border-dashed border-navy/40 bg-white text-navy/70 transition-all duration-200 pointer-fine:hover:border-brand pointer-fine:hover:text-brand pointer-fine:hover:shadow-[0_10px_24px_rgba(29,78,216,0.20)] sm:h-11 sm:w-11"
      >
        <ScanSearch className="h-4 w-4 sm:h-5 sm:w-5" />
      </Link>
      <span className="pointer-events-none absolute bottom-[calc(100%+10px)] right-0 whitespace-nowrap rounded-[4px] bg-navy px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-white opacity-0 shadow-[0_6px_20px_rgba(11,31,58,0.25)] transition-opacity duration-150 pointer-fine:group-hover/view:opacity-100">
        Click to view product details
      </span>
    </div>
  );
}