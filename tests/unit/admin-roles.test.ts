import { describe, expect, it } from "vitest";
import { ASSIGNABLE_ADMIN_ROLES, ROLE_LABELS, can, isAdminRole } from "@/lib/admin/permissions";
import { canSeeSide } from "@/lib/admin/nav";

describe("split admin roles", () => {
  it("keeps legacy roles readable for sign-in", () => {
    for (const role of ["owner", "admin", "editor", "support"]) {
      expect(isAdminRole(role)).toBe(true);
    }
    expect(isAdminRole("developer")).toBe(true);
    expect(isAdminRole("shop_admin")).toBe(true);
    expect(isAdminRole("photographer")).toBe(true);
  });

  it("the photographer account only reaches the inventory portal", () => {
    expect(can("photographer", "inventory:read")).toBe(true);
    expect(can("photographer", "inventory:write")).toBe(true);
    expect(can("photographer", "dashboard:read")).toBe(true);

    const denied = [
      "products:read",
      "products:write",
      "categories:read",
      "orders:read",
      "customers:read",
      "reviews:read",
      "campaigns:read",
      "coupons:read",
      "media:read",
      "reports:read",
      "homepage:read",
      "settings:read",
      "settings:write",
      "contact:read",
      "shipping:read",
      "seo:read",
      "users:read",
      "users:write",
      "audit:read",
      "smtp:read",
    ];
    for (const permission of denied) {
      expect(can("photographer", permission as never)).toBe(false);
    }
  });

  it("offers exactly the three assignable roles with labels", () => {
    expect(ASSIGNABLE_ADMIN_ROLES).toEqual(["owner", "developer", "shop_admin"]);
    expect(ROLE_LABELS.developer).toBe("Developer");
    expect(ROLE_LABELS.shop_admin).toBe("Shop Admin");
  });

  it("developer owns layout, SEO, performance, email, users and audit", () => {
    const owned = [
      "homepage:write",
      "navigation:write",
      "footer:write",
      "pages:write",
      "media:write",
      "settings:write",
      "notifications:write",
      "smtp:write",
      "seo:write",
      "users:write",
      "audit:read",
    ];
    for (const permission of owned) {
      expect(can("developer", permission as never)).toBe(true);
    }
  });

  it("developer only reads the shop's catalogue and never writes it", () => {
    expect(can("developer", "products:read")).toBe(true);
    expect(can("developer", "products:write")).toBe(false);
    expect(can("developer", "orders:read")).toBe(true);
    expect(can("developer", "orders:write")).toBe(false);
    expect(can("developer", "inventory:write")).toBe(false);
    expect(can("developer", "shipping:write")).toBe(false);
    expect(can("developer", "contact:write")).toBe(false);
    expect(can("developer", "campaigns:write")).toBe(false);
  });

  it("shop admin runs products, stock, orders, customers and shop settings", () => {
    const owned = [
      "products:write",
      "categories:write",
      "inventory:write",
      "orders:write",
      "customers:write",
      "reviews:write",
      "campaigns:write",
      "coupons:write",
      "shipping:write",
      "contact:write",
      "media:write",
      "reports:read",
    ];
    for (const permission of owned) {
      expect(can("shop_admin", permission as never)).toBe(true);
    }
  });

  it("shop admin never reaches layout, SEO, performance or system settings", () => {
    const denied = [
      "homepage:read",
      "homepage:write",
      "navigation:write",
      "footer:write",
      "pages:write",
      "settings:read",
      "settings:write",
      "notifications:write",
      "smtp:read",
      "seo:read",
      "seo:write",
      "users:read",
      "users:write",
      "audit:read",
    ];
    for (const permission of denied) {
      expect(can("shop_admin", permission as never)).toBe(false);
    }
  });

  it("shows each role only its half of the sidebar", () => {
    expect(canSeeSide("owner", "shop")).toBe(true);
    expect(canSeeSide("owner", "developer")).toBe(true);
    expect(canSeeSide("developer", "shop")).toBe(false);
    expect(canSeeSide("developer", "developer")).toBe(true);
    expect(canSeeSide("shop_admin", "shop")).toBe(true);
    expect(canSeeSide("shop_admin", "developer")).toBe(false);
    expect(canSeeSide("photographer", "shop")).toBe(true);
    expect(canSeeSide("photographer", "developer")).toBe(false);
  });

  it("keeps every role able to read the dashboard", () => {
    for (const role of ["owner", "developer", "shop_admin"] as const) {
      expect(can(role, "dashboard:read")).toBe(true);
    }
  });
});