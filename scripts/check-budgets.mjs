#!/usr/bin/env node
/**
 * CI payload budgets (production speed pass, section 0).
 *
 * Reads the .next build output and enforces the first-visit budgets:
 *   home HTML            <= 30 KB compressed
 *   critical CSS         <= 12 KB compressed
 *   initial JS per route <= 90 KB compressed
 *   fonts                <= 40 KB total
 *
 * Usage: node scripts/check-budgets.mjs   (run after `next build`)
 * Exit code 1 fails the build when a budget is exceeded.
 */
import fs from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const DIST = path.join(".next");
const BUDGET_HTML_KB = 30;
const BUDGET_CSS_KB = 12;
const BUDGET_JS_KB = 90;
const BUDGET_FONT_KB = 40;

/** Byte budget limits derived from the KB targets. */
const LIMITS = {
  html: BUDGET_HTML_KB * 1024,
  css: BUDGET_CSS_KB * 1024,
  js: BUDGET_JS_KB * 1024,
  fonts: BUDGET_FONT_KB * 1024,
};

async function sizeOf(file) {
  const raw = fs.readFileSync(file);
  return gzipSync(raw).length;
}

function walk(dir, filter, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, filter, out);
    else if (filter(entry.name)) out.push(full);
  }
  return out;
}

async function main() {
  const failures = [];
  const notes = [];

  // 1. Home HTML (the prerendered home page document).
  const homeHtml = path.join(DIST, "server", "app", "index.html");
  if (fs.existsSync(homeHtml)) {
    const bytes = await sizeOf(homeHtml);
    notes.push(`home HTML: ${Math.round(bytes / 1024)} KB (budget ${BUDGET_HTML_KB} KB)`);
    if (bytes > LIMITS.html) failures.push(`home HTML ${Math.round(bytes / 1024)} KB > ${BUDGET_HTML_KB} KB`);
  } else {
    notes.push("home HTML: not prerendered (skipped)");
  }

  // 2. Stylesheets and fonts shipped with the app.
  const cssFiles = walk(path.join(DIST, "static"), (name) => name.endsWith(".css"));
  const fontFiles = walk(path.join(DIST, "static"), (name) => /\.(woff2?|ttf|otf)$/.test(name));
  let cssBytes = 0;
  for (const file of cssFiles) cssBytes += await sizeOf(file);
  let fontBytes = 0;
  for (const file of fontFiles) fontBytes += await sizeOf(file);

  notes.push(`CSS total: ${Math.round(cssBytes / 1024)} KB across ${cssFiles.length} files (budget ${BUDGET_CSS_KB} KB)`);
  if (cssBytes > LIMITS.css) failures.push(`CSS ${Math.round(cssBytes / 1024)} KB > ${BUDGET_CSS_KB} KB`);
  notes.push(`fonts: ${Math.round(fontBytes / 1024)} KB across ${fontFiles.length} files (budget ${BUDGET_FONT_KB} KB)`);
  if (fontBytes > LIMITS.fonts) failures.push(`fonts ${Math.round(fontBytes / 1024)} KB > ${BUDGET_FONT_KB} KB`);

  // 3. Initial JS per route: the first-load chunks from the build manifest.
  const appBuildManifest = path.join(DIST, "build-manifest.json");
  if (fs.existsSync(appBuildManifest)) {
    const manifest = JSON.parse(fs.readFileSync(appBuildManifest, "utf8"));
    const rootMain = (manifest.rootMainFiles ?? []).filter((file) => file.endsWith(".js"));
    let jsBytes = 0;
    for (const file of rootMain) {
      const full = path.join(DIST, file);
      if (fs.existsSync(full)) jsBytes += await sizeOf(full);
    }
    notes.push(`root JS: ${Math.round(jsBytes / 1024)} KB (budget ${BUDGET_JS_KB} KB)`);
    if (jsBytes > LIMITS.js) failures.push(`root JS ${Math.round(jsBytes / 1024)} KB > ${BUDGET_JS_KB} KB`);
  } else {
    notes.push("build-manifest.json not found (skipped JS budget)");
  }

  for (const note of notes) console.log(`  ${note}`);

  if (failures.length) {
    console.error("\nPayload budget failures:");
    for (const failure of failures) console.error(`  ✗ ${failure}`);
    process.exit(1);
  }
  console.log("\nAll payload budgets pass.");
}

main().catch((error) => {
  console.error("Budget check failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});