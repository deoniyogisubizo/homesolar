import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/admin/settings-defaults";
import {
  evaluateCoupon,
  normalizeCouponCode,
  couponStatus,
  eligibleSubtotal,
  lineTotal,
  type CouponRules,
} from "@/lib/coupons";
import { personalizationSettingsSchema } from "@/schemas/settings";

function makeCoupon(overrides: Partial<CouponRules> = {}): CouponRules {
  return {
    code: "SAVE10",
    type: "percent",
    value: 10,
    minSubtotal: 0,
    perCustomerLimit: 1,
    usageCount: 0,
    scope: "all",
    productIds: [],
    categoryIds: [],
    status: "active",
    ...overrides,
  };
}

describe("coupon evaluation", () => {
  it("normalizes code case", () => {
    expect(normalizeCouponCode("save10")).toBe("SAVE10");
    expect(normalizeCouponCode(" save10 ")).toBe("SAVE10");
  });

  it("applies a percent coupon to eligible subtotal", () => {
    const result = evaluateCoupon(
      makeCoupon({ type: "percent", value: 10 }),
      [{ productId: "a", unitPrice: 199.99, quantity: 2 }],
      399.98,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.discount).toBe(40);
    }
  });

  it("applies a fixed coupon capped at eligible subtotal", () => {
    const result = evaluateCoupon(
      makeCoupon({ type: "fixed", value: 50 }),
      [{ productId: "a", unitPrice: 30, quantity: 1 }],
      30,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.discount).toBe(30);
    }
  });

  it("respects maxDiscount", () => {
    const result = evaluateCoupon(
      makeCoupon({ type: "percent", value: 50, maxDiscount: 25 }),
      [{ productId: "a", unitPrice: 100, quantity: 1 }],
      100,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.discount).toBe(25);
    }
  });

  it("rejects when below minSubtotal", () => {
    const result = evaluateCoupon(
      makeCoupon({ minSubtotal: 100 }),
      [{ productId: "a", unitPrice: 50, quantity: 1 }],
      50,
    );
    expect(result.ok).toBe(false);
  });

  it("rejects exhausted coupons", () => {
    const result = evaluateCoupon(
      makeCoupon({ usageLimit: 1, usageCount: 1 }),
      [{ productId: "a", unitPrice: 50, quantity: 1 }],
      50,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/limit/i);
    }
  });

  it("rejects expired coupons", () => {
    const result = evaluateCoupon(
      makeCoupon({ endsAt: new Date(Date.now() - 86400000) }),
      [{ productId: "a", unitPrice: 50, quantity: 1 }],
      50,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/expired/i);
    }
  });

  it("rejects per-customer exhausted coupons", () => {
    const result = evaluateCoupon(
      makeCoupon({ perCustomerLimit: 1 }),
      [{ productId: "a", unitPrice: 50, quantity: 1 }],
      50,
      { customerUsageCount: 1 },
    );
    expect(result.ok).toBe(false);
  });

  it("computes line total and eligible subtotal", () => {
    expect(lineTotal({ productId: "a", unitPrice: 0.29, quantity: 3 })).toBe(0.87);
    expect(
      eligibleSubtotal({ scope: "products", productIds: ["a"], categoryIds: [] }, [
        { productId: "a", unitPrice: 10, quantity: 2 },
        { productId: "b", unitPrice: 10, quantity: 2 },
      ]),
    ).toBe(20);
  });

  it("handles free shipping coupons", () => {
    const result = evaluateCoupon(
      makeCoupon({ type: "free_shipping" }),
      [{ productId: "a", unitPrice: 50, quantity: 1 }],
      50,
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.discount).toBe(0);
      expect(result.freeShipping).toBe(true);
    }
  });

  it("reports status correctly", () => {
    expect(couponStatus(makeCoupon({ status: "paused" }))).toBe("paused");
    expect(couponStatus(makeCoupon({ status: "archived" }))).toBe("archived");
    expect(couponStatus(makeCoupon({ status: "active" }))).toBe("active");
  });
});

describe("personalization settings schema", () => {
  it("accepts valid defaults", () => {
    const result = personalizationSettingsSchema.safeParse(DEFAULT_SETTINGS.personalization);
    expect(result.success).toBe(true);
  });

  it("rejects out-of-bounds values", () => {
    const result = personalizationSettingsSchema.safeParse({
      ...DEFAULT_SETTINGS.personalization,
      smartFeed: { ...DEFAULT_SETTINGS.personalization.smartFeed, limit: 999 },
    });
    expect(result.success).toBe(false);
  });

  it("defaults everything off for master toggle", () => {
    expect(DEFAULT_SETTINGS.personalization.enabled).toBe(false);
  });
});