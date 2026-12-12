import { describe, expect, it } from "vitest";
import { ASSIGNABLE_ADMIN_ROLES, ROLE_LABELS, can, isAdminRole } from "@/lib/admin/permissions";
import { ADMIN_NAV, canSeeSide } from "@/lib/admin/nav";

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

  it("developer is the super admin with full access", () => {
    const full = [
      "products:read",
      "products:write",
      "orders:read",
      "orders:write",
      "inventory:write",
      "shipping:write",
      "contact:write",
      "campaigns:write",
      "users:write",
      "settings:write",
    ];
    for (const permission of full) {
      expect(can("developer", permission as never)).toBe(true);
    }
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
    // The developer is the super admin: both halves.
    expect(canSeeSide("developer", "shop")).toBe(true);
    expect(canSeeSide("developer", "developer")).toBe(true);
    expect(canSeeSide("shop_admin", "shop")).toBe(true);
    expect(canSeeSide("shop_admin", "developer")).toBe(false);
    expect(canSeeSide("photographer", "shop")).toBe(true);
    expect(canSeeSide("photographer", "developer")).toBe(false);
  });

  it("keeps the shop half to the ten day-to-day links", () => {
    const shopItems = ADMIN_NAV.filter((group) => group.side === "shop").flatMap((group) => group.items);
    expect(shopItems).toHaveLength(10);
    const hrefs = shopItems.map((item) => item.href);
    expect(hrefs).toEqual([
      "/admin",
      "/admin/reports",
      "/admin/orders",
      "/admin/customers",
      "/admin/products",
      "/admin/categories",
      "/admin/inventory",
      "/admin/reviews",
      "/admin/discounts/campaigns",
      "/admin/discounts/coupons",
    ]);
    // Nothing settings-, SEO- or design-shaped belongs on the shop half.
    expect(hrefs.some((href) => href.startsWith("/admin/settings"))).toBe(false);
    expect(hrefs.some((href) => href.startsWith("/admin/storefront"))).toBe(false);
    expect(hrefs).not.toContain("/admin/users");
    expect(hrefs).not.toContain("/admin/audit");
  });

  it("keeps every role able to read the dashboard", () => {
    for (const role of ["owner", "developer", "shop_admin"] as const) {
      expect(can(role, "dashboard:read")).toBe(true);
    }
  });
});