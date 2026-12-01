import { connection, NextResponse } from "next/server";
import { getAllCategories } from "@/lib/data";

export async function GET() {
  // Categories change from the admin, so resolve this route per request
  // instead of baking the list into the build. The data function itself
  // still uses the "categories" cache tag and is revalidated on save/delete.
  await connection();
  const categories = await getAllCategories();
  return NextResponse.json({ categories });
}
