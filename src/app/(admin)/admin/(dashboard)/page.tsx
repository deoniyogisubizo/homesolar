"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  Camera,
  CheckCircle2,
  Clock,
  Layers,
  Package,
  PackageCheck,
} from "lucide-react";
import { PageBody, PageHeader } from "@/components/admin/PageHeader";

type SuperCategoryCount = {
  id: string;
  name: string;
  slug: string;
  products: number;
  units: number;
  inStock: number;
  lowStock: number;
  categories: Array<{
    id: string;
    name: string;
    slug: string;
    products: number;
    units: number;
    inStock: number;
    lowStock: number;
  }>;
};

type LowStockProduct = {
  id: string;
  name: string;
  slug: string;
  stock: number;
  category: string;
};

type OverviewData = {
  inStockTotal: number;
  superCategoryCounts: SuperCategoryCount[];
  lowStockProducts: LowStockProduct[];
  lowStockCount: number;
  outOfStockCount: number;
  pendingOrders: number;
  deliveredOrders: number;
  orders: number;
  canEditInventory: boolean;
};

type Period = "today" | "7d" | "30d" | "custom";

const PERIOD_OPTIONS: Array<{ value: Period; label: string }> = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
];

const EMPTY: OverviewData = {
  inStockTotal: 0,
  superCategoryCounts: [],
  lowStockProducts: [],
  lowStockCount: 0,
  outOfStockCount: 0,
  pendingOrders: 0,
  deliveredOrders: 0,
  orders: 0,
  canEditInventory: false,
};

/** Centred period picker: today by default, plus an explicit from/to range. */
function PeriodFilter({
  period,
  customFrom,
  customTo,
  onPeriod,
  onCustomFrom,
  onCustomTo,
}: {
  period: Period;
  customFrom: string;
  customTo: string;
  onPeriod: (next: Period) => void;
  onCustomFrom: (next: string) => void;
  onCustomTo: (next: string) => void;
}) {
  const [showRange, setShowRange] = useState(false);
  const isCustom = period === "custom";

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col items-center gap-3">
      <div className="inline-flex flex-wrap items-center justify-center gap-1 rounded-[8px] border border-admin-line bg-white p-1 shadow-[0_6px_18px_rgba(16,24,40,0.06)]">
        <CalendarRange className="ml-2 mr-1 h-4 w-4 shrink-0 text-admin-muted" aria-hidden="true" />
        {PERIOD_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              setShowRange(false);
              onPeriod(option.value);
            }}
            aria-pressed={period === option.value}
            className={`h-8 rounded-[6px] px-4 text-[12px] font-semibold transition-colors ${
              period === option.value
                ? "bg-navy text-white"
                : "text-admin-muted hover:bg-tile hover:text-ink"
            }`}
          >
            {option.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setShowRange((current) => !current);
            onPeriod("custom");
          }}
          aria-pressed={isCustom}
          className={`h-8 rounded-[6px] px-4 text-[12px] font-semibold transition-colors ${
            isCustom ? "bg-navy text-white" : "text-admin-muted hover:bg-tile hover:text-ink"
          }`}
        >
          Custom
        </button>
      </div>

      {showRange || isCustom ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <label className="text-[11px] font-semibold uppercase tracking-[0.12em] text-admin-muted" htmlFor="dash-from">
            From
          </label>
          <input
            id="dash-from"
            type="date"
            value={customFrom}
            max={customTo || undefined}
            onChange={(event) => onCustomFrom(event.target.value)}
            className="admin-field w-[150px]"
          />
          <span className="text-[12px] text-admin-muted">to</span>
          <label className="sr-only" htmlFor="dash-to">
            To
          </label>
          <input
            id="dash-to"
            type="date"
            value={customTo}
            min={customFrom || undefined}
            onChange={(event) => onCustomTo(event.target.value)}
            className="admin-field w-[150px]"
          />
        </div>
      ) : null}
    </div>
  );
}

export default function OverviewPage() {
  const [period, setPeriod] = useState<Period>("today");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [data, setData] = useState<OverviewData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ period });
        if (period === "custom" && customFrom && customTo) {
          params.set("from", customFrom);
          params.set("to", customTo);
        }
        const response = await fetch(`/api/admin/overview?${params.toString()}`);
        const payload = await response.json();
        if (payload.ok) {
          setLoadError(false);
          setData({
            inStockTotal: Number(payload.inStockTotal ?? 0),
            superCategoryCounts: payload.superCategoryCounts ?? [],
            lowStockProducts: payload.lowStockProducts ?? [],
            lowStockCount: Number(payload.lowStockCount ?? 0),
            outOfStockCount: Number(payload.outOfStockCount ?? 0),
            pendingOrders: Number(payload.pendingOrders ?? 0),
            deliveredOrders: Number(payload.deliveredOrders ?? 0),
            orders: Number(payload.orders ?? 0),
            canEditInventory: Boolean(payload.canEditInventory),
          });
        } else {
          setLoadError(true);
        }
      } catch {
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [period, customFrom, customTo]);

  const maxProducts = useMemo(
    () => Math.max(1, ...data.superCategoryCounts.map((entry) => entry.products)),
    [data.superCategoryCounts],
  );

  return (
    <>
      <PageHeader
        title="Overview"
        description="Today at a glance: stock, catalogue and orders."
        breadcrumbs={[{ label: "Overview" }]}
      />

      <PageBody>
        <PeriodFilter
          period={period}
          customFrom={customFrom}
          customTo={customTo}
          onPeriod={setPeriod}
          onCustomFrom={setCustomFrom}
          onCustomTo={setCustomTo}
        />

        {loadError ? (
          <div className="mx-auto mt-6 max-w-[900px] rounded-[8px] border border-danger/20 bg-danger-pale px-4 py-3 text-[13px] text-danger">
            Overview data could not be loaded. Refresh the page to try again.
          </div>
        ) : null}

        <div className="mx-auto mt-6 max-w-[900px] space-y-6">
          {/* One click from here into the inventory photo portal. */}
          {data.canEditInventory ? (
            <Link
              href="/admin/inventory"
              className="flex flex-wrap items-center gap-4 rounded-[10px] border border-brand/30 bg-brand/5 px-5 py-4 transition-colors hover:border-brand"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] bg-brand/15 text-brand-deep">
                <Camera className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold text-ink">Product photo capture</span>
                <span className="mt-0.5 block text-[12px] text-admin-muted">
                  Inventory in one click: upload product images or take photos on the white board.
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-brand-deep" aria-hidden="true" />
            </Link>
          ) : null}

          {/* 1 — total products in stock */}
          <section className="rounded-[10px] border border-admin-line bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-admin-muted">Total products in stock</p>
                <p className="mt-2 text-[38px] font-bold leading-none tracking-[-0.02em] text-ink">
                  {loading ? "—" : data.inStockTotal.toLocaleString("en-US")}
                </p>
                <p className="mt-2 text-[12px] text-admin-muted">Published products holding at least one unit.</p>
              </div>
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[10px] bg-brand/10 text-brand">
                <PackageCheck className="h-7 w-7" aria-hidden="true" />
              </span>
            </div>
          </section>

          {/* 2 — super category cardinality */}
          <section className="rounded-[10px] border border-admin-line bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-[15px] font-bold text-ink">
                <Layers className="h-4 w-4 text-admin-muted" aria-hidden="true" />
                Super categories
              </h2>
              <Link href="/admin/categories" className="text-[12px] font-semibold text-brand-deep hover:underline">
                Manage categories
              </Link>
            </div>
            <p className="mt-1 text-[12px] text-admin-muted">Products per super category across the whole catalogue.</p>

            {loading ? (
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {Array.from({ length: 2 }).map((_, index) => (
                  <div key={index} className="h-40 animate-pulse rounded-[8px] bg-tile" />
                ))}
              </div>
            ) : data.superCategoryCounts.length ? (
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                {data.superCategoryCounts.map((entry) => (
                  <article
                    key={entry.id}
                    className="flex flex-col rounded-[8px] border border-admin-line bg-tile p-4"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link
                        href={`/category/${entry.slug}`}
                        className="text-[14px] font-bold text-ink hover:text-brand"
                      >
                        {entry.name}
                      </Link>
                      <p className="text-[24px] font-bold leading-none text-ink">
                        {entry.products.toLocaleString("en-US")}
                      </p>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className="h-full rounded-full bg-brand"
                        style={{ width: `${Math.round((entry.products / maxProducts) * 100)}%` }}
                      />
                    </div>
                    <p className="mt-2 text-[11px] text-admin-muted">
                      {entry.inStock.toLocaleString("en-US")} in stock ·{" "}
                      {entry.units.toLocaleString("en-US")} units on hand
                      {entry.lowStock ? ` · ${entry.lowStock} low` : ""} ·{" "}
                      {entry.categories.length} {entry.categories.length === 1 ? "category" : "categories"}
                    </p>

                    <ul className="mt-3 divide-y divide-admin-line border-t border-admin-line">
                      {entry.categories.map((category) => (
                        <li key={category.id} className="flex items-center justify-between gap-3 py-2">
                          <Link
                            href={`/category/${category.slug}`}
                            className="min-w-0 truncate text-[12px] text-ink hover:text-brand"
                          >
                            {category.name}
                          </Link>
                          <span className="shrink-0 text-[12px] font-semibold text-admin-muted">
                            {category.products.toLocaleString("en-US")}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-[13px] text-admin-muted">No super categories yet.</p>
            )}
          </section>

          {/* 3 — orders: pending and delivered */}
          <section className="rounded-[10px] border border-admin-line bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-bold text-ink">Orders</h2>
              <Link href="/admin/orders" className="text-[12px] font-semibold text-brand-deep hover:underline">
                View all orders
              </Link>
            </div>
            <p className="mt-1 text-[12px] text-admin-muted">For the selected period.</p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Link
                href="/admin/orders"
                className="rounded-[8px] border border-warning/30 bg-warning/5 p-4 transition-colors hover:border-warning"
              >
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-warning" aria-hidden="true" />
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-admin-muted">Pending</p>
                </div>
                <p className="mt-2 text-[28px] font-bold leading-none text-ink">
                  {loading ? "—" : data.pendingOrders.toLocaleString("en-US")}
                </p>
                <p className="mt-1.5 text-[12px] text-admin-muted">Orders still to be delivered.</p>
              </Link>

              <Link
                href="/admin/orders?status=delivered"
                className="rounded-[8px] border border-success/30 bg-success/5 p-4 transition-colors hover:border-success"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-admin-muted">Delivered</p>
                </div>
                <p className="mt-2 text-[28px] font-bold leading-none text-ink">
                  {loading ? "—" : data.deliveredOrders.toLocaleString("en-US")}
                </p>
                <p className="mt-1.5 text-[12px] text-admin-muted">Orders completed in this period.</p>
              </Link>
            </div>
          </section>

          {/* 4 — low stock alert */}
          <section className="rounded-[10px] border border-admin-line bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-[15px] font-bold text-ink">
                <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
                Low stock alert
              </h2>
              <Link
                href="/admin/inventory?level=low"
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand-deep hover:underline"
              >
                Review inventory
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <p className="mt-1 text-[12px] text-admin-muted">
              {loading
                ? "Checking stock levels..."
                : data.lowStockCount + data.outOfStockCount > 0
                  ? `${data.lowStockCount} understocked and ${data.outOfStockCount} out of stock.`
                  : "Every product is above the stock threshold."}
            </p>

            {loading ? (
              <div className="mt-4 space-y-2">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="h-11 animate-pulse rounded-[8px] bg-tile" />
                ))}
              </div>
            ) : data.lowStockProducts.length ? (
              <ul className="mt-4 divide-y divide-admin-line">
                {data.lowStockProducts.map((product) => (
                  <li key={product.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <Link
                        href={`/admin/products/${product.id}`}
                        className="block truncate text-[13px] font-medium text-ink hover:text-brand"
                      >
                        {product.name}
                      </Link>
                      <p className="truncate text-[11px] text-admin-muted">
                        {product.category || "Uncategorised"} ·{" "}
                        <Link href={`/product/${product.slug}`} className="hover:text-brand">
                          view in store
                        </Link>
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        product.stock === 0
                          ? "bg-danger/10 text-danger"
                          : product.stock <= 3
                            ? "bg-warning/15 text-warning"
                            : "bg-tile text-admin-muted"
                      }`}
                    >
                      {product.stock === 0 ? "Out of stock" : `${product.stock} left`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 flex items-center gap-2 text-[13px] text-success">
                <Package className="h-4 w-4" aria-hidden="true" />
                All products are in stock.
              </p>
            )}
          </section>
        </div>
      </PageBody>
    </>
  );
}