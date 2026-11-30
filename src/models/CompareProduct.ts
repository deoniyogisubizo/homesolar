import { Schema, model, models, type Model, type Types } from "mongoose";

export type CompareProductDocument = {
  productId: Types.ObjectId;
  variantSku?: string | null;
  addedAt: Date;
  sessionId: string;
};

const compareProductSchema = new Schema<CompareProductDocument>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    variantSku: { type: String, default: null },
    addedAt: { type: Date, required: true, default: Date.now },
    sessionId: { type: String, required: true, trim: true, index: true },
  },
  { timestamps: false },
);

compareProductSchema.index({ sessionId: 1, productId: 1, variantSku: 1 }, { unique: true });

export const CompareProduct: Model<CompareProductDocument> =
  models.CompareProduct || model<CompareProductDocument>("CompareProduct", compareProductSchema);