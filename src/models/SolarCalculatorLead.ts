import { Schema, model, models, type Model, type Types } from "mongoose";

export type SolarCalculatorLeadDocument = {
  sessionId: string;
  customerId?: Types.ObjectId | null;
  input: {
    appliances: Array<{ applianceId: Types.ObjectId; quantity: number; dailyHours?: number }>;
    roofAreaSqm?: number | null;
    roofOrientation?: string | null;
    backupHours: number;
    tariffPerKwh: number;
    targetMonthlyBill?: number | null;
  };
  result: {
    dailyConsumptionKwh: number;
    recommendedSystemKw: number;
    panelCount: number;
    batteryCapacityKwh: number;
    inverterSizeKw: number;
    estimatedCost: number;
    budgetTier: "starter" | "standard" | "premium";
    recommendedProducts: Array<{
      productId: Types.ObjectId;
      variantSku: string;
      quantity: number;
      role: "panel" | "inverter" | "battery" | "accessory";
    }>;
    tariffSavingsMonthly?: number | null;
    paybackMonths?: number | null;
  };
  shareToken?: string | null;
  shareExpiresAt?: Date | null;
  status: "draft" | "submitted" | "contacted" | "quoted";
  consentGiven: boolean;
  whatsappOptIn: boolean;
  createdAt?: Date;
  updatedAt?: Date;
};

const leadSchema = new Schema<SolarCalculatorLeadDocument>(
  {
    sessionId: { type: String, required: true, trim: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", default: null, index: true },
    input: { type: Schema.Types.Mixed, required: true },
    result: { type: Schema.Types.Mixed, required: true },
    shareToken: { type: String, default: null, unique: true, sparse: true },
    shareExpiresAt: { type: Date, default: null, index: true },
    status: { type: String, enum: ["draft", "submitted", "contacted", "quoted"], default: "draft", index: true },
    consentGiven: { type: Boolean, required: true, default: false },
    whatsappOptIn: { type: Boolean, default: false },
  },
  { timestamps: true },
);

leadSchema.index({ sessionId: 1, createdAt: -1 });
leadSchema.index({ shareToken: 1 });
leadSchema.index({ shareExpiresAt: 1 }, { expireAfterSeconds: 0 });

export const SolarCalculatorLead: Model<SolarCalculatorLeadDocument> =
  models.SolarCalculatorLead || model<SolarCalculatorLeadDocument>("SolarCalculatorLead", leadSchema);