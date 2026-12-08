import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Cart } from "@/models/Cart";
import { Product } from "@/models/Product";
import { createWhatsAppOrder } from "@/lib/orders/create-order";
import { getSiteUrl } from "@/lib/site";
import { getLatestInvoiceByOrderId } from "@/lib/invoices";
import { getOrCreateDeliveryToken } from "@/lib/invoices";

export async function GET() {
  try {
    // Test Mongoose connection first
    await connectToDatabase();
    console.log("Mongoose connected");
    
    // 1. Find a product to add to cart
    const product = await Product.findOne({ publishStatus: "active", stock: { $gt: 0 } }).lean();
    if (!product) throw new Error("No products found");

    // 2. Create a session ID and add item to cart
    const sessionId = "test-session-" + Date.now();
    const variant = product.variants[0] || { sku: "base", price: product.price ?? 0, color: null, size: null };
    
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

    const result = await createWhatsAppOrder(sessionId, orderInput);

    // 4. Check invoice was generated
    const invoice = await getLatestInvoiceByOrderId(result.orderId);
    let invoiceDetails = null;
    if (invoice) {
      const delivery = await getOrCreateDeliveryToken(String(invoice._id));
      invoiceDetails = {
        invoiceNumber: invoice.invoiceNumber,
        revision: invoice.revision,
        status: invoice.status,
        deliveryToken: delivery?.token,
        accessToken: `${String(invoice.accessTokenHash ?? "").substring(0, 16)}...`,
      };
    }

    return NextResponse.json({
      success: true,
      order: {
        orderNumber: result.orderNumber,
        token: result.token,
        whatsappUrl: result.whatsappUrl,
        orderId: result.orderId,
      },
      invoice: invoiceDetails,
      invoiceUrl: `${getSiteUrl()}/invoice/${result.token}`,
      pdfUrl: `${getSiteUrl()}/invoice/${result.token}/pdf`,
    });
  } catch (error) {
    console.error("Test order error:", error);
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : String(error),
    }, { status: 500 });
  }
}