import { Schema, model, models, type Model, type Types } from "mongoose";

export type VisitHistoryDocument = {
  sessionId: string;
  productIds: Types.ObjectId[];
  searchQueries: string[];
  updatedAt?: Date;
};

const visitHistorySchema = new Schema<VisitHistoryDocument>(
  {
    sessionId: { type: String, required: true, unique: true, trim: true, index: true },
    productIds: { type: [Schema.Types.ObjectId], ref: "Product", default: [] },
    searchQueries: { type: [String], default: [] },
  },
  { timestamps: { createdAt: false, updatedAt: true } },
);

export const VisitHistory: Model<VisitHistoryDocument> =
  models.VisitHistory || model<VisitHistoryDocument>("VisitHistory", visitHistorySchema);