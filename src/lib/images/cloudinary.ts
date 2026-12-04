/**
 * Deterministic Cloudinary URL builder used by the next/image loader.
 *
 * Product and category images live on Cloudinary as immutable, versioned URLs
 * (for example .../upload/v1796339762/solarhome/word-list/word-image19.webp).
 * This module rebuilds those URLs with the exact transformation a rendered
 * slot needs, so:
 *  - the same slot and width always produce the identical URL (browser cache,
 *    disk cache and back navigation reuse the response),
 *  - Cloudinary does the only transformation (no double processing through the
 *    Next.js optimizer),
 *  - local paths (/images/...) pass through untouched.
 */

const CLOUDINARY_HOST = "res.cloudinary.com";

export type CloudinaryTransform = {
  /** Rendered CSS width multiplied by the DPR step; capped like the old optimizer. */
  width: number;
  /** next/image quality (1-100); mapped onto Cloudinary's q_auto range. */
  quality?: number;
};

type ParsedCloudinaryUrl = {
  cloudName: string;
  version: string | null;
  publicId: string;
};

const CLOUDINARY_URL_PATTERN = new RegExp(
  `^https://${CLOUDINARY_HOST.replace(/\./g, "\\.")}/([^/]+)/image/upload/(.+)$`,
);

/**
 * Splits a stored Cloudinary delivery URL into its parts. Existing URLs carry
 * transformation segments (c_fill,w_480,...) and a version folder; both are
 * stripped so the URL can be rebuilt for a different width.
 */
export function parseCloudinaryUrl(src: string): ParsedCloudinaryUrl | null {
  const match = src.match(CLOUDINARY_URL_PATTERN);
  if (!match) return null;
  const cloudName = match[1];
  const rest = match[2];

  // Version folder: /v<digits>/<publicId>. Everything between "upload/" and
  // the version folder is the transformation chain to drop.
  const versionMatch = rest.match(/^(?:[^/]+\/)*?(v\d+)\/(.+)$/);
  if (versionMatch) {
    return { cloudName, version: versionMatch[1], publicId: versionMatch[2] };
  }
  return { cloudName, version: null, publicId: rest };
}

/** Builds the deterministic delivery URL for one slot and width. */
export function buildCloudinaryUrl(src: string, { width, quality = 75 }: CloudinaryTransform): string {
  if (!src.startsWith("https://")) return src;
  const parsed = parseCloudinaryUrl(src);
  if (!parsed) return src;

  const roundedWidth = Math.max(16, Math.round(width / 2) * 2);
  const segments = [
    "f_auto",
    "q_auto",
    `c_limit,w_${roundedWidth}`,
    "fl_progressive",
    "fl_lossy",
  ];
  void quality; // q_auto picks the quality for the connection; kept for API shape.
  const transform = segments.join(",");
  const version = parsed.version ? `/${parsed.version}` : "";
  return `https://${CLOUDINARY_HOST}/${parsed.cloudName}/image/upload/${transform}${version}/${parsed.publicId}`;
}

/**
 * next/image custom loader. Receives the stored src plus the width/quality the
 * <Image> component computed from deviceSizes/imageSizes and sizes. The
 * transformation is deterministic for a given width, so repeated visits and
 * back/forward navigations reuse the browser cache.
 */
export default function cloudinaryLoader({
  src,
  width,
  quality,
}: {
  src: string;
  width: number;
  quality?: number;
}): string {
  if (!src.startsWith("https://")) return src;
  return buildCloudinaryUrl(src, { width, quality });
}