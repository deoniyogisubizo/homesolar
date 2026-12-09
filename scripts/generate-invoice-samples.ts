import fs from "node:fs";
import path from "node:path";
import { generateInvoicePdf } from "../src/lib/invoices/pdf";
import type { InvoiceSnapshot } from "../src/lib/invoices";

const OUTPUT_DIR = "/tmp/opencode/invoice-samples";

function snapshotWithItems(count: number): InvoiceSnapshot {
  return {
    seller: {
      businessName: "Solar Home System & Electronic",
      tin: "123456789",
      address: "Kigali, Rwanda",
      phone: "+250783110111",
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
      notes: "Call before arrival.",
    },
    items: Array.from({ length: count }, (_, index) => ({
      productId: `product-${index + 1}`,
      name: `Solar accessory ${index + 1}`,
      slug: `solar-accessory-${index + 1}`,
      image: "",
      options: ["Black", "12V"],
      unitPrice: 25_000,
      originalPrice: 30_000,
      quantity: 1,
      lineTotal: 25_000,
      campaignName: index % 4 === 0 ? "January offer" : null,
      discount: 5_000,
    })),
    totals: {
      subtotal: count * 30_000,
      campaignDiscount: count * 5_000,
      couponDiscount: 0,
      deliveryFee: 5_000,
      total: count * 25_000 + 5_000,
      amountDue: count * 25_000 + 5_000,
    },
    payment: { method: "cash_on_delivery", status: "unpaid" },
    notes: "Customer asked for a delivery call.",
    terms: "Delivery and payment terms are confirmed before dispatch.",
  };
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  for (const count of [1, 12, 40]) {
    const buffer = await generateInvoicePdf({
      snapshot: snapshotWithItems(count),
      invoiceNumber: `INV-${String(count).padStart(6, "0")}`,
      orderNumber: `SH-${String(count).padStart(6, "0")}`,
      issuedAt: new Date(),
      deliveryToken: "sample-delivery-token",
      pin: "482913",
      currencySymbol: "FRw",
      currency: "RWF",
    });
    const file = path.join(OUTPUT_DIR, `invoice-${count}-items.pdf`);
    fs.writeFileSync(file, buffer);
    console.log(`${file} (${buffer.length} bytes)`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
