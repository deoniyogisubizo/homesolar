import "server-only";

import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { Coupon } from "@/models/Coupon";
import { CouponCustomerUsage } from "@/models/CouponCustomerUsage";
import { CouponUsage } from "@/models/CouponUsage";

export type CouponReservation = {
  couponId: Types.ObjectId;
  identity: string;
  code: string;
  discount: number;
};

export type CouponReservationResult =
  | { ok: true; reservation: CouponReservation }
  | { ok: false; error: string };

export function couponIdentity(email: string | null | undefined, phone: string | null | undefined) {
  return (email?.trim().toLowerCase() || phone?.trim() || "").slice(0, 320);
}

/**
 * Reserves one use of a coupon before the order document is written.
 *
 * Both the total usage limit and the per-customer limit are enforced by atomic
 * conditional updates. The total counter is released if the per-customer
 * reservation loses a race, and callers must release the reservation if order
 * creation fails.
 */
export async function reserveCouponUsage(
  couponId: string | Types.ObjectId,
  identity: string,
  discount: number,
  perCustomerLimit: number,
): Promise<CouponReservationResult> {
  await connectToDatabase();
  if (!identity) return { ok: false, error: "A customer email or phone is required to use this coupon." };

  const now = new Date();
  const coupon = await Coupon.findOneAndUpdate(
    {
      _id: couponId,
      status: "active",
      $and: [
        { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
        { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] },
        {
          $or: [
            { usageLimit: { $in: [null, 0] } },
            { $expr: { $lt: ["$usageCount", "$usageLimit"] } },
          ],
        },
      ],
    },
    { $inc: { usageCount: 1 } },
    { new: true },
  ).lean();

  if (!coupon) {
    return { ok: false, error: "This coupon is no longer available." };
  }

  const limit = Math.max(1, Math.trunc(perCustomerLimit));
  let customerUsage = null;

  for (let attempt = 0; attempt < 2 && !customerUsage; attempt += 1) {
    try {
      customerUsage = await CouponCustomerUsage.findOneAndUpdate(
        { couponId: coupon._id, identity, count: { $lt: limit } },
        {
          $inc: { count: 1 },
          $setOnInsert: { couponId: coupon._id, identity },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean();
    } catch (error) {
      // Two first-time checkouts can race on the unique (couponId, identity)
      // index. The loser retries against the row created by the winner.
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        continue;
      }
      throw error;
    }
  }

  if (!customerUsage) {
    await Coupon.updateOne({ _id: coupon._id, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 } });
    return { ok: false, error: "This coupon has already been used the maximum number of times." };
  }

  return {
    ok: true,
    reservation: {
      couponId: coupon._id,
      identity,
      code: coupon.code,
      discount,
    },
  };
}

export async function releaseCouponReservation(reservation: CouponReservation | null | undefined) {
  if (!reservation) return;
  await connectToDatabase();
  await Promise.all([
    Coupon.updateOne(
      { _id: reservation.couponId, usageCount: { $gt: 0 } },
      { $inc: { usageCount: -1 } },
    ),
    CouponCustomerUsage.updateOne(
      { couponId: reservation.couponId, identity: reservation.identity, count: { $gt: 0 } },
      { $inc: { count: -1 } },
    ),
  ]);
}

export async function recordCouponUsage(reservation: CouponReservation, orderId: string) {
  await connectToDatabase();
  await CouponUsage.create({
    couponId: reservation.couponId,
    couponCode: reservation.code,
    orderId: new Types.ObjectId(orderId),
    email: reservation.identity,
    discount: reservation.discount,
  });
}

export async function releaseCouponUsageForOrder(orderId: string) {
  await connectToDatabase();
  const usage = await CouponUsage.findOne({ orderId }).lean();
  if (!usage) return false;

  await Promise.all([
    Coupon.updateOne({ _id: usage.couponId, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 } }),
    CouponCustomerUsage.updateOne(
      { couponId: usage.couponId, identity: usage.email, count: { $gt: 0 } },
      { $inc: { count: -1 } },
    ),
    CouponUsage.deleteOne({ _id: usage._id }),
  ]);
  return true;
}
