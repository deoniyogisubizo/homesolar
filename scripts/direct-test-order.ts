import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import mongoose from "mongoose";
import { Cart } from "@/models/Cart";
import { Product } from "@/models/Product";
import { createWhatsAppOrder } from "@/lib/orders/create-order";
import { getSetting } from "@/lib/admin/settings";
import { getSiteUrl } from "@/lib/site";
import { getLatestInvoiceByOrderId } from "@/lib/invoices";
import { toInvoiceSnapshot } from "@/lib/invoices";
import { generateInvoicePdf } from "@/lib/invoices/pdf";
import { getOrCreateDeliveryToken } from "@/lib/invoices";
import fs from "fs/promises";

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI missing");

  console.log("Connecting to MongoDB...");
  await mongoose.connect(uri, { 
    serverSelectionTimeoutMS: 10000,
    bufferCommands: false,
  });
  console.log("✅ Connected to MongoDB");

  // 1. Find a product to add to cart
  const product = await Product.findOne({ publishStatus: "active", stock: { $gt: 0 } }).lean();
  if (!product) throw new Error("No products found");
  console.log(`Using product: ${product.name} (${product.slug}) - ${product.price} RWF`);

  // 2. Create a session ID and add item to cart
  const sessionId = "test-session-" + Date.now();
  const variant = product.variants[0] || { sku: "base", price: product.price, color: null, size: null };
  
  await Cart.updateOne(
    { sessionId },
    {
      $set: {
        sessionId,
        items: [{
          productId: product._id,
          variantSku: variant.sku,
          quantity: 1,
        }],
        couponCode: "",
        couponAppliedAt: null,
      },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true }
  );
  console.log(`Created cart for session: ${sessionId}`);

  // 3. Place the order
  const orderInput = {
    idempotencyKey: "test-order-" + Date.now(),
    customer: {
      name: "Test Customer",
      email: "test@example.com",
      phone: "+250794990264",
    },
    delivery: {
      province: "Southern Province",
      district: "Huye",
      sector: "Ngoma",
      address: "Test address",
      landmark: "Near market",
    },
    notes: "Test order for invoice verification",
    whatsappOptIn: true,
    honeypot: "",
  };

  console.log("\nPlacing order...");
  const result = await createWhatsAppOrder(sessionId, orderInput);
  
  console.log(`\n✅ Order created!`);
  console.log(`   Order Number: ${result.orderNumber}`);
  console.log(`   Token: ${result.token}`);
  console.log(`   WhatsApp URL: ${result.whatsappUrl}`);
  console.log(`   Order ID: ${result.orderId}`);

  // 4. Check invoice was generated
  console.log("\nChecking invoice...");
  const invoice = await getLatestInvoiceByOrderId(result.orderId);
  if (invoice) {
    console.log(`✅ Invoice generated!`);
    console.log(`   Invoice Number: ${invoice.invoiceNumber}`);
    console.log(`   Revision: ${invoice.revision}`);
    console.log(`   Status: ${invoice.status}`);
    console.log(`   Access Token: ${invoice.accessTokenHash?.substring(0, 16)}...`);
    console.log(`   Delivery Token: ${invoice.deliveryTokenHash?.substring(0, 16)}...`);

    // 5. Generate PDF
    const settings = await getSetting("general");
    const snapshot = toInvoiceSnapshot(invoice);
    const delivery = await getOrCreateDeliveryToken(String(invoice._id));
    
    const pdfBuffer = await generateInvoicePdf({
      snapshot,
      invoiceNumber: String(invoice.invoiceNumber ?? ""),
      orderNumber: String(invoice.orderNumber ?? ""),
      issuedAt: new Date(String(invoice.issuedAt ?? Date.now())),
      revision: Number(invoice.revision ?? 1),
      deliveryToken: delivery?.token,
      pin: "123456",
      currencySymbol: settings.currencySymbol,
      decimals: ["$", "£", "€"].includes(settings.currencySymbol) ? 2 : 0,
    });

    await fs.writeFile("/tmp/test-order-invoice.pdf", pdfBuffer);
    console.log(`\n✅ PDF generated: /tmp/test-order-invoice.pdf (${pdfBuffer.length} bytes)`);
    
    // 6. Check WhatsApp URL contains invoice link
    console.log(`\n📱 WhatsApp URL (first 200 chars): ${result.whatsappUrl.substring(0, 200)}...`);
    
    // 7. Verify invoice URL in WhatsApp message
    const invoiceUrl = `${getSiteUrl()}/invoice/${result.token}`;
    if (result.whatsappUrl.includes(invoiceUrl)) {
      console.log(`✅ WhatsApp message contains invoice link: ${invoiceUrl}`);
    } else {
      console.log(`⚠️  Invoice link check: ${invoiceUrl}`);
    }
    
  } else {
    console.log("❌ No invoice found!");
  }

  await mongoose.disconnect();
  console.log("\n✅ Test complete!");
}

main().catch((error) => {
  console.error("Test failed:", error);
  process.exit(1);
});