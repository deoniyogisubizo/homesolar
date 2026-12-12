import type { AdminRole, Permission } from "@/lib/admin/permissions";

export type AdminNavItem = {
  label: string;
  href: string;
  icon: string;
  permission: Permission;
  exact?: boolean;
};

export type AdminSide = "shop" | "developer";

export const SIDE_LABELS: Record<AdminSide, string> = {
  shop: "Shop Management",
  developer: "Developer & System",
};

export type AdminNavGroup = {
  label: string;
  /** Which half of the admin panel this group belongs to. */
  side: AdminSide;
  items: AdminNavItem[];
};

const SIDE_ACCESS: Record<AdminRole, Array<AdminSide | "both">> = {
  owner: ["both"],
  // The developer is the super admin: they see both halves and hold every
  // permission, including writing the catalogue the shop side owns.
  developer: ["both"],
  shop_admin: ["shop"],
  photographer: ["shop"],
  // Legacy accounts keep seeing both halves, filtered further by permission.
  admin: ["both"],
  editor: ["both"],
  support: ["shop"],
};

/** True when a role is allowed to see the given half of the sidebar. */
export function canSeeSide(role: AdminRole, side: AdminSide): boolean {
  const access = SIDE_ACCESS[role];
  return access.includes("both") || access.includes(side);
}

/**
 * The shop half is deliberately short: the ten links a shopkeeper touches every
 * day. Everything else — storefront design, every settings page, SEO,
 * performance, users and the audit log — lives on the developer half, which the
 * developer (super admin) and the owner see.
 */
export const ADMIN_NAV: AdminNavGroup[] = [
  // ---------------------------------------------------------------- shopkeeper
  {
    side: "shop",
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/admin", icon: "gauge", permission: "dashboard:read", exact: true },
      { label: "Reports", href: "/admin/reports", icon: "bar-chart", permission: "reports:read" },
    ],
  },
  {
    side: "shop",
    label: "Sales",
    items: [
      { label: "Orders", href: "/admin/orders", icon: "receipt", permission: "orders:read" },
      { label: "Customers", href: "/admin/customers", icon: "users", permission: "customers:read" },
    ],
  },
  {
    side: "shop",
    label: "Catalog",
    items: [
      { label: "Products", href: "/admin/products", icon: "package", permission: "products:read" },
      { label: "Categories", href: "/admin/categories", icon: "layers", permission: "categories:read" },
      { label: "Inventory", href: "/admin/inventory", icon: "boxes", permission: "inventory:read" },
      { label: "Reviews", href: "/admin/reviews", icon: "star", permission: "reviews:read" },
    ],
  },
  {
    side: "shop",
    label: "Promotions",
    items: [
      { label: "Campaigns", href: "/admin/discounts/campaigns", icon: "megaphone", permission: "campaigns:read" },
      { label: "Coupons", href: "/admin/discounts/coupons", icon: "tag", permission: "coupons:read" },
    ],
  },
  // ----------------------------------------------------------------- developer
  {
    side: "developer",
    label: "Storefront design",
    items: [
      { label: "Homepage", href: "/admin/storefront/homepage", icon: "layout", permission: "homepage:read" },
      { label: "Navigation", href: "/admin/storefront/navigation", icon: "menu", permission: "navigation:read" },
      { label: "Footer", href: "/admin/storefront/footer", icon: "panel-bottom", permission: "footer:read" },
      { label: "Pages", href: "/admin/storefront/pages", icon: "file-text", permission: "pages:read" },
      { label: "Media library", href: "/admin/media", icon: "image", permission: "media:read" },
    ],
  },
  {
    side: "developer",
    label: "Shop settings",
    items: [
      { label: "Contact and social", href: "/admin/settings/contact", icon: "phone", permission: "contact:read" },
      {
        label: "Checkout and WhatsApp",
        href: "/admin/settings/whatsapp",
        icon: "message-square",
        permission: "contact:read",
      },
      {
        label: "Shipping and payments",
        href: "/admin/settings/shipping",
        icon: "truck",
        permission: "shipping:read",
      },
    ],
  },
  {
    side: "developer",
    label: "System settings",
    items: [
      { label: "General", href: "/admin/settings/general", icon: "settings", permission: "settings:read" },
      {
        label: "Invoices and delivery",
        href: "/admin/settings/invoices",
        icon: "file-text",
        permission: "settings:read",
      },
      {
        label: "Personalization and tools",
        href: "/admin/settings/personalization",
        icon: "layout",
        permission: "settings:read",
      },
      {
        label: "Notifications",
        href: "/admin/settings/notifications",
        icon: "bell",
        permission: "notifications:read",
      },
      { label: "Email", href: "/admin/settings/email", icon: "at-sign", permission: "smtp:read" },
    ],
  },
  {
    side: "developer",
    label: "SEO and performance",
    items: [
      { label: "SEO", href: "/admin/settings/seo", icon: "search", permission: "seo:read" },
      { label: "SEO Health", href: "/admin/seo-health", icon: "gauge", permission: "seo:read" },
      { label: "Performance", href: "/admin/performance", icon: "activity", permission: "dashboard:read" },
    ],
  },
  {
    side: "developer",
    label: "Access",
    items: [
      { label: "Users and roles", href: "/admin/users", icon: "shield", permission: "users:read" },
      { label: "Audit log", href: "/admin/audit", icon: "history", permission: "audit:read" },
    ],
  },
];