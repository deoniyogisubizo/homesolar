import { COMMERCE_CONFIG } from "@/lib/commerce-config";
import { connectToDatabase } from "@/lib/mongodb";
import { Order } from "@/models/Order";
import { getInvoiceSigningSecret, deriveDeliveryPin, hashDeliveryPin, verifyDeliveryPin } from "@/lib/invoices";
import { getSetting } from "@/lib/admin/settings";
import { toMinor } from "@/lib/money";
import {
  STORE_TIME_ZONE,
  addBusinessDays,
  isCutoffPassed as cutoffPassedInZone,
} from "@/lib/time";

export const DELIVERY_CONFIRMABLE_STATUSES = [
  "confirmed",
  "processing",
  "out_for_delivery",
] as const;

const { delivery } = COMMERCE_CONFIG;

export interface ConfirmDeliveryInput {
  orderId: string;
  deliveryToken: string;
  pin: string;
  confirmedBy: string;
  collectedAmount: number;
  collectedMethod: "cash_on_delivery" | "mobile_money";
  coordinates: { lat: number; lng: number; accuracy?: number | null } | null;
  userAgent: string;
  ip: string;
}

export interface ConfirmDeliveryResult {
  ok: boolean;
  error?: string;
  locked?: boolean;
  alreadyDelivered?: boolean;
  orderNumber?: string;
  deliveredAt?: Date | null;
  mismatch?: boolean;
}

export interface RegenerateDeliveryCodeResult {
  ok: boolean;
  error?: string;
  newPin?: string;
}

export interface UnlockDeliveryCodeResult {
  ok: boolean;
  error?: string;
}

export type DistrictDeliveryConfig = {
  baseFee: number;
  perKgFee: number;
  standardDays: number;
  expressDays: number;
};

export type DeliveryCalculationInput = {
  district: string;
  weightKg: number;
  itemsValue: number;
  isExpress?: boolean;
  cutoffHour?: number;
};

export type DeliveryCalculationResult = {
  fee: number;
  standardDays: number;
  expressDays: number;
  estimatedDeliveryDate: Date;
  isFreeShipping: boolean;
  freeShippingRemaining: number;
  cutoffPassed: boolean;
};

const DISTRICT_CONFIG: Record<string, DistrictDeliveryConfig> = delivery.districts;

function normalizeDistrict(district: string): string {
  return district.toLowerCase().trim().replace(/\s+/g, "");
}

function getDistrictConfig(district: string): DistrictDeliveryConfig | null {
  const normalized = normalizeDistrict(district);
  return DISTRICT_CONFIG[normalized] ?? null;
}

function isCutoffPassed(cutoffHour: number): boolean {
  return cutoffPassedInZone(cutoffHour);
}

function businessDate(days: number): Date {
  return addBusinessDays(new Date(), days, {
    timeZone: STORE_TIME_ZONE,
    weekendsCount: delivery.weekendsCount,
  });
}

export function calculateDelivery(input: DeliveryCalculationInput): DeliveryCalculationResult {
  const { district, weightKg, itemsValue, isExpress = false, cutoffHour = delivery.cutoffHour } = input;

  const config = getDistrictConfig(district);
  const freeShippingThreshold = delivery.freeShippingThreshold;

  if (!config) {
    return {
      fee: 5000,
      standardDays: 3,
      expressDays: 2,
      estimatedDeliveryDate: businessDate(3),
      isFreeShipping: itemsValue >= freeShippingThreshold,
      freeShippingRemaining: Math.max(0, freeShippingThreshold - itemsValue),
      cutoffPassed: isCutoffPassed(cutoffHour),
    };
  }

  const baseFee = config.baseFee;
  const weightFee = weightKg * config.perKgFee;
  const calculatedFee = baseFee + weightFee;

  const isFreeShipping = itemsValue >= freeShippingThreshold;
  const finalFee = isFreeShipping ? 0 : calculatedFee;

  const cutoffPassed = isCutoffPassed(cutoffHour);
  const shipDate = cutoffPassed ? businessDate(1) : new Date();

  const transitDays = isExpress ? config.expressDays : config.standardDays;
  const estimatedDeliveryDate = addBusinessDays(shipDate, transitDays, {
    timeZone: STORE_TIME_ZONE,
    weekendsCount: delivery.weekendsCount,
  });

  return {
    fee: finalFee,
    standardDays: config.standardDays,
    expressDays: config.expressDays,
    estimatedDeliveryDate,
    isFreeShipping,
    freeShippingRemaining: Math.max(0, freeShippingThreshold - itemsValue),
    cutoffPassed,
  };
}

export function getDistrictList(): Array<{ key: string; name: string; config: DistrictDeliveryConfig }> {
  return Object.entries(DISTRICT_CONFIG).map(([key, config]) => ({
    key,
    name: key.charAt(0).toUpperCase() + key.slice(1),
    config,
  }));
}

export function formatDeliveryDate(date: Date): string {
  return date.toLocaleDateString("en-RW", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: STORE_TIME_ZONE,
  });
}

export function getDeliveryEtaMessage(result: DeliveryCalculationResult): string {
  const dateStr = formatDeliveryDate(result.estimatedDeliveryDate);
  const speed = result.fee === 0 ? "Free" : result.cutoffPassed ? "Standard" : "Standard";
  return `${speed} delivery by ${dateStr}`;
}

export async function confirmDelivery(input: ConfirmDeliveryInput): Promise<ConfirmDeliveryResult> {
  await connectToDatabase();

  const order = await Order.findById(input.orderId).lean();
  if (!order) {
    return { ok: false, error: "Order not found." };
  }

  if (order.status === "delivered") {
    return {
      ok: true,
      alreadyDelivered: true,
      orderNumber: order.orderNumber,
      deliveredAt: order.deliveredAt,
    };
  }

  if (!DELIVERY_CONFIRMABLE_STATUSES.includes(order.status as (typeof DELIVERY_CONFIRMABLE_STATUSES)[number])) {
    return {
      ok: false,
      error: `Order ${order.orderNumber} is not ready for delivery confirmation (status: ${order.status}).`,
    };
  }

  const now = new Date();
  if (order.deliveryCodeLockedUntil && new Date(order.deliveryCodeLockedUntil) > now) {
    return { ok: false, error: "Delivery code is locked due to too many failed attempts.", locked: true };
  }

  const invoiceSettings = await getSetting("invoices");
  const secret = getInvoiceSigningSecret();
  const version = Number(order.deliveryCodeVersion ?? 0);
  const isValidPin =
    invoiceSettings.confirmationMode === "scan_only" ||
    verifyDeliveryPin(secret, input.orderId, input.pin, order.deliveryCodeHash, version);

  if (!isValidPin) {
    // The attempt counter and lock are one atomic update. Two failed PINs that
    // arrive together can no longer both read the same stale attempt count.
    const attempted = await Order.findOneAndUpdate(
      {
        _id: input.orderId,
        status: { $in: DELIVERY_CONFIRMABLE_STATUSES },
        $or: [
          { deliveryCodeLockedUntil: null },
          { deliveryCodeLockedUntil: { $lte: now } },
        ],
      },
      [
        {
          $set: {
            deliveryCodeAttempts: {
              $add: [{ $ifNull: ["$deliveryCodeAttempts", 0] }, 1],
            },
          },
        },
        {
          $set: {
            deliveryCodeLockedUntil: {
              $cond: [
                { $gte: ["$deliveryCodeAttempts", invoiceSettings.pinAttempts] },
                new Date(now.getTime() + invoiceSettings.pinLockMinutes * 60 * 1000),
                "$deliveryCodeLockedUntil",
              ],
            },
          },
        },
      ],
      { new: true, updatePipeline: true },
    ).lean();

    if (!attempted) {
      return { ok: false, error: "This delivery can no longer be confirmed." };
    }
    const locked = Number(attempted.deliveryCodeAttempts ?? 0) >= invoiceSettings.pinAttempts;
    return { ok: false, error: "Invalid delivery code.", locked };
  }

  const deliveredAt = new Date();
  const mismatch = toMinor(input.collectedAmount) !== toMinor(order.total);
  const paymentStatus = order.paymentStatus === "unpaid" ? "paid" : order.paymentStatus;
  const paymentMethod =
    order.paymentMethod ||
    (input.collectedMethod === "mobile_money" ? "mobile_money" : "cash_on_delivery");

  // A single conditional update is the idempotency boundary: only one caller
  // can move a confirmable order to delivered, and a replay returns the
  // alreadyDelivered result instead of appending a second status event.
  const delivered = await Order.findOneAndUpdate(
    {
      _id: input.orderId,
      status: { $in: DELIVERY_CONFIRMABLE_STATUSES },
    },
    {
      $set: {
        status: "delivered",
        paymentStatus,
        paymentMethod,
        deliveredAt,
        deliveryProof: {
          confirmedBy: input.confirmedBy,
          collectedAmount: input.collectedAmount,
          collectedMethod: input.collectedMethod,
          coordinates: input.coordinates,
          userAgent: input.userAgent,
          ip: input.ip,
          confirmedAt: deliveredAt,
        },
        deliveryCodeAttempts: 0,
        deliveryCodeLockedUntil: null,
        deliveryMismatch: mismatch,
      },
      $push: {
        statusHistory: {
          status: "delivered",
          at: deliveredAt,
          by: input.confirmedBy,
          note: "Delivery confirmed via customer PIN.",
        },
      },
    },
    { new: true },
  ).lean();

  if (!delivered) {
    const latest = await Order.findById(input.orderId).select("status deliveredAt orderNumber").lean();
    if (latest?.status === "delivered") {
      return {
        ok: true,
        alreadyDelivered: true,
        orderNumber: latest.orderNumber,
        deliveredAt: latest.deliveredAt,
      };
    }
    return { ok: false, error: "The order status changed before delivery was confirmed." };
  }

  return {
    ok: true,
    orderNumber: delivered.orderNumber,
    deliveredAt,
    mismatch,
  };
}

export async function regenerateDeliveryCode(orderId: string): Promise<RegenerateDeliveryCodeResult> {
  await connectToDatabase();

  const order = await Order.findById(orderId).lean();
  if (!order) {
    return { ok: false, error: "Order not found." };
  }

  const secret = getInvoiceSigningSecret();
  const newVersion = Number(order.deliveryCodeVersion ?? 0) + 1;
  const newPin = deriveDeliveryPin(secret, orderId, newVersion);
  const newHash = hashDeliveryPin(secret, orderId, newPin, newVersion);

  await Order.updateOne(
    { _id: orderId },
    {
      $set: {
        deliveryCodeVersion: newVersion,
        deliveryCodeHash: newHash,
        deliveryCodeAttempts: 0,
        deliveryCodeLockedUntil: null,
      },
    },
  );

  return { ok: true, newPin };
}

export async function unlockDeliveryCode(orderId: string): Promise<UnlockDeliveryCodeResult> {
  await connectToDatabase();

  const order = await Order.findById(orderId).lean();
  if (!order) {
    return { ok: false, error: "Order not found." };
  }

  await Order.updateOne(
    { _id: orderId },
    {
      $set: {
        deliveryCodeAttempts: 0,
        deliveryCodeLockedUntil: null,
      },
    },
  );

  return { ok: true };
}