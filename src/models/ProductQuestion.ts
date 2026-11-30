import { Schema, model, models, type Model, type Types } from "mongoose";

export type ProductQuestionDocument = {
  productId: Types.ObjectId;
  customerId?: Types.ObjectId | null;
  question: string;
  answer?: string | null;
  status: "pending" | "published" | "rejected";
  helpfulCount: number;
  reportedCount: number;
  askedAt: Date;
  answeredAt?: Date | null;
  answeredBy?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
};

const productQuestionSchema = new Schema<ProductQuestionDocument>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", default: null, index: true },
    question: { type: String, required: true, trim: true, maxlength: 1000 },
    answer: { type: String, default: null },
    status: { type: String, enum: ["pending", "published", "rejected"], default: "pending", index: true },
    helpfulCount: { type: Number, default: 0, min: 0 },
    reportedCount: { type: Number, default: 0, min: 0 },
    askedAt: { type: Date, required: true, default: Date.now },
    answeredAt: { type: Date, default: null },
    answeredBy: { type: String, default: null },
  },
  { timestamps: true },
);

productQuestionSchema.index({ productId: 1, status: 1, askedAt: -1 });
productQuestionSchema.index({ customerId: 1, askedAt: -1 });

export const ProductQuestion: Model<ProductQuestionDocument> =
  models.ProductQuestion || model<ProductQuestionDocument>("ProductQuestion", productQuestionSchema);