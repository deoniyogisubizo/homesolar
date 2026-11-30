import { Schema, model, models, type Model } from "mongoose";

export type RateLimitDocument = {
  key: string;
  count: number;
  windowStart: Date;
  expiresAt: Date;
  createdAt?: Date;
  updatedAt?: Date;
};

const rateLimitSchema = new Schema<RateLimitDocument>(
  {
    key: { type: String, required: true, unique: true, trim: true },
    count: { type: Number, required: true, default: 0, min: 0 },
    windowStart: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimit: Model<RateLimitDocument> =
  models.RateLimit || model<RateLimitDocument>("RateLimit", rateLimitSchema);
