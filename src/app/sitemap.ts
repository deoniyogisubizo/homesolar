import type { MetadataRoute } from "next";
import { getSitemapEntries } from "@/lib/data";
import {
  buildSitemapEntries,
  sitemapChunk,
  sitemapChunkCount,
  toMetadataRoute,
} from "@/lib/seo/sitemap";
import { getSiteUrl } from "@/lib/site";

export async function generateSitemaps() {
  const source = await getSitemapEntries();
  const total = buildSitemapEntries(source, getSiteUrl()).length;
  return Array.from({ length: sitemapChunkCount(total) }, (_, id) => ({ id }));
}

export default async function sitemap({ id }: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const source = await getSitemapEntries();
  const entries = buildSitemapEntries(source, getSiteUrl());
  const chunkId = Number.parseInt(await id, 10);
  return toMetadataRoute(sitemapChunk(entries, Number.isFinite(chunkId) ? chunkId : 0));
}