import { Schema, model, models, type Model, type Types } from "mongoose";

export type CategoryDocument = {
  name: string;
  slug: string;
  slugHistory: string[];
  description: string;
  image: string;
  bannerImage?: string | null;
  showOnHome: boolean;
  order: number;
  active: boolean;
  seoTitle: string;
  seoDescription: string;
  noindex: boolean;
  googleProductCategory: string;
  /**
   * Super category this category sits under (e.g. "Electronics" or
   * "Solar System"). Null/absent for the top-level super categories
   * themselves. Products always point at a leaf category, so the field is
   * purely organisational: grouping, menus and landing pages.
   */
  parent?: Types.ObjectId | null;
  archivedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
};

const categorySchema = new Schema<CategoryDocument>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    slugHistory: { type: [String], default: [] },
    description: { type: String, required: true },
    image: { type: String, required: true },
    bannerImage: { type: String, default: "" },
    showOnHome: { type: Boolean, default: true, index: true },
    order: { type: Number, default: 0 },
    active: { type: Boolean, default: true, index: true },
    seoTitle: { type: String, default: "" },
    seoDescription: { type: String, default: "" },
    noindex: { type: Boolean, default: false },
    googleProductCategory: { type: String, default: "", trim: true },
    parent: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

categorySchema.index({ active: 1, order: 1 });
categorySchema.index({ parent: 1 });
categorySchema.index({ slugHistory: 1 });

// Next.js dev reuses compiled modules across hot reloads, so a Category model
// compiled before bannerImage (or parent) existed would silently drop the
// field on save. Recompile only that stale model so the document prototype
// knows the field.
const cachedCategory = models.Category as Model<CategoryDocument> | undefined;
if (
  process.env.NODE_ENV !== "production" &&
  cachedCategory &&
  (!cachedCategory.schema.path("bannerImage") || !cachedCategory.schema.path("parent"))
) {
  delete models.Category;
}

export const Category: Model<CategoryDocument> =
  models.Category || model<CategoryDocument>("Category", categorySchema);
