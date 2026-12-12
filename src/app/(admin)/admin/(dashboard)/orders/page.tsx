import { PageBody, PageHeader } from "@/components/admin/PageHeader";
import { DataTable, type AdminTableRow } from "@/components/admin/DataTable";
import { ListFilters } from "@/components/admin/ListFilters";
import { labelize, statusToneFor } from "@/components/admin/StatusBadge";
import { guardPage } from "@/lib/admin/page-guard";
import { getSetting } from "@/lib/admin/settings";
import { followUpCutoff } from "@/lib/admin/follow-up";
import { connectToDatabase } from "@/lib/mongodb";
import { Invoice } from "@/models/Invoice";
import { Order } from "@/models/Order";
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/admin/order-status";
import { bulkDeleteOrdersFormAction, deleteOrderAction } from "@/app/(admin)/admin/(dashboard)/orders/actions";

export const metadata = { title: "Orders" };

function money(value: number, symbol: string) {
  return `${symbol} ${value.toLocaleString("en-US")}`;
}

function relativeTime(date: Date | undefined) {
  if (!date) return "—";
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} d ago`;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    payment?: string;
    dateFrom?: string;
    dateTo?: string;
    minTotal?: string;
    maxTotal?: string;
    followUp?: string;
    invoice?: string;
    page?: string;
    size?: string;
  }>;
}) {
  await guardPage("orders:read");
  const params = await searchParams;
  await connectToDatabase();
  const [general, whatsappOrder] = await Promise.all([
    getSetting("general"),
    getSetting("whatsappOrder"),
  ]);

  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const pageSize = [10, 20, 50, 100].includes(Number(params.size)) ? Number(params.size) : 20;
  const followUp = params.followUp === "1";
  const followUpBefore = followUpCutoff(whatsappOrder.followUpMinutes);

  const filter: Record<string, unknown> = {};
  if (params.status && ORDER_STATUSES.includes(params.status as OrderStatus)) {
    filter.status = params.status;
  }
  if (params.payment && PAYMENT_STATUSES.includes(params.payment as PaymentStatus)) {
    filter.paymentStatus = params.payment;
  }
  if (params.dateFrom || params.dateTo) {
    filter.createdAt = {};
    if (params.dateFrom) (filter.createdAt as Record<string, Date>).$gte = new Date(params.dateFrom);
    if (params.dateTo) (filter.createdAt as Record<string, Date>).$lte = new Date(params.dateTo);
  }
  if (params.minTotal || params.maxTotal) {
    filter.total = {};
    if (params.minTotal) (filter.total as Record<string, number>).$gte = Number(params.minTotal);
    if (params.maxTotal) (filter.total as Record<string, number>).$lte = Number(params.maxTotal);
  }
  if (followUp) {
    filter.status = "new";
    filter.createdAt = { ...(filter.createdAt as Record<string, Date> | undefined), $lte: followUpBefore };
  }
  if (params.q?.trim()) {
    const pattern = new RegExp(params.q.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    filter.$or = [
      { orderNumber: pattern },
      { "customer.name": pattern },
      { "customer.email": pattern },
      { "customer.phone": pattern },
      { couponCode: pattern },
    ];
  }
  const invoiceFilter = params.invoice === "issued" || params.invoice === "missing" ? params.invoice : "";
  if (invoiceFilter) {
    const invoiceOrderIds = await Invoice.distinct("orderId", { status: "issued" });
    filter._id = invoiceFilter === "issued" ? { $in: invoiceOrderIds } : { $nin: invoiceOrderIds };
  }

  const [orders, total, summary, followUpCount] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip((page - 1) * pageSize).limit(pageSize).lean(),
    Order.countDocuments(filter),
    Order.aggregate<{ _id: string; count: number }>([
      { $match: filter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Order.countDocuments({ status: "new", createdAt: { $lte: followUpBefore } }),
  ]);

  const summaryMap = new Map(summary.map((entry) => [entry._id, entry.count]));

  const invoiceDocs = orders.length
    ? await Invoice.find({
        orderId: { $in: orders.map((order) => order._id) },
        status: "issued",
      })
        .sort({ revision: -1 })
        .select("orderId invoiceNumber revision")
        .lean()
    : [];
  const invoiceByOrder = new Map<string, { invoiceNumber: string; revision: number }>();
  for (const document of invoiceDocs) {
    const key = String(document.orderId);
    if (!invoiceByOrder.has(key)) {
      invoiceByOrder.set(key, {
        invoiceNumber: document.invoiceNumber,
        revision: Number(document.revision ?? 1),
      });
    }
  }

  const hasFilters = Boolean(
    params.q ||
      params.status ||
      params.payment ||
      params.dateFrom ||
      params.dateTo ||
      params.minTotal ||
      params.maxTotal ||
      followUp ||
      invoiceFilter,
  );

  const rows: AdminTableRow[] = orders.map((order) => ({
    id: String(order._id),
    cells: {
      orderNumber: {
        label: order.orderNumber,
        href: `/admin/orders/${order._id}`,
        sub: order.couponCode ? `Code: ${order.couponCode}` : undefined,
      },
      invoice: (() => {
        const invoice = invoiceByOrder.get(String(order._id));
        if (!invoice) {
          return { label: "Not issued", tone: "warning" as const };
        }
        return {
          label: invoice.invoiceNumber,
          tone: "success" as const,
          sub: invoice.revision > 1 ? `Revision ${invoice.revision}` : undefined,
        };
      })(),
      customer: {
        label: order.customer.name,
        sub: order.customer.phone,
      },
      channel: {
        label: order.channel === "whatsapp" ? "WhatsApp" : labelize(order.channel),
        tone: order.channel === "whatsapp" ? "info" : "neutral",
        sortValue: order.channel,
      },
      items: {
        label: `${order.items.length} item${order.items.length === 1 ? "" : "s"}`,
        sortValue: order.items.length,
      },
      total: {
        label: money(order.total, general.currencySymbol),
        sortValue: order.total,
      },
      status: {
        label: labelize(order.status),
        tone: statusToneFor(order.status),
        sortValue: order.status,
      },
      payment: {
        label: labelize(order.paymentStatus),
        tone: statusToneFor(order.paymentStatus),
        sortValue: order.paymentStatus,
      },
      method: { label: labelize(order.paymentMethod) },
      clicks: {
        label: String(order.whatsapp.clickCount),
        sortValue: order.whatsapp.clickCount,
      },
      created: {
        label: relativeTime(order.createdAt),
        title: order.createdAt?.toLocaleString("en-GB") ?? undefined,
        sortValue: order.createdAt?.toISOString() ?? "",
      },
    },
  }));

  const allCount = Array.from(summaryMap.values()).reduce((sum, value) => sum + value, 0);

  return (
    <>
      <PageHeader
        title="Orders"
        description="WhatsApp orders with contact, fulfilment and payment tracking."
        breadcrumbs={[{ label: "Sales" }, { label: "Orders" }]}
      />
      <PageBody>
        <ListFilters
          basePath="/admin/orders"
          params={{
            q: params.q,
            status: params.status,
            payment: params.payment,
            invoice: params.invoice,
            dateFrom: params.dateFrom,
            dateTo: params.dateTo,
            minTotal: params.minTotal,
            maxTotal: params.maxTotal,
            followUp: followUp ? "1" : undefined,
            size: params.size,
          }}
          search={{
            placeholder: "Order number, name, email, phone, coupon",
            ariaLabel: "Search orders by number, customer or coupon",
          }}
          selects={[
            {
              param: "status",
              ariaLabel: "Filter by order status",
              value: params.status,
              options: [
                { value: "", label: "All statuses" },
                ...ORDER_STATUSES.map((status) => ({ value: status, label: labelize(status) })),
              ],
            },
            {
              param: "payment",
              ariaLabel: "Filter by payment status",
              value: params.payment,
              options: [
                { value: "", label: "All payment" },
                ...PAYMENT_STATUSES.map((payment) => ({ value: payment, label: labelize(payment) })),
              ],
            },
            {
              param: "invoice",
              ariaLabel: "Filter by invoice state",
              value: invoiceFilter || undefined,
              options: [
                { value: "", label: "All invoices" },
                { value: "issued", label: "Issued" },
                { value: "missing", label: "Missing" },
              ],
            },
          ]}
          dates={[
            { param: "dateFrom", ariaLabel: "Placed from", value: params.dateFrom },
            { param: "dateTo", ariaLabel: "Placed to", value: params.dateTo },
          ]}
          numbers={[
            { param: "minTotal", ariaLabel: "Minimum total", value: params.minTotal, placeholder: "Min", step: "0.01" },
            { param: "maxTotal", ariaLabel: "Maximum total", value: params.maxTotal, placeholder: "Max", step: "0.01" },
          ]}
          pills={[
            { key: "all", label: "All", count: allCount, patch: {}, active: !params.status && !followUp },
            {
              key: "new",
              label: "New",
              count: summaryMap.get("new") ?? 0,
              patch: { status: "new", followUp: null },
              active: params.status === "new" && !followUp,
            },
            {
              key: "follow-up",
              label: "Follow-up",
              count: followUpCount,
              patch: { followUp: "1", status: null },
              active: followUp,
            },
            {
              key: "in-progress",
              label: "In progress",
              count:
                (summaryMap.get("confirmed") ?? 0) +
                (summaryMap.get("processing") ?? 0) +
                (summaryMap.get("out_for_delivery") ?? 0),
              patch: {},
              active: false,
              static: true,
            },
            {
              key: "delivered",
              label: "Delivered",
              count: summaryMap.get("delivered") ?? 0,
              patch: { status: "delivered", followUp: null },
              active: params.status === "delivered",
            },
            {
              key: "cancelled",
              label: "Cancelled",
              count: summaryMap.get("cancelled") ?? 0,
              patch: { status: "cancelled", followUp: null },
              active: params.status === "cancelled",
            },
          ]}
        />

        <DataTable
          columns={[
            { key: "orderNumber", header: "Order" },
            { key: "invoice", header: "Invoice" },
            { key: "created", header: "Placed" },
            { key: "customer", header: "Customer" },
            { key: "channel", header: "Channel" },
            { key: "items", header: "Items", align: "right", hideByDefault: true },
            { key: "total", header: "Total", align: "right" },
            { key: "status", header: "Status" },
            { key: "payment", header: "Payment" },
            { key: "method", header: "Method", hideByDefault: true },
            { key: "clicks", header: "Chat clicks", align: "right", hideByDefault: true },
          ]}
          rows={rows}
          total={total}
          page={page}
          pageSize={pageSize}
          emptyTitle={hasFilters ? "No orders match these filters" : "No orders yet"}
          emptyDescription={
            hasFilters
              ? "Adjust the search, status, payment or date filters to see more orders."
              : "Orders placed on the storefront will appear here automatically."
          }
          defaultSort={{ key: "created", desc: true }}
          bulkOptions={[{ value: "delete", label: "Delete" }]}
          bulkAction={bulkDeleteOrdersFormAction}
          rowActionsDisplay="menu"
          rowActions={[
            { label: "Edit", kind: "edit", hrefPrefix: "/admin/orders", hint: "E" },
            { label: "Delete", kind: "delete", onDeleteAction: deleteOrderAction, hint: "Z" },
          ]}
        />
      </PageBody>
    </>
  );
}
