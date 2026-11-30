import { Schema, model, models, type Model } from "mongoose";

export type BuyingGuideDocument = {
  title: string;
  slug: string;
  slugHistory: string[];
  excerpt: string;
  content: string;
  coverImage: string;
  category: string;
  tags: string[];
  featuredOrder?: number | null;
  seoTitle: string;
  seoDescription: string;
  noindex: boolean;
  status: "draft" | "published" | "archived";
  publishedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
};

const buyingGuideSchema = new Schema<BuyingGuideDocument>(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    slugHistory: { type: [String], default: [] },
    excerpt: { type: String, required: true, trim: true, maxlength: 300 },
    content: { type: String, required: true },
    coverImage: { type: String, default: "" },
    category: { type: String, required: true, trim: true },
    tags: { type: [String], default: [] },
    featuredOrder: { type: Number, default: null },
    seoTitle: { type: String, default: "" },
    seoDescription: { type: String, default: "" },
    noindex: { type: Boolean, default: false },
    status: { type: String, enum: ["draft", "published", "archived"], default: "draft", index: true },
    publishedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

buyingGuideSchema.index({ status: 1, publishedAt: -1 });
buyingGuideSchema.index({ category: 1, status: 1 });
buyingGuideSchema.index({ slugHistory: 1 });

export const BuyingGuide: Model<BuyingGuideDocument> =
  models.BuyingGuide || model<BuyingGuideDocument>("BuyingGuide", buyingGuideSchema);