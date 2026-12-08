"use client";

import { useState } from "react";
import { X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { formatMoneyWithSymbol } from "@/lib/money";
import type { Product } from "@/types";

interface CompareTableProps {
  products: (Product & { originalId?: string })[];
  currencySymbol: string;
}

const SPEC_ROWS: Array<{ key: string; label: string; getValue: (product: Product) => string | number | null }> = [
  { key: "price", label: "Price", getValue: (p) => p.price },
  { key: "rating", label: "Rating", getValue: (p) => (p.ratingAverage > 0 ? `${p.ratingAverage}/5 (${p.reviewCount} reviews)` : "—") },
  { key: "stock", label: "Stock", getValue: (p) => p.stock },
  { key: "status", label: "Status", getValue: (p) => p.status },
  { key: "brand", label: "Brand", getValue: (p) => p.brand || "—" },
  { key: "category", label: "Category", getValue: (p) => p.category.name },
  { key: "variants", label: "Variants", getValue: (p) => p.variants.length },
];

export function ProductCompareTable({ products, currencySymbol }: CompareTableProps) {
  const [removed, setRemoved] = useState<Set<string>>(new Set());

  const visibleProducts = products.filter((p) => !removed.has(p.id));

  if (visibleProducts.length < 2) {
    return (
      <div className="mt-8 text-center py-12">
        <p className="text-muted">Add at least 2 products to compare.</p>
      </div>
    );
  }

  return (
    <div className="mt-8 overflow-x-auto rounded-[8px] border border-line bg-white">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="bg-tile text-left">
            <th className="w-[200px] px-4 py-3 font-semibold text-ink">Specification</th>
            {visibleProducts.map((product) => (
              <th key={product.id} className="px-4 py-3 font-semibold text-ink relative">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <Link href={`/product/${product.slug}`} className="font-medium text-ink hover:text-brand truncate block">
                      {product.name}
                    </Link>
                    <p className="mt-1 text-[12px] text-muted">{product.category.name}</p>
                  </div>
                  <button
                    onClick={() => setRemoved((prev) => new Set(prev).add(product.id))}
                    className="shrink-0 p-1 text-muted hover:text-danger transition-colors"
                    aria-label={`Remove ${product.name} from comparison`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-2 relative">
                  <Image
                    src={product.image}
                    alt={product.name}
                    width={300}
                    height={300}
                    className="w-full aspect-square object-cover rounded-[6px]"
                    sizes="150px"
                  />
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {SPEC_ROWS.map((spec, index) => (
            <tr key={spec.key} className={index % 2 === 0 ? "bg-white" : "bg-tile"}>
              <th className="px-4 py-3 font-medium text-ink">{spec.label}</th>
              {visibleProducts.map((product) => (
                <td key={product.id} className="px-4 py-3 text-ink">
                  {(() => {
                    const rawValue = spec.getValue(product);
                    if (spec.key === "price") {
                      return (
                        <span className="font-semibold">
                          {rawValue == null ? "Price on request" : formatMoneyWithSymbol(rawValue, currencySymbol)}
                        </span>
                      );
                    }
                    return String(rawValue ?? "—");
                  })()}
                </td>
              ))}
            </tr>
          ))}
          {visibleProducts[0].specs.length > 0 && (
            <>
              <tr className="bg-tile">
                <th className="px-4 py-3 font-semibold text-ink" colSpan={visibleProducts.length + 1}>
                  Detailed specifications
                </th>
              </tr>
              {visibleProducts[0].specs.map((spec, specIndex) => (
                <tr key={spec.label} className={specIndex % 2 === 0 ? "bg-white" : "bg-tile"}>
                  <th className="px-4 py-3 font-medium text-ink">{spec.label}</th>
                  {visibleProducts.map((product) => (
                    <td key={product.id} className="px-4 py-3 text-ink">
                      {product.specs.find((s) => s.label === spec.label)?.value ?? "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </>
          )}
        </tbody>
      </table>
    </div>
  );
}