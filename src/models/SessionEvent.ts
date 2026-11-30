import { Schema, model, models, type Model, type Types } from "mongoose";

export type SessionEventType =
  | "view"
  | "search"
  | "cart_add"
  | "cart_remove"
  | "wishlist"
  | "purchase"
  | "click";

export type SessionEventDocument = {
  sessionId: string;
  type: SessionEventType;
  productId?: Types.ObjectId | null;
  query?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: Date;
};

const sessionEventSchema = new Schema<SessionEventDocument>(
  {
    sessionId: { type: String, required: true, trim: true, index: true },
    type: {
      type: String,
      enum: ["view", "search", "cart_add", "cart_remove", "wishlist", "purchase", "click"],
      required: true,
      index: true,
    },
    productId: { type: Schema.Types.ObjectId, ref: "Product", default: null, index: true },
    query: { type: String, default: null, trim: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

sessionEventSchema.index({ sessionId: 1, createdAt: -1 });
sessionEventSchema.index({ sessionId: 1, type: 1, createdAt: -1 });

// TTL index: drop events after 30 days
sessionEventSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const SessionEvent: Model<SessionEventDocument> =
  models.SessionEvent || model<SessionEventDocument>("SessionEvent", sessionEventSchema);