import { Schema, model, models, type Model } from "mongoose";

export type SessionProfileDocument = {
  sessionId: string;
  interests: Record<string, number>; // categoryId -> score
  lastUpdated: Date;
  createdAt?: Date;
};

const sessionProfileSchema = new Schema<SessionProfileDocument>(
  {
    sessionId: { type: String, required: true, unique: true, trim: true, index: true },
    interests: { type: Schema.Types.Mixed, default: {} },
    lastUpdated: { type: Date, required: true, default: Date.now },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// TTL index: drop inactive profiles after 60 days
sessionProfileSchema.index({ lastUpdated: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });

export const SessionProfile: Model<SessionProfileDocument> =
  models.SessionProfile || model<SessionProfileDocument>("SessionProfile", sessionProfileSchema);