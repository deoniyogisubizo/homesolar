import { Schema, model, models, type Model, type Types } from "mongoose";

/**
 * Atomic per-customer coupon counter. A unique (couponId, identity) key lets a
 * conditional $inc enforce the per-customer limit without a read-modify-write
 * race between concurrent checkouts.
 */
export type CouponCustomerUsageDocument = {
  couponId: Types.ObjectId;
  identity: string;
  count: number;
  createdAt?: Date;
  updatedAt?: Date;
};

const couponCustomerUsageSchema = new Schema<CouponCustomerUsageDocument>(
  {
    couponId: { type: Schema.Types.ObjectId, ref: "Coupon", required: true },
    identity: { type: String, required: true, lowercase: true, trim: true },
    count: { type: Number, required: true, default: 0, min: 0 },
  },
  { timestamps: true },
);

couponCustomerUsageSchema.index({ couponId: 1, identity: 1 }, { unique: true });

export const CouponCustomerUsage: Model<CouponCustomerUsageDocument> =
  models.CouponCustomerUsage ||
  model<CouponCustomerUsageDocument>("CouponCustomerUsage", couponCustomerUsageSchema);
