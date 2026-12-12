import { Schema, model, models, type Model, type Types } from "mongoose";

/**
 * Which products the Explore Products feed has already shown a visitor.
 *
 * The feed rotates: every page it serves excludes the products that visitor
 * has already been shown, so a returning visitor keeps seeing fresh items and
 * the whole catalogue gets exposure over time instead of the same high-stock
 * products repeating on every visit.
 *
 * The visitor is identified by the session cookie (see src/lib/session.ts) —
 * the same mechanism the homepage promo-slot rotation uses. MAC addresses
 * never leave the local network, and an IP address is shared by everyone on
 * the same Wi-Fi or mobile carrier, so the session id is the reliable way to
 * recognise the same device.
 */
export type ExploreFeedStateDocument = {
  sessionId: string;
  shownProductIds: Types.ObjectId[];
  updatedAt?: Date;
};

export const EXPLORE_FEED_SEEN_CAP = 240;

const exploreFeedStateSchema = new Schema<ExploreFeedStateDocument>(
  {
    sessionId: { type: String, required: true, unique: true, trim: true, index: true },
    shownProductIds: { type: [Schema.Types.ObjectId], ref: "Product", default: [] },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

export const ExploreFeedState: Model<ExploreFeedStateDocument> =
  models.ExploreFeedState || model<ExploreFeedStateDocument>("ExploreFeedState", exploreFeedStateSchema);