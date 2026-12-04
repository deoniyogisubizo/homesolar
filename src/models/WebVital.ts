import { Schema, model, models, type Model } from "mongoose";

export type WebVitalName = "LCP" | "INP" | "CLS" | "TTFB" | "FCP";

export type WebVitalDocument = {
  name: WebVitalName;
  /** Metric value in milliseconds (CLS is unitless but stored the same way). */
  value: number;
  rating: "good" | "needs-improvement" | "poor";
  /** Router pathname the metric was measured on (no query string). */
  route: string;
  navigationType: string;
  /** "low" | "mid" | "high" derived on the client. */
  deviceClass: string;
  effectiveType: string;
  saveData: boolean;
  /** Monotonic id from web-vitals so deltas can be de-duplicated. */
  metricId: string;
  createdAt?: Date;
  updatedAt?: Date;
};

const webVitalSchema = new Schema<WebVitalDocument>(
  {
    name: { type: String, enum: ["LCP", "INP", "CLS", "TTFB", "FCP"], required: true, index: true },
    value: { type: Number, required: true },
    rating: { type: String, enum: ["good", "needs-improvement", "poor"], default: "good" },
    route: { type: String, required: true, index: true },
    navigationType: { type: String, default: "navigate" },
    deviceClass: { type: String, default: "unknown" },
    effectiveType: { type: String, default: "unknown" },
    saveData: { type: Boolean, default: false },
    metricId: { type: String, default: "" },
  },
  { timestamps: true },
);

// Real-user monitoring keeps 60 days of samples.
webVitalSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });
webVitalSchema.index({ route: 1, name: 1, createdAt: -1 });

export const WebVital: Model<WebVitalDocument> =
  models.WebVital || model<WebVitalDocument>("WebVital", webVitalSchema);