import { describe, expect, it } from "vitest";
import { generateInvoicePdf } from "@/lib/invoices/pdf";
import type { InvoiceSnapshot } from "@/lib/invoices";

function snapshotWithItems(count: number): InvoiceSnapshot {
  return {
    seller: {
      businessName: "Homesolar",
      tin: "123456789",
      address: "Kigali, Rwanda",
      phone: "+250788123456",
      email: "info@example.com",
      logo: "",
      pricesIncludeVat: false,
      vatRate: 0,
    },
    customer: {
      name: "Aline Uwase",
      phone: "+250788123456",
      email: "aline@example.com",
    },
    delivery: {
      line1: "KG 11 Ave",
      district: "Gasabo",
      sector: "Kimironko",
      landmark: "Near the market",
      city: "Kigali",
      notes: "",
    },
    items: Array.from({ length: count }, (_, index) => ({
      productId: `product-${index + 1}`,
      name: `Solar accessory ${index + 1}`,
      slug: `solar-accessory-${index + 1}`,
      image: "",
      options: ["Black"],
      unitPrice: 25_000,
      originalPrice: 25_000,
      quantity: 1,
      lineTotal: 25_000,
      discount: 0,
    })),
    totals: {
      subtotal: count * 25_000,
      campaignDiscount: 0,
      couponDiscount: 0,
      deliveryFee: 0,
      total: count * 25_000,
      amountDue: count * 25_000,
    },
    payment: { method: "cash_on_delivery", status: "unpaid" },
    notes: "",
    terms: "Delivery and payment terms are confirmed before dispatch.",
  };
}

async function pageCount(buffer: Buffer): Promise<number> {
  const text = buffer.toString("latin1");
  const match = text.match(/\/Type\s*\/Pages\s*\/Count\s+(\d+)/);
  return match ? Number(match[1]) : 0;
}

describe("invoice PDF pagination", () => {
  it.each([
    [1, 1],
    [12, 1],
    [40, 4],
  ])("renders %i items on %i page(s)", async (items, expectedPages) => {
    const buffer = await generateInvoicePdf({
      snapshot: snapshotWithItems(items),
      invoiceNumber: "INV-000001",
      orderNumber: "SH-000123",
      issuedAt: new Date("2026-01-15T10:00:00Z"),
      currencySymbol: "FRw",
      currency: "RWF",
    });

    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await pageCount(buffer)).toBe(expectedPages);
  });
});
