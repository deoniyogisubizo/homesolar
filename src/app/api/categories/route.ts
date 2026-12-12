import { connection, NextResponse } from "next/server";
import { getAllCategories } from "@/lib/data";
import { filterNavCategories } from "@/lib/catalog/nav-visibility";

export async function GET() {
  // Categories change from the admin, so resolve this route per request
  // instead of baking the list into the build. The data function itself
  // still uses the "categories" cache tag and is revalidated on save/delete.
  await connection();
  const categories = await getAllCategories();
  // The homepage category shelf rotates through the navigation menu's list,
  // so navigation-hidden leaves stay out of the rotation too.
  return NextResponse.json({ categories: filterNavCategories(categories) });
}
