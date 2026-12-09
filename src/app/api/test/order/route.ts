import { NextResponse } from "next/server";
import { connection } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Cart } from "@/models/Cart";
import { Product } from "@/models/Product";
import { createWhatsAppOrder } from "@/lib/orders/create-order";
import { notifyNewOrder } from "@/lib/orders/notifications";
import { getSiteUrl } from "@/lib/site";
import { getLatestInvoiceByOrderId } from "@/lib/invoices";
import { getOrCreateDeliveryToken } from "@/lib/invoices";

export async function GET(request: Request) {
  await connection();
  if (process.env.TEST_ORDER_ENABLED !== "true") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const secret = process.env.TEST_ORDER_SECRET?.trim();
  if (secret && request.headers.get("x-test-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    // Test Mongoose connection first
    await connectToDatabase();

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
            product: product._id,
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
        name: process.env.TEST_ORDER_NAME?.trim() || "Test Customer",
        email: process.env.TEST_ORDER_EMAIL?.trim() || "test@example.com",
        phone: process.env.TEST_ORDER_PHONE?.trim() || "+250794990264",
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

    // 4. Run the same notification path as a real checkout.
    await notifyNewOrder(result.orderId);

    // 5. Check invoice was generated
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