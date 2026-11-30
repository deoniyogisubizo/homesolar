/**
 * Builds generated-images/manifest.json from the intake Excel.
 * Each entry describes the HD product photo to generate (white background,
 * centered, HD) so the image matches the product name, model number and specs.
 *
 * Usage: node scripts/build-image-manifest.mjs
 */
import XLSX from "xlsx";
import fs from "node:fs";
import path from "node:path";

const EXCEL_PATH = "dataset/SHS_Website_Catalog_Images_Voltage_TemperatureFINAL.xlsx";
const OUT_DIR = "generated-images";
const OUT_FILE = path.join(OUT_DIR, "manifest.json");

// ---------------------------------------------------------------------------
// Package / form-factor knowledge per known part number (best effort).
// ---------------------------------------------------------------------------
const PART_PACKAGES = {
  // Audio power ICs with staggered SIP heatsink packages
  TDA7294: "15-pin multiwatt vertical power package, black heatsink body with cooling fins, metal mounting hole and 15 staggered pins",
  TDA8510: "staggered single-in-line power package with black heatsink fins and metal tab",
  TA8262H: "staggered single-in-line power package with black heatsink fins and metal tab",
  TA8205: "staggered single-in-line power package with black heatsink fins and metal tab",
  TA8217: "staggered single-in-line power package with black heatsink fins and metal tab",
  TA8227: "staggered single-in-line power package with black heatsink fins and metal tab",
  TDA2030: "TO-220 5-pin package, black body with metal tab and mounting hole",
  TDA2050: "TO-220 5-pin package, black body with metal tab and mounting hole",
  LM1875: "TO-220 5-pin package, black body with metal tab and mounting hole",
  TDA2003: "5-pin staggered power package, black body with metal tab",
  "JRC4558": "classic DIP-8 dual in-line integrated circuit, black plastic body, two rows of four gold pins",
  "JRC4560": "classic DIP-8 dual in-line integrated circuit, black plastic body, two rows of four gold pins",
  "JRC4580": "classic DIP-8 dual in-line integrated circuit, black plastic body, two rows of four gold pins",
  "JRC4560M": "classic DIP-8 dual in-line integrated circuit, black plastic body, two rows of four gold pins",
  TDA2822: "small DIP-8 dual in-line integrated circuit, black plastic body",
  "8002A": "small DIP-8 dual in-line integrated circuit, black plastic body",
  TEA2025: "DIP-16 dual in-line integrated circuit, black plastic body",
  KA2206B: "small DIP-8 dual in-line integrated circuit, black plastic body",
  BA5417: "small DIP-8 dual in-line integrated circuit, black plastic body",
  CD4047: "DIP-14 dual in-line CMOS logic integrated circuit, black plastic body",
  CD4071: "DIP-14 dual in-line CMOS logic integrated circuit, black plastic body",
  "24C04": "DIP-8 EEPROM memory integrated circuit, black plastic body with small label window",
  "24C08": "DIP-8 EEPROM memory integrated circuit, black plastic body with small label window",
  TDA8272: "small flat integrated circuit in slim SOP package",
  // Transistors
  J111: "small TO-92 transistor package, black plastic half-cylinder body with flat face and three leads",
  J112: "small TO-92 transistor package, black plastic half-cylinder body with flat face and three leads",
  A2222: "small TO-92 transistor package, black plastic half-cylinder body with flat face and three leads",
  BD139: "TO-126 transistor package, black plastic body with metal tab and three leads",
  // MOSFETs & IGBTs
  IRFP064N: "large TO-247 power package, black body with big metal tab, mounting hole and three thick leads",
  "23N50": "large TO-247 power package, black body with big metal tab, mounting hole and three thick leads",
  "47N60C3": "large TO-247 power package, black body with big metal tab, mounting hole and three thick leads",
  K3878: "large TO-3P power package, black body with big metal tab, mounting hole and three thick leads",
  K3687: "large TO-3P power package, black body with big metal tab, mounting hole and three thick leads",
  "18N120BND": "large TO-247 IGBT power package, black body with big metal tab, mounting hole and three thick leads",
  FGH40N60: "large TO-247 IGBT power package, black body with big metal tab, mounting hole and three thick leads",
  G60T60: "large TO-247 IGBT power package, black body with big metal tab, mounting hole and three thick leads",
  // Rectifiers
  MUR3060PT: "TO-247 rectifier diode package, black body with metal tab, mounting hole and three leads",
  MUR4060PT: "TO-247 rectifier diode package, black body with metal tab, mounting hole and three leads",
  "10A10": "TO-220 rectifier diode package, black body with metal tab and two leads",
  "1N5408": "axial-lead rectifier diode, black epoxy body with silver cathode band and two long axial leads",
};

// Power (large) transistor models render as TO-220 with metal tab
const TO220_TRANSISTORS = new Set([
  "TIP41", "TIP42", "MJE2955T", "MJE3055T", "A940", "A1941", "A1943",
  "C2073", "C5198", "C5200", "C6144", "C6090", "BUT11AX", "C3998",
  "TT2140", "MJE13003", "C2625", "E13005", "E13009A", "C5287", "D1555",
]);

const STYLE_SUFFIX =
  "hyper-realistic professional studio product photograph, the component centered filling most of the frame, pure clean white background, soft even studio lighting, sharp macro detail, all laser-etched markings clearly legible, high resolution 4K, e-commerce catalog style, photorealistic, no hands, no shadows on background";

/** Three catalog camera angles per product: main card view + two alternates. */
const ANGLE_VARIANTS = [
  {
    key: "front",
    label: "front view",
    suffix: "front-facing view straight at the camera, package face square to the lens",
  },
  {
    key: "angle",
    label: "three-quarter angle view",
    suffix: "three-quarter angle view slightly rotated to show body depth, lead spacing and heatsink fins",
  },
  {
    key: "macro",
    label: "macro close-up of markings",
    suffix: "close-up macro view of the component surface and etched markings, shallow depth of field, pins visible",
  },
];

function packageFor(model, category) {
  if (PART_PACKAGES[model]) return PART_PACKAGES[model];
  if (TO220_TRANSISTORS.has(model)) {
    return "TO-220 power transistor package, black plastic body with metal tab, mounting hole and three leads";
  }
  switch (category) {
    case "Integrated Circuits":
    case "Logic ICs":
    case "Memory ICs":
      return "dual in-line (DIP) integrated circuit, black plastic body with two rows of gold-plated pins";
    case "Transistors":
      if (/jfet|junction|j1/.test(model.toLowerCase()) || /^j\d/.test(model.toLowerCase())) {
        return "small TO-92 transistor package, black plastic half-cylinder body with flat face and three leads";
      }
      return "TO-126 transistor package, black plastic body with metal tab and three leads";
    case "MOSFETs":
      return "large TO-247 power MOSFET package, black body with big metal tab, mounting hole and three thick leads";
    case "IGBTs":
      return "large TO-247 IGBT power package, black body with big metal tab, mounting hole and three thick leads";
    case "Diodes / Rectifiers":
      return "axial-lead rectifier diode, black epoxy body with silver cathode band and two long axial leads";
    default:
      return null;
  }
}

/** Visual description for non-IC component categories. */
function categoryVisual(category, model, name, specs) {
  const spec = specs || "";
  switch (category) {
    case "Potentiometers":
      if (/slider|block/i.test(name)) {
        return `slide potentiometer, long slim black plastic body with metal actuator lever and solder pins, printed marking "${model}"`;
      }
      return `16mm rotary potentiometer, blue plastic body, knurled metal shaft and three solder lugs, printed marking "${model}" on the body`;
    case "Resistors":
      if (/thermistor|ntc/i.test(name)) {
        return "small dark bead NTC thermistor with two long axial leads";
      }
      if (/(\d+(\.\d+)?)\s*W/.test(spec) && parseFloat(/(\d+(\.\d+)?)\s*W/.exec(spec)?.[1] ?? "0") >= 5) {
        return `large white ceramic cement power resistor with color bands, heavy axial leads, printed code "${model}"`;
      }
      return `through-hole axial resistor with beige-blue body, color bands and copper axial leads, printed value "${model}"`;
    case "Switches":
      if (/candy/i.test(name)) {
        return "momentary tact push button, square black plastic base with round candy-coloured plunger button";
      }
      if (/micro/i.test(name)) {
        return "small micro lever switch, red plastic lever, black body with three solder terminals";
      }
      return "push button switch, round black plastic button with metal base";
    case "Optoelectronics / Sensors":
      if (/ir led/i.test(name)) {
        return "5mm infrared LED, clear or tinted dome lens, two axial leads, larger internal chip visible inside the lens";
      }
      if (/photo transistor/i.test(name)) {
        return "clear-lens phototransistor, round translucent epoxy dome with visible semiconductor die, two axial leads";
      }
      if (/photo sensor/i.test(name)) {
        return "clear-lens photo sensor component, round translucent epoxy dome with visible semiconductor die, two axial leads";
      }
      if (/ldr/i.test(name)) {
        return "light-dependent resistor, round ceramic disc with visible zig-zag resistive trace, two axial leads";
      }
      return "5mm RGB LED with four leads and clear lens, three LED chips visible inside the dome";
    case "Accessories":
      return "padded black fabric dust cover for a DJ audio mixer, soft protective bag with neat stitching";
    case "Unidentified":
      if (/LED|RED|BLUE/i.test(name)) {
        return "5mm round LED, clear lens with coloured element inside, two axial leads";
      }
      if (/TDA85\?\?/.test(model) || /TDA/.test(model)) {
        return "dual in-line (DIP) integrated circuit, black plastic body with two rows of gold-plated pins, faint partly-unreadable laser marking";
      }
      return "TO-220 power integrated circuit, black body with metal tab and staggered pins";
    default:
      return null;
  }
}

function etchText(model) {
  let text = (model || "").trim();
  text = text.replace(/^POT\s+/i, "").replace(/^VOLUME\s+/i, "").replace(/\s+POT$/i, "");
  text = text.replace(/\s+TRANSISTOR$/i, "");
  return text;
}

/** Builds the subject description (package/visual + marking) without angle/style. */
function buildSubject(row) {
  const name = String(row[1]).trim();
  const category = String(row[2]).trim();
  const model = String(row[3]).trim().replace(/\s*\?$/, "");
  const specs = String(row[4] || "").trim();
  const marking = etchText(model);
  const visual = categoryVisual(category, model, name, specs);
  if (visual) {
    return visual;
  }
  const pkg = packageFor(model, category) ?? "dual in-line (DIP) integrated circuit, black plastic body with two rows of gold-plated pins";
  const markingClause = marking ? ` laser-etched marking "${marking}" clearly readable on the body` : "";
  return `the ${model} electronic component, ${name}, ${pkg}${markingClause}`;
}

function buildPrompt(row) {
  const subject = buildSubject(row);
  const variants = ANGLE_VARIANTS.map((variant) => ({
    key: variant.key,
    file: `products/${String(row[0]).trim()}-${variant.key}.png`,
    prompt: `Ultra-detailed product photo, ${variant.label}: ${subject}, ${variant.suffix}, ${STYLE_SUFFIX}`,
    alt: `${String(row[1]).trim()} — ${variant.label}`,
  }));
  return variants;
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function main() {
  const workbook = XLSX.readFile(EXCEL_PATH);
  const sheet = workbook.Sheets["Website Products"];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 }).slice(1);

  const products = [];
  const categories = new Map();

  for (const row of rows) {
    const sku = String(row[0] ?? "").trim();
    const name = String(row[1] ?? "").trim();
    const categoryName = String(row[2] ?? "").trim();
    if (!sku || !name) continue;
    const images = buildPrompt(row);
    products.push({
      sku,
      name,
      category: categoryName,
      categorySlug: slugify(categoryName),
      model: String(row[3] ?? "").trim(),
      images,
    });
    if (categoryName) categories.set(categoryName, slugify(categoryName));
  }

  const categoryEntries = Array.from(categories.entries()).map(([name, slug]) => ({
    name,
    slug,
    file: `categories/${slug}.png`,
    prompt: `e-commerce category image for "${name}": a neat flat-lay arrangement of typical ${name.toLowerCase()} components and parts (integrated circuits, transistors, resistors, capacitors) laid out on pure white background, evenly lit studio product photo, sharp detail, high resolution 4K, no text, no people`,
  }));

  const manifest = { generatedAt: new Date().toISOString(), products, categories: categoryEntries };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(manifest, null, 2));
  console.log(`Wrote ${OUT_FILE}`);
  console.log(`Products: ${products.length}, Categories: ${categoryEntries.length}, Total images: ${products.length + categoryEntries.length}`);
}

main();