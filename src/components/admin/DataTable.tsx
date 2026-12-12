"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy as CopyIcon,
  Download,
  Loader2,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { StatusBadge, type StatusTone } from "@/components/admin/StatusBadge";
import { ConfirmDialog } from "@/components/admin/ConfirmDialog";
import { ProductThumb } from "@/components/product/ProductThumb";
import { useToast } from "@/components/admin/ToastProvider";
import type { ActionResult } from "@/lib/admin/action-result";

type AlignMeta = { align?: "left" | "right" };

export type AdminTableCell = {
  label: string;
  sub?: string;
  tone?: StatusTone;
  href?: string;
  title?: string;
  sortValue?: string | number;
  /** Optional leading thumbnail, e.g. the product photo in a catalog table. */
  image?: { src: string; alt: string };
};

export type AdminTableRow = {
  id: string;
  /** Accessible name used by row-level controls, e.g. the product name. */
  label?: string;
  cells: Record<string, AdminTableCell>;
  /** Confirmation shown before a destructive row action, with the real cost. */
  confirm?: { title: string; description: string };
};

export type AdminTableColumn = {
  key: string;
  header: string;
  align?: "left" | "right";
  hideByDefault?: boolean;
};

export type BulkOption = { value: string; label: string };

export type RowAction = {
  label: string;
  kind: "edit" | "delete" | "custom";
  /** Keyboard shortcut hint rendered in the row menu, e.g. "E". */
  hint?: string;
  /** Base path for edit links. The row id is appended, e.g. `/admin/products` → `/admin/products/<id>`. */
  hrefPrefix?: string;
  /** Link target for a custom row that navigates instead of running an action. */
  href?: string;
  /** Server action invoked with `{ id }` to delete the row. Must be exported from a `"use server"` module. */
  onDeleteAction?: (input: { id: string }) => Promise<ActionResult<unknown>>;
  /** Confirmation dialog shown before the delete runs. */
  confirmTitle?: string;
  /** Dialog body: the consequences of the delete, with the real counts. */
  confirmDescription?: string;
  /** Server action invoked with `{ id }` for custom menu rows (duplicate, export, …). */
  onSelectAction?: (input: { id: string }) => Promise<ActionResult<unknown>>;
  /** Toast shown after a custom action succeeds. */
  successMessage?: string;
};

type RowData = AdminTableRow & { values: Record<string, AdminTableCell | undefined> };

export function DataTable({
  columns,
  rows,
  total,
  page,
  pageSize,
  emptyTitle,
  emptyDescription,
  bulkOptions,
  bulkAction,
  defaultSort,
  rowActions,
  rowActionsDisplay = "inline",
}: {
  columns: AdminTableColumn[];
  rows: AdminTableRow[];
  total: number;
  page: number;
  pageSize: number;
  emptyTitle: string;
  emptyDescription: string;
  bulkOptions?: BulkOption[];
  bulkAction?: (formData: FormData) => Promise<void>;
  defaultSort?: { key: string; desc?: boolean };
  rowActions?: RowAction[];
  /**
   * "menu" collapses the row actions into a `⋮` dropdown (with shortcut hints);
   * "inline" keeps the previous always-visible text links.
   */
  rowActionsDisplay?: "inline" | "menu";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const [sorting, setSorting] = useState<SortingState>(
    defaultSort ? [{ id: defaultSort.key, desc: Boolean(defaultSort.desc) }] : [],
  );
  const [visibility, setVisibility] = useState<VisibilityState>(
    Object.fromEntries(columns.filter((column) => column.hideByDefault).map((column) => [column.key, false])),
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkIntent, setBulkIntent] = useState(bulkOptions?.[0]?.value ?? "");
  const [pending, startTransition] = useTransition();
  const [deleting, setDeleting] = useState<string | null>(null);
  /** Row awaiting a delete confirmation, when the action asks for one. */
  const [confirmTarget, setConfirmTarget] = useState<{ action: RowAction; row: AdminTableRow } | null>(null);
  const [customizing, setCustomizing] = useState<string | null>(null);

  const data = useMemo<RowData[]>(
    () => rows.map((row) => ({ ...row, values: row.cells })),
    [rows],
  );

  const tableColumns = useMemo<ColumnDef<RowData>[]>(
    () =>
      columns.map((column) => ({
        id: column.key,
        accessorFn: (row) => row.values[column.key]?.sortValue ?? row.values[column.key]?.label ?? "",
        header: column.header,
        enableSorting: true,
        sortingFn: "basic",
        meta: { align: column.align },
      })),
    [columns],
  );

  // eslint-disable-next-line react-hooks/incompatible-library -- TanStack Table API is intentionally un-memoized
  const table = useReactTable({
    data,
    columns: tableColumns,
    state: { sorting, columnVisibility: visibility },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const allOnPageSelected = rows.length > 0 && rows.every((row) => selected.includes(row.id));

  /** Page numbers with "gap" markers, e.g. [1, "gap", 4, 5, 6, "gap", 38]. */
  const pageNumbers = useMemo<Array<number | "gap">>(() => {
    if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1);
    const wanted = new Set([1, pageCount, page, page - 1, page + 1]);
    const sorted = [...wanted].filter((entry) => entry >= 1 && entry <= pageCount).sort((a, b) => a - b);
    const entries: Array<number | "gap"> = [];
    let previous = 0;
    for (const entry of sorted) {
      if (previous && entry - previous > 1) entries.push("gap");
      entries.push(entry);
      previous = entry;
    }
    return entries;
  }, [page, pageCount]);

  useEffect(() => {
    setSelected([]);
  }, [rows]);

  const updateParam = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value);
    else params.delete(key);
    if (key !== "page") params.delete("page");
    router.push(`${pathname}?${params.toString()}`);
  };

  const exportCsv = () => {
    const header = columns.map((column) => `"${column.header.replace(/"/g, '""')}"`).join(",");
    const body = rows.map((row) =>
      columns
        .map((column) => `"${(row.cells[column.key]?.label ?? "").replace(/"/g, '""')}"`)
        .join(","),
    );
    const blob = new Blob([[header, ...body].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "export.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const runBulk = () => {
    if (!bulkAction || !selected.length || !bulkIntent) return;
    const formData = new FormData();
    formData.set("ids", selected.join(","));
    formData.set("intent", bulkIntent);
    startTransition(async () => {
      await bulkAction(formData);
      setSelected([]);
    });
  };

  /** A delete runs only after the dialog when the action or the row asks for one. */
  const needsConfirm = (action: RowAction, row: AdminTableRow): boolean =>
    Boolean(action.confirmTitle || action.confirmDescription || row.confirm);

  const runDelete = async (action: RowAction, id: string) => {
    if (!action.onDeleteAction) return;
    setDeleting(id);
    try {
      const result = await action.onDeleteAction({ id });
      setDeleting(null);
      if (!result.ok) {
        toast(result.error, "error");
        return;
      }
      router.refresh();
      toast("Record deleted.");
    } catch (error) {
      setDeleting(null);
      toast(error instanceof Error ? error.message : "Delete failed.", "error");
    }
  };

  const runCustom = async (action: RowAction, id: string) => {
    if (!action.onSelectAction) return;
    setCustomizing(id);
    try {
      const result = await action.onSelectAction({ id });
      setCustomizing(null);
      if (!result.ok) {
        toast(result.error, "error");
        return;
      }
      router.refresh();
      toast(action.successMessage ?? "Action completed.");
    } catch (error) {
      setCustomizing(null);
      toast(error instanceof Error ? error.message : "Action failed.", "error");
    }
  };

  return (
    <div className="rounded-[8px] border border-admin-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-admin-line px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {bulkOptions?.length && bulkAction && selected.length ? (
            <div className="flex items-center gap-2">
              <span className="text-[12px] text-admin-muted">{selected.length} selected</span>
              <select
                value={bulkIntent}
                onChange={(event) => setBulkIntent(event.target.value)}
                className="h-8 rounded-[5px] border border-admin-line bg-white px-2 text-[12px]"
                aria-label="Bulk action"
              >
                {bulkOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={runBulk}
                disabled={pending}
                className="inline-flex h-8 items-center gap-1.5 rounded-[5px] bg-navy px-3 text-[12px] font-medium text-white hover:bg-navy-deep disabled:opacity-60"
              >
                {pending ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Apply
              </button>
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-8 items-center gap-1.5 rounded-[5px] border border-admin-line bg-white px-2.5 text-[12px] font-medium text-ink hover:bg-tile"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-[5px] border border-admin-line bg-white px-2.5 text-[12px] font-medium text-ink hover:bg-tile"
              >
                <Columns3 className="h-3.5 w-3.5" />
                Columns
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                className="z-[80] w-48 rounded-[6px] border border-admin-line bg-white p-1 shadow-[0_12px_32px_rgba(16,24,40,0.12)]"
              >
                {table.getAllLeafColumns().map((column) => (
                  <DropdownMenu.CheckboxItem
                    key={column.id}
                    checked={column.getIsVisible()}
                    onCheckedChange={(checked) => column.toggleVisibility(checked)}
                    onSelect={(event) => event.preventDefault()}
                    className="flex cursor-pointer items-center gap-2 rounded-[4px] px-2 py-1.5 text-[12px] text-ink outline-none data-[highlighted]:bg-tile"
                  >
                    <input type="checkbox" readOnly checked={column.getIsVisible()} aria-hidden="true" className="h-3.5 w-3.5" />
                    {columns.find((entry) => entry.key === column.id)?.header ?? column.id}
                  </DropdownMenu.CheckboxItem>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left">
          <thead className="bg-tile">
            <tr>
              {bulkAction ? (
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all rows on this page"
                    checked={allOnPageSelected}
                    onChange={(event) =>
                      setSelected(event.target.checked ? rows.map((row) => row.id) : [])
                    }
                    className="h-4 w-4 rounded border-admin-line"
                  />
                </th>
              ) : null}
              {table.getHeaderGroups()[0]?.headers.map((header) => (
                <th key={header.id} className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-admin-muted">
                  {header.isPlaceholder ? null : (
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className={`flex items-center gap-1 ${(header.column.columnDef.meta as AlignMeta | undefined)?.align === "right" ? "ml-auto" : ""}`}
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                      {header.column.getIsSorted() === "asc" ? (
                        <ArrowUp className="h-3 w-3" />
                      ) : header.column.getIsSorted() === "desc" ? (
                        <ArrowDown className="h-3 w-3" />
                      ) : null}
                    </button>
                  )}
                </th>
              ))}
              {rowActions?.length ? (
                <th className="w-12 px-3 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {table.getRowModel().rows.map((row) => (
              <tr key={row.original.id} className="border-t border-admin-line hover:bg-tile/60">
                {bulkAction ? (
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select row ${row.original.id}`}
                      checked={selected.includes(row.original.id)}
                      onChange={(event) =>
                        setSelected((current) =>
                          event.target.checked
                            ? [...current, row.original.id]
                            : current.filter((id) => id !== row.original.id),
                        )
                      }
                      className="h-4 w-4 rounded border-admin-line"
                    />
                  </td>
                ) : null}
                {row.getVisibleCells().map((cell) => {
                  const value = row.original.values[cell.column.id];
                  const align = (cell.column.columnDef.meta as AlignMeta | undefined)?.align;
                  return (
                    <td key={cell.id} className={`px-3 py-2.5 text-[13px] ${align === "right" ? "text-right" : ""}`}>
                      {value ? (
                        <div className={align === "right" ? "flex flex-col items-end" : ""}>
                          {value.image ? (
                            <span className="relative mb-1.5 flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[5px] border border-admin-line bg-white">
                              <ProductThumb src={value.image.src} alt={value.image.alt} sizes="32px" />
                            </span>
                          ) : null}
                          {value.tone ? (
                            <StatusBadge label={value.label} tone={value.tone} />
                          ) : value.href ? (
                            <Link href={value.href} className="font-medium text-brand-deep hover:underline">
                              {value.label}
                            </Link>
                          ) : (
                            <span className="text-ink" title={value.title}>
                              {value.label}
                            </span>
                          )}
                          {value.sub ? <span className="mt-0.5 text-[11px] text-admin-muted">{value.sub}</span> : null}
                        </div>
                      ) : (
                        <span className="text-admin-muted">—</span>
                      )}
                    </td>
                  );
                })}
                {rowActions?.length && (
                  <td key="actions" className={`px-3 py-2.5 ${deleting === row.original.id ? "bg-admin-line/10" : ""}`}>
                    {rowActionsDisplay === "menu" ? (
                      <DropdownMenu.Root>
                        <DropdownMenu.Trigger asChild>
                          <button
                            type="button"
                            aria-label={`Actions for ${row.original.label ?? "row"}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-[5px] text-admin-muted hover:bg-tile hover:text-ink data-[state=open]:bg-tile"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </DropdownMenu.Trigger>
                        <DropdownMenu.Portal>
                          <DropdownMenu.Content
                            align="end"
                            sideOffset={4}
                            className="z-[80] min-w-[200px] rounded-[6px] border border-admin-line bg-white p-1 shadow-[0_12px_32px_rgba(16,24,40,0.12)]"
                          >
                            {rowActions.map((action) => {
                              const Icon = action.kind === "delete" ? Trash2 : action.kind === "edit" ? Pencil : CopyIcon;
                              const busy =
                                (deleting === row.original.id && action.kind === "delete") ||
                                (customizing === row.original.id && action.kind !== "delete");
                              const content = (
                                <>
                                  {busy ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin text-admin-muted" />
                                  ) : (
                                    <Icon className="h-3.5 w-3.5 text-admin-muted" />
                                  )}
                                  <span>{action.label}</span>
                                  {action.hint ? (
                                    <span className="ml-auto pl-4 text-[10px] font-medium tracking-[0.08em] text-admin-muted">
                                      {action.hint}
                                    </span>
                                  ) : null}
                                </>
                              );
                              const itemClass = `flex cursor-pointer items-center gap-2 rounded-[4px] px-2 py-1.5 text-[12px] outline-none data-[highlighted]:bg-tile ${
                                action.kind === "delete" ? "text-danger" : "text-ink"
                              }`;
                              if (action.kind === "edit" && action.hrefPrefix) {
                                return (
                                  <DropdownMenu.Item key={action.label} asChild>
                                    <Link href={`${action.hrefPrefix}/${row.original.id}`} className={itemClass}>
                                      {content}
                                    </Link>
                                  </DropdownMenu.Item>
                                );
                              }
                              if (action.kind === "custom" && action.href) {
                                return (
                                  <DropdownMenu.Item key={action.label} asChild>
                                    <Link href={action.href} className={itemClass}>
                                      {content}
                                    </Link>
                                  </DropdownMenu.Item>
                                );
                              }
                              return (
                                <DropdownMenu.Item
                                  key={action.label}
                                  className={itemClass}
                                  disabled={busy}
                                  onSelect={async (event) => {
                                    event.preventDefault();
                                    if (action.kind === "delete" && action.onDeleteAction) {
                                      if (needsConfirm(action, row.original)) {
                                        setConfirmTarget({ action, row: row.original });
                                        return;
                                      }
                                      await runDelete(action, row.original.id);
                                    } else if (action.onSelectAction) {
                                      await runCustom(action, row.original.id);
                                    }
                                  }}
                                >
                                  {content}
                                </DropdownMenu.Item>
                              );
                            })}
                          </DropdownMenu.Content>
                        </DropdownMenu.Portal>
                      </DropdownMenu.Root>
                    ) : (
                      <div className="flex items-center gap-1">
                        {rowActions.map((action) => {
                          if (action.kind === "edit" && action.hrefPrefix) {
                            return (
                              <Link
                                key="edit"
                                href={`${action.hrefPrefix}/${row.original.id}`}
                                className="font-medium text-brand-deep hover:underline text-[11px]"
                              >
                                Edit
                              </Link>
                            );
                          }
                          if (action.kind === "delete" && action.onDeleteAction) {
                            return (
                              <button
                                key="delete"
                                onClick={() => {
                                  if (needsConfirm(action, row.original)) {
                                    setConfirmTarget({ action, row: row.original });
                                    return;
                                  }
                                  void runDelete(action, row.original.id);
                                }}
                                disabled={deleting === row.original.id}
                                className={`inline-flex h-8 items-center gap-1.5 rounded-[5px] px-2.5 text-[11px] font-medium text-danger hover:text-danger/90 ${deleting === row.original.id ? "bg-danger/10" : ""}`}
                              >
                                {deleting === row.original.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3 w-3" />
                                )}
                              </button>
                            );
                          }
                          return null;
                        })}
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!rows.length ? (
        <div className="px-6 py-12 text-center">
          <h3 className="text-[14px] font-semibold text-ink">{emptyTitle}</h3>
          <p className="mt-1 text-[12px] text-admin-muted">{emptyDescription}</p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-admin-line px-4 py-2.5">
        <div className="flex items-center gap-2 text-[12px] text-admin-muted">
          <span>
            {total
              ? `Displaying ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total} in total`
              : "No records"}
          </span>
          <select
            value={pageSize}
            onChange={(event) => {
              window.localStorage.setItem("admin.pageSize", event.target.value);
              updateParam("size", event.target.value);
            }}
            className="h-8 rounded-[5px] border border-admin-line bg-white px-2 text-[12px]"
            aria-label="Rows per page"
          >
            {[10, 20, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size} per page
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-1">
          {pageNumbers.map((entry, index) =>
            entry === "gap" ? (
              <span key={`gap-${index}`} className="px-1 text-[12px] text-admin-muted">
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                onClick={() => updateParam("page", String(entry))}
                aria-label={`Page ${entry}`}
                aria-current={entry === page ? "page" : undefined}
                className={`inline-flex h-8 min-w-8 items-center justify-center rounded-[5px] border px-2 text-[12px] ${
                  entry === page
                    ? "border-navy bg-navy font-medium text-white"
                    : "border-admin-line text-ink hover:bg-tile"
                }`}
              >
                {entry}
              </button>
            ),
          )}
          <button
            type="button"
            onClick={() => updateParam("page", String(page - 1))}
            disabled={page <= 1}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[5px] border border-admin-line text-ink hover:bg-tile disabled:opacity-40"
            aria-label="Previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => updateParam("page", String(page + 1))}
            disabled={page >= pageCount}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[5px] border border-admin-line text-ink hover:bg-tile disabled:opacity-40"
            aria-label="Next page"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {confirmTarget ? (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) setConfirmTarget(null);
          }}
          title={
            confirmTarget.row.confirm?.title ??
            confirmTarget.action.confirmTitle ??
            "Delete this record?"
          }
          description={
            confirmTarget.row.confirm?.description ??
            confirmTarget.action.confirmDescription ??
            "This permanently removes the record. This cannot be undone."
          }
          confirmLabel="Delete"
          pending={deleting === confirmTarget.row.id}
          onConfirm={() => {
            const { action, row } = confirmTarget;
            setConfirmTarget(null);
            void runDelete(action, row.id);
          }}
        />
      ) : null}
    </div>
  );
}
