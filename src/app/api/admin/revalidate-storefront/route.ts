import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { getAdminSession } from "@/lib/admin/auth";
import { can } from "@/lib/admin/permissions";

/**
 * Drops the storefront caches after catalogue changes made outside the admin
 * forms (bulk scripts, imports, stock syncs). Same tag set the admin save
 * actions use; `revalidateTag` rather than `updateTag` because this runs in a
 * route handler, not a Server Action.
 */
const STOREFRONT_TAGS = [
  "site-content",
  "homepage",
  "products",
  "categories",
  "settings",
  "campaigns",
  "coupons",
  "navigation",
  "footer",
  "pages",
  "reviews",
  "media",
] as const;

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
  }
  if (!can(session.role, "products:write")) {
    return NextResponse.json({ ok: false, error: "Permission denied." }, { status: 403 });
  }

  // Guard against cross-site calls that arrive without a form submission.
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host && new URL(origin).host !== host) {
    return NextResponse.json({ ok: false, error: "Invalid origin." }, { status: 403 });
  }

  for (const tag of STOREFRONT_TAGS) {
    revalidateTag(tag, "max");
  }
  revalidatePath("/");
  revalidatePath("/categories");
  revalidatePath("/search");

  return NextResponse.json({ ok: true, data: { revalidated: STOREFRONT_TAGS.length } });
}