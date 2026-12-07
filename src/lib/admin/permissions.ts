/**
 * Roles are split by responsibility, not by seniority:
 *
 * - owner: everything, including account management.
 * - developer: structural/technical work — homepage and section arrangement,
 *   media, SEO, performance, system email, invoices, notifications, users, audit.
 * - shop_admin (shopkeeper): running the shop — products, stock, orders,
 *   customers, promotions, reviews, reports and the customer-facing settings
 *   (contact details, checkout/WhatsApp, shipping and payment).
 * - photographer: the inventory portal only — browsing inventory and capturing
 *   product photos. Nothing else in the admin panel is reachable.
 *
 * The legacy roles (admin, editor, support) stay readable so accounts created
 * before the split keep signing in with the permissions they had.
 */
export const ADMIN_ROLES = ["owner", "developer", "shop_admin", "admin", "editor", "support", "photographer"] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

/** Roles that can be assigned when inviting or editing an account. */
export const ASSIGNABLE_ADMIN_ROLES = ["owner", "developer", "shop_admin"] as const;
export type AssignableAdminRole = (typeof ASSIGNABLE_ADMIN_ROLES)[number];

export const ROLE_LABELS: Record<AdminRole, string> = {
  owner: "Owner",
  developer: "Developer",
  shop_admin: "Shop Admin",
  photographer: "Inventory Photographer",
  admin: "Administrator",
  editor: "Editor",
  support: "Support",
};

export const ROLE_DESCRIPTIONS: Record<AssignableAdminRole, string> = {
  owner: "Full access, including user accounts and roles.",
  developer: "Homepage and section layout, media, SEO, performance, email, users, audit log.",
  shop_admin: "Products, inventory, orders, customers, discounts, reviews, reports, shop settings.",
};

export const PERMISSIONS = [
  "dashboard:read",
  "orders:read",
  "orders:write",
  "customers:read",
  "customers:write",
  "products:read",
  "products:write",
  "categories:read",
  "categories:write",
  "inventory:read",
  "inventory:write",
  "reviews:read",
  "reviews:write",
  "campaigns:read",
  "campaigns:write",
  "coupons:read",
  "coupons:write",
  "homepage:read",
  "homepage:write",
  "navigation:read",
  "navigation:write",
  "footer:read",
  "footer:write",
  "pages:read",
  "pages:write",
  "media:read",
  "media:write",
  "newsletter:read",
  "newsletter:write",
  "emails:read",
  "emails:write",
  "messages:read",
  "messages:write",
  "reports:read",
  "settings:read",
  "settings:write",
  "contact:read",
  "contact:write",
  "notifications:read",
  "notifications:write",
  "shipping:read",
  "shipping:write",
  "smtp:read",
  "smtp:write",
  "seo:read",
  "seo:write",
  "users:read",
  "users:write",
  "audit:read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ALL: Permission[] = [...PERMISSIONS];

/**
 * The developer keeps the catalogue read-only (to check what the shop sells)
 * but never edits products, stock or orders — that is the shopkeeper's job.
 */
const DEVELOPER_ALLOWED: Permission[] = [
  "dashboard:read",
  // Read-only visibility, so the developer can debug what the shop sells.
  "orders:read",
  "customers:read",
  "products:read",
  "categories:read",
  "inventory:read",
  "reviews:read",
  "campaigns:read",
  "coupons:read",
  // Layout and design of the storefront.
  "homepage:read",
  "homepage:write",
  "navigation:read",
  "navigation:write",
  "footer:read",
  "footer:write",
  "pages:read",
  "pages:write",
  "media:read",
  "media:write",
  "newsletter:read",
  "newsletter:write",
  "emails:read",
  "emails:write",
  "messages:read",
  "messages:write",
  "reports:read",
  // Technical configuration.
  "settings:read",
  "settings:write",
  "notifications:read",
  "notifications:write",
  "smtp:read",
  "smtp:write",
  "seo:read",
  "seo:write",
  "users:read",
  "users:write",
  "audit:read",
];

/** Everything the shopkeeper needs to run the shop day to day. */
const SHOP_ADMIN_ALLOWED: Permission[] = [
  "dashboard:read",
  "orders:read",
  "orders:write",
  "customers:read",
  "customers:write",
  "products:read",
  "products:write",
  "categories:read",
  "categories:write",
  "inventory:read",
  "inventory:write",
  "reviews:read",
  "reviews:write",
  "campaigns:read",
  "campaigns:write",
  "coupons:read",
  "coupons:write",
  "messages:read",
  "messages:write",
  "reports:read",
  // Customer-facing shop settings.
  "contact:read",
  "contact:write",
  "shipping:read",
  "shipping:write",
  // Uploading product photos.
  "media:read",
  "media:write",
  "newsletter:read",
  "newsletter:write",
];

/**
 * The photographer only ever touches inventory: they open the inventory
 * portal, see the products and their photos, and capture new product images
 * straight to Cloudinary. No products, orders, customers or settings access.
 */
const PHOTOGRAPHER_ALLOWED: Permission[] = [
  // Dashboard, for the one-click shortcut into the inventory portal.
  "dashboard:read",
  "inventory:read",
  "inventory:write",
];

const ADMIN_DENIED: Permission[] = [
  "users:read",
  "users:write",
  "smtp:read",
  "smtp:write",
];

const EDITOR_ALLOWED: Permission[] = [
  "dashboard:read",
  "products:read",
  "products:write",
  "categories:read",
  "categories:write",
  "inventory:read",
  "inventory:write",
  "reviews:read",
  "reviews:write",
  "campaigns:read",
  "campaigns:write",
  "coupons:read",
  "coupons:write",
  "homepage:read",
  "homepage:write",
  "navigation:read",
  "navigation:write",
  "footer:read",
  "footer:write",
  "pages:read",
  "pages:write",
  "media:read",
  "media:write",
  "reports:read",
  "settings:read",
  "contact:read",
  "notifications:read",
  "shipping:read",
  "seo:read",
  "seo:write",
];

const SUPPORT_ALLOWED: Permission[] = [
  "dashboard:read",
  "orders:read",
  "orders:write",
  "customers:read",
  "customers:write",
  "messages:read",
  "messages:write",
  "reviews:read",
  "reviews:write",
  "products:read",
  "categories:read",
  "inventory:read",
  "campaigns:read",
  "coupons:read",
  "homepage:read",
  "navigation:read",
  "footer:read",
  "pages:read",
  "media:read",
  "newsletter:read",
  "emails:read",
  "reports:read",
  "settings:read",
  "contact:read",
  "notifications:read",
  "shipping:read",
  "seo:read",
];

const MATRIX: Record<AdminRole, Permission[]> = {
  owner: ALL,
  developer: DEVELOPER_ALLOWED,
  shop_admin: SHOP_ADMIN_ALLOWED,
  admin: ALL.filter((permission) => !ADMIN_DENIED.includes(permission)),
  editor: EDITOR_ALLOWED,
  support: SUPPORT_ALLOWED,
  photographer: PHOTOGRAPHER_ALLOWED,
};

export function permissionsFor(role: AdminRole): Permission[] {
  return MATRIX[role];
}

export function can(role: AdminRole, permission: Permission): boolean {
  return MATRIX[role].includes(permission);
}

export function isAdminRole(value: string): value is AdminRole {
  return (ADMIN_ROLES as readonly string[]).includes(value);
}

export function isAssignableAdminRole(value: string): value is AssignableAdminRole {
  return (ASSIGNABLE_ADMIN_ROLES as readonly string[]).includes(value);
}