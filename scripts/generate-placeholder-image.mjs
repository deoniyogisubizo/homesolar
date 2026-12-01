#!/usr/bin/env node
/**
 * Generates the neutral product placeholder used by the catalogue import.
 *
 * Products that arrive from the intake Excel without a photo are stored with
 * "/images/products/component-placeholder.jpg". The storefront renders that
 * path directly, so the asset has to exist or every such product shows a
 * broken image.
 *
 * Usage: node scripts/generate-placeholder-image.mjs
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const OUT_FILE = path.join("public", "images", "products", "component-placeholder.jpg");
const SIZE = 1200;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
  <rect width="${SIZE}" height="${SIZE}" fill="#f3f6fa"/>
  <rect x="40" y="40" width="${SIZE - 80}" height="${SIZE - 80}" fill="none" stroke="#e9edf3" stroke-width="4" rx="24"/>
  <g transform="translate(${SIZE / 2 - 150} ${SIZE / 2 - 210})" fill="none" stroke="#0069bb" stroke-width="18" stroke-linejoin="round">
    <rect x="0" y="0" width="300" height="200" rx="10" fill="#daebfd"/>
    <path d="M100 0v200M200 0v200M0 66h300M0 133h300"/>
  </g>
  <text x="${SIZE / 2}" y="${SIZE / 2 + 90}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="52" font-weight="700" fill="#01264e">Product image</text>
  <text x="${SIZE / 2}" y="${SIZE / 2 + 150}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="38" fill="#5b6b80">coming soon</text>
</svg>`;

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });

await sharp(Buffer.from(svg))
  .flatten({ background: "#f3f6fa" })
  .jpeg({ quality: 88, progressive: true })
  .toFile(OUT_FILE);

console.log(`Wrote ${OUT_FILE}`);
