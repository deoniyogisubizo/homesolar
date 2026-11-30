import { Schema, model, models, type Model } from "mongoose";

export type ApplianceDocument = {
  name: string;
  slug: string;
  powerWatts: number;
  dailyHours: number;
  category: string;
  icon: string;
  sortOrder: number;
  active: boolean;
  createdAt?: Date;
  updatedAt?: Date;
};

const applianceSchema = new Schema<ApplianceDocument>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true },
    powerWatts: { type: Number, required: true, min: 1 },
    dailyHours: { type: Number, required: true, min: 0.1, max: 24 },
    category: { type: String, required: true, trim: true },
    icon: { type: String, default: "zap" },
    sortOrder: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

applianceSchema.index({ active: 1, sortOrder: 1 });

export const Appliance: Model<ApplianceDocument> =
  models.Appliance || model<ApplianceDocument>("Appliance", applianceSchema);