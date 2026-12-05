import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import mongoose from "mongoose";
import { v2 as cloudinary } from "cloudinary";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";
import { PRODUCT_PLACEHOLDER_IMAGE } from "../src/lib/product-image";

dotenv.config({ path: ".env.local" });

/**
 * Imports the shop's word-processor price list ("wwee   lasr.docx") into the
 * catalogue. Every row becomes a product filed under the Electronics or Solar
 * System super category, and the photo embedded in that row becomes the
 * product image (uploaded to Cloudinary, same pipeline as the rest of the
 * catalogue). Rows without a photo keep the "coming soon" placeholder.
 *
 * Run with: npx tsx scripts/import-word-price-list.ts [--dry-run]
 */

const DOCX = "dataset/wwee   lasr.docx";
const PLACEHOLDER_IMAGE = PRODUCT_PLACEHOLDER_IMAGE;
const SOURCE_DATE = "04/12/2026";
const APPLY = !process.argv.includes("--dry-run");
const REPORT_PATH = APPLY
  ? "/tmp/opencode/word-list-import-report.json"
  : "/tmp/opencode/word-list-import-report-dry-run.json";
const CLOUDINARY_FOLDER = "solarhome/word-list";

type RowItem = {
  row: number;
  /** Cleaned, customer-facing product name. */
  name: string;
  /** Original label from the document, kept for traceability. */
  sourceLabel: string;
  categorySlug: string;
};

/**
 * The word list has no machine-readable category column, so each row is mapped
 * by hand into the tree created by scripts/create-super-categories.ts. Solar
 * gear goes under Solar System; everything else lands in Electronics.
 */
const ITEMS: RowItem[] = [
  // --- Sensors, modules and boards sit at the top of the word list ---
  { row: 2, name: "LDR Sensor 5228", sourceLabel: "LDR Sensor 5228", categorySlug: "sensors-modules" },
  { row: 3, name: "Infrared Obstacle Sensor E18-D80NK", sourceLabel: "Obsolle sensor E18-D80NK", categorySlug: "sensors-modules" },
  { row: 4, name: "Relay Module SRD-05VDC-SL-C", sourceLabel: "Reley SRD -05V -DC-SL-C", categorySlug: "switches" },
  { row: 5, name: "Relay Module SRD-12VDC-SL-C", sourceLabel: "Reley SRD -12V -DC-SL-C", categorySlug: "switches" },
  { row: 6, name: "Relay Module SRD-24VDC-SL-C", sourceLabel: "Reley SRD -24V -DC -SLC-C", categorySlug: "switches" },
  { row: 7, name: "Buzzer", sourceLabel: "Buzzer", categorySlug: "accessories" },
  { row: 8, name: "Thermistor Temperature Sensor Module", sourceLabel: "Thermotor sensor module", categorySlug: "sensors-modules" },
  { row: 9, name: "Stepper Motor", sourceLabel: "Step motor", categorySlug: "motors-pumps" },
  { row: 10, name: "DC Water Pump 3V-5V", sourceLabel: "DC water pump 3V-5V", categorySlug: "motors-pumps" },
  { row: 11, name: "Touch Sensor Module", sourceLabel: "Touch sensor", categorySlug: "sensors-modules" },
  { row: 12, name: "DB3 DIAC", sourceLabel: "DI AC- DB3", categorySlug: "diodes-rectifiers" },
  { row: 13, name: "LM35DZ Temperature Sensor", sourceLabel: "Thermotor <M 35 DZ/NOPB", categorySlug: "sensors-modules" },
  { row: 14, name: "LDR Sensor Module", sourceLabel: "LDR Module sensor", categorySlug: "sensors-modules" },
  { row: 15, name: "L298N Motor Driver Module", sourceLabel: "Motor Driver module <298N", categorySlug: "sensors-modules" },
  { row: 16, name: "MPU6050 Accelerometer and Gyroscope Module", sourceLabel: "Accelero meter (MPU6050)", categorySlug: "sensors-modules" },
  { row: 17, name: "4x4 Matrix Keypad", sourceLabel: "Keypad 4x4", categorySlug: "sensors-modules" },
  { row: 18, name: "NTC 10K 103 Thermistor", sourceLabel: "NTC 10K 1035%", categorySlug: "sensors-modules" },
  { row: 19, name: "Jumper Wires Female-Female", sourceLabel: "Jumper wire female-female", categorySlug: "accessories" },
  { row: 20, name: "Jumper Wires Female-Male", sourceLabel: "Jumper wire female-male", categorySlug: "accessories" },
  { row: 21, name: "Jumper Wires Male-Male", sourceLabel: "Jumper wire male-male", categorySlug: "accessories" },

  // --- Solar power gear ---
  { row: 22, name: "Solar Panel 620W / 42V", sourceLabel: "Solor pannel 620w/42V", categorySlug: "solar-panels" },
  { row: 23, name: "Hot Glue Sticks", sourceLabel: "Hot Gluestick", categorySlug: "tools-equipment" },
  { row: 24, name: "Solder Wire", sourceLabel: "Soduling Tin", categorySlug: "tools-equipment" },
  // row 25 ("Volume") carries no product — not an item.
  { row: 26, name: "Solar Panel 445W / 42V", sourceLabel: "Solor panel 445W/42V", categorySlug: "solar-panels" },
  { row: 27, name: "Lithium Battery 48V / 4800Wh", sourceLabel: "Lithium Battery 48V/4800WH", categorySlug: "solar-batteries" },
  { row: 28, name: "ATS 63A / 220V Automatic Changeover", sourceLabel: "ATS 63A/220V Automatic change over", categorySlug: "solar-accessories" },

  // --- Audio gear ---
  { row: 29, name: "Bass Speaker 6 inches 30W", sourceLabel: "Bass -speaker:6: inches 30W", categorySlug: "audio" },
  { row: 30, name: "Membrane Speaker 3 inches 15W", sourceLabel: "Mambrane speaker:3: inches 15w", categorySlug: "audio" },
  { row: 31, name: "Membrane Speaker 10 inches", sourceLabel: "Mambrane speaker 10 inches", categorySlug: "audio" },
  { row: 32, name: "Membrane Speaker 12 inches", sourceLabel: "Mambrane speaker 12 inches", categorySlug: "audio" },
  { row: 33, name: "Membrane Speaker 15 inches", sourceLabel: "Mambrane speaker 15 inches", categorySlug: "audio" },
  { row: 34, name: "Membrane Speaker 18 inches", sourceLabel: "Mambrane speaker 18 inches", categorySlug: "audio" },
  { row: 35, name: "Nova NJ-531 FP3", sourceLabel: "Nova NJ-531 FP3", categorySlug: "audio" },
  { row: 36, name: "Sennheiser SKM 900 Microphone", sourceLabel: "SEN Heiser SKM 900", categorySlug: "audio" },
  { row: 37, name: "Shure 58A Wired Microphone", sourceLabel: "Wired microphone Shure 58A", categorySlug: "audio" },
  { row: 38, name: "Telefunken AI C-17 Tripod Stand", sourceLabel: "Telephone Tripode AI C-17", categorySlug: "audio" },
  { row: 39, name: "Sony Car Speaker 150W", sourceLabel: "Sony car speaker 150W", categorySlug: "audio" },
  { row: 40, name: "Portable LED Light", sourceLabel: "LED portable lower light", categorySlug: "solar-lighting" },
  { row: 41, name: "Sennheiser Microphone", sourceLabel: "SENN Heiser Mic", categorySlug: "audio" },
  { row: 42, name: "Yamaha MD-105 YM 9002", sourceLabel: "YAMAHA MD-105 YM 9002", categorySlug: "audio" },
  { row: 43, name: "Bluetooth Headset D339", sourceLabel: "Bluetooth headsel D339", categorySlug: "audio" },

  // --- Household ---
  { row: 44, name: "Scolitt Electric Kettle", sourceLabel: "Scolitt electric ketle", categorySlug: "home-appliances" },

  // --- Back to electronics: sensors, boards, pumps ---
  { row: 45, name: "DHT11 Temperature and Humidity Sensor", sourceLabel: "DHT 11", categorySlug: "sensors-modules" },
  { row: 46, name: "DHT22 Temperature and Humidity Sensor", sourceLabel: "DHT22", categorySlug: "sensors-modules" },
  { row: 47, name: "DC Water Pump", sourceLabel: "Dc Water pump", categorySlug: "motors-pumps" },
  { row: 48, name: "Arduino UNO", sourceLabel: "Arduino UNO", categorySlug: "microcontrollers-boards" },
  { row: 49, name: "Motor Sensor", sourceLabel: "Motor sensor", categorySlug: "sensors-modules" },
  { row: 50, name: "RFID Reader 13.56MHz", sourceLabel: "RFID Readder 13.56MHZ", categorySlug: "sensors-modules" },
  { row: 51, name: "MQ-3 Gas Sensor", sourceLabel: "GAS sensor Mq3", categorySlug: "sensors-modules" },
  { row: 52, name: "MQ-135 Gas Sensor", sourceLabel: "GAS sensor MQ-135", categorySlug: "sensors-modules" },
  { row: 53, name: "MQ-2 Gas Sensor", sourceLabel: "GAS sensor MQ -2", categorySlug: "sensors-modules" },
  { row: 54, name: "MQ-6 Gas Sensor", sourceLabel: "GAS sensor MQ -6", categorySlug: "sensors-modules" },
  { row: 55, name: "HC-SR04 Ultrasonic Sensor", sourceLabel: "Ultra-sonic sensor HC-SR04", categorySlug: "sensors-modules" },
  { row: 56, name: "Capacitive Soil Moisture Sensor", sourceLabel: "Capacitive soil moisture sensor", categorySlug: "sensors-modules" },
  { row: 57, name: "Humidity Sensor", sourceLabel: "Humididy sensor", categorySlug: "sensors-modules" },
  { row: 58, name: "16x2 LCD Display with I2C", sourceLabel: "LCD Display 16 Touches with I2C", categorySlug: "displays" },

  // --- Inverters, controllers and workshop tools ---
  { row: 59, name: "Power Inverter SAN-1500AF", sourceLabel: "Power inverter (SAN-1500AF)", categorySlug: "solar-inverters" },
  { row: 60, name: "Power Inverter SDA-1000VA", sourceLabel: "Power inverter (SDA-1000 VA)", categorySlug: "solar-inverters" },
  { row: 61, name: "MPPT Solar Charge Controller 60A (MAX PV 150V)", sourceLabel: "Soller controller (MPPT) 60A MAX V150 DC", categorySlug: "charge-controllers" },
  { row: 62, name: "SDM Rework Station 850", sourceLabel: "SDM Rework station 850", categorySlug: "tools-equipment" },
  { row: 63, name: "Soldering Iron 60W", sourceLabel: "Soldering iron 60W", categorySlug: "tools-equipment" },
  { row: 64, name: "Soldering Iron 40W", sourceLabel: "Soldering 40W", categorySlug: "tools-equipment" },
  { row: 65, name: "LED Touch 1W X Z-8501", sourceLabel: "LED Touch 1W X Z-8501", categorySlug: "tools-equipment" },
  { row: 66, name: "Hot Glue Gun GNN 240V 50/60Hz", sourceLabel: "Hot / glue GNN V=240V Freunce=50HZ/60HZ", categorySlug: "tools-equipment" },
  { row: 67, name: "Foam Cleaner Hold Boss 650ml", sourceLabel: "Foarm cleaner howd boss 650 ml", categorySlug: "tools-equipment" },
  { row: 68, name: "AC Inverter with Charger 12V / 300W (250-500W)", sourceLabel: "AC Inverter with changer 12V/300W 250-500W", categorySlug: "solar-inverters" },
  { row: 69, name: "DC to AC Inverter S-300V 230V Output", sourceLabel: "DC to AC inverter S-300V 230V AC OUTPUT", categorySlug: "solar-inverters" },
  { row: 70, name: "Universal Pliers", sourceLabel: "Plier Wiversel", categorySlug: "tools-equipment" },
  { row: 71, name: "Cutter Pliers", sourceLabel: "Cutter plier", categorySlug: "tools-equipment" },
  { row: 72, name: "Long Nose Pliers", sourceLabel: "Long noise plier", categorySlug: "tools-equipment" },
  { row: 73, name: "WD-40 Silicone Free 390ml", sourceLabel: "WD-40 Silcon free 390ml", categorySlug: "tools-equipment" },
  { row: 74, name: "Fridge Guard 13A", sourceLabel: "Fridge Guide 13AMPS", categorySlug: "home-appliances" },
  { row: 75, name: "KAM SAFE KM-7671", sourceLabel: "KAM SAFE KM-7671", categorySlug: "home-appliances" },
  { row: 76, name: "DPLight DP-921", sourceLabel: "DPLight DP-921", categorySlug: "solar-lighting" },
  { row: 77, name: "Radio LP-1000W / 8000mAh", sourceLabel: "Radio LP-1000W/8000 MAH", categorySlug: "audio" },
  { row: 78, name: "Solar Street Lamp IP67", sourceLabel: "Solor street lamp -IP67", categorySlug: "solar-lighting" },
  { row: 79, name: "Epoxy Adhesive (AC Teco)", sourceLabel: "Epoxy (AC teco)", categorySlug: "tools-equipment" },
  { row: 80, name: "Lithium Coin Cell CR2032", sourceLabel: "Lithium 2032", categorySlug: "accessories" },
  { row: 81, name: "Bluetooth MP3 Decoder Module", sourceLabel: "Bluetooth module MP3", categorySlug: "sensors-modules" },
  { row: 82, name: "Tripod TG-668", sourceLabel: "Tripod TG-668", categorySlug: "audio" },
  { row: 83, name: "Tripod NP-910", sourceLabel: "Tripod NP-910", categorySlug: "audio" },
  { row: 84, name: "Philips Iron", sourceLabel: "Philips iron", categorySlug: "home-appliances" },
  { row: 85, name: "Soarin Dry Iron SR-9", sourceLabel: "SOARIN Dry iron SR-9", categorySlug: "home-appliances" },
  { row: 86, name: "Digital Multimeter VC 830V", sourceLabel: "Digital multimeter VC 830V", categorySlug: "tools-equipment" },
  { row: 87, name: "Digital Multimeter 1000V MAX / 20A", sourceLabel: "Multimeter Reads 1000V MAX/20A", categorySlug: "tools-equipment" },
  { row: 88, name: "2.1 Channel Power Amplifier DX-219A", sourceLabel: "2.1 Chanel power amplifier DX -219A", categorySlug: "audio" },
  { row: 89, name: "PWM Solar Charge Controller", sourceLabel: "PWM solor change contrller PV-B<S", categorySlug: "charge-controllers" },
  { row: 90, name: "Screwdriver Set", sourceLabel: "Srew driver set", categorySlug: "tools-equipment" },
  { row: 91, name: "Soil Moisture Sensor", sourceLabel: "Humidy soil mossture sensor", categorySlug: "sensors-modules" },

  // --- IoT boards and modules ---
  { row: 92, name: "ESP8266 Development Board (CH9102)", sourceLabel: "ESP8266 CH9102", categorySlug: "microcontrollers-boards" },
  { row: 93, name: "ESP32 Development Board", sourceLabel: "ESP 32", categorySlug: "microcontrollers-boards" },
  { row: 94, name: "GSM M800A Module", sourceLabel: "GSMS M 800A Module", categorySlug: "microcontrollers-boards" },
  { row: 95, name: "SG90 Servo Motor 180", sourceLabel: "Servo motor (SG90) 180", categorySlug: "motors-pumps" },
  { row: 96, name: "HC-06 Bluetooth Module", sourceLabel: "Bluetooth module HC-06", categorySlug: "sensors-modules" },
  { row: 97, name: "HC-05 Bluetooth Module", sourceLabel: "Bluetooth module HC-05", categorySlug: "sensors-modules" },
  { row: 98, name: "Relay Module 5V DC", sourceLabel: "Relay module 05V/DC", categorySlug: "switches" },
  { row: 99, name: "TCRT5000 IR Sensor", sourceLabel: "IR sensor TCRT 5000", categorySlug: "sensors-modules" },
  { row: 100, name: "Buzzer Module 5V", sourceLabel: "Buzzer module 5V", categorySlug: "sensors-modules" },
  { row: 101, name: "Switch 30A / 250V", sourceLabel: "Bug switch 30A /250V", categorySlug: "switches" },
  { row: 102, name: "ESP32-CAM (OV2640)", sourceLabel: "ESP32-CAM/ 0V2640", categorySlug: "microcontrollers-boards" },
  { row: 103, name: "LJ12A3-4-Z/BX Proximity Switch", sourceLabel: "LJ12A3 -4 -Z/BX", categorySlug: "switches" },
  { row: 104, name: "Sound Sensor Module M393", sourceLabel: "Sound sensor module m393", categorySlug: "sensors-modules" },
  { row: 105, name: "MLX90614 IR Temperature Sensor", sourceLabel: "max90614 IR Temperature sensor", categorySlug: "sensors-modules" },
  { row: 106, name: "MKA 10110 Sensor Module", sourceLabel: "MKA 10110 Grass read", categorySlug: "sensors-modules" },
  { row: 107, name: "MJE340 TO-126 Transistor", sourceLabel: "MJE 340 TO-126 Transistor", categorySlug: "transistors" },
  { row: 108, name: "BMS 1512A", sourceLabel: "BMS 1512A", categorySlug: "solar-accessories" },
  { row: 109, name: "Battery 9Ah / 12V", sourceLabel: "Baterie 9Ah/12v", categorySlug: "solar-batteries" },
  { row: 110, name: "Battery 7Ah / 12V", sourceLabel: "Baterie 7Ah/12v", categorySlug: "solar-batteries" },
  { row: 111, name: "Electrolytic Capacitor 680µF / 400V", sourceLabel: "Electrotic capaciror 680mf/400V", categorySlug: "accessories" },
  { row: 112, name: "Electrolytic Capacitor 470µF / 400V", sourceLabel: "Electrotic capacitor 470mf/400V", categorySlug: "accessories" },
  { row: 113, name: "Electrolytic Capacitor 10000µF / 80V", sourceLabel: "Electrotic capacitor 10,000mf/80V", categorySlug: "accessories" },
  { row: 114, name: "Speaker 6.6 inches", sourceLabel: "EVA speaker 6.6 inches", categorySlug: "audio" },
  { row: 115, name: "Tweeter Speaker Coil 74.5 inches", sourceLabel: "Tweeter speaker coil 74.5 inches", categorySlug: "audio" },
  { row: 116, name: "Tweeter Speaker Coil 51 inches", sourceLabel: "Tweeter speaker coil 51 inches", categorySlug: "audio" },
  { row: 117, name: "Tweeter Speaker Coil 44.4 inches", sourceLabel: "Tweeter speaker coil 44.4 inches", categorySlug: "audio" },
  { row: 118, name: "Tweeter Speaker Coil 34.5 inches", sourceLabel: "Tweeter speake 34.5 inches r coil", categorySlug: "audio" },
  { row: 119, name: "Tweeter Speaker Coil 24.5 inches", sourceLabel: "Tweeter speaker coil 24.5 inches", categorySlug: "audio" },
  { row: 120, name: "TV Backlight Strip 43-inch", sourceLabel: "TV backligth 43VF 6400", categorySlug: "displays" },
  { row: 121, name: "TV Backlight Strip JS-D-JP3220-061EC", sourceLabel: "THD backlight JS-D-JP3220-061EC", categorySlug: "displays" },
  { row: 122, name: "TV Backlight Strip 6V per lead, 36V total", sourceLabel: "THD 6V per lead,36V total", categorySlug: "displays" },
  { row: 123, name: "Solar Charger Controller 10A", sourceLabel: "Solor changer cowder 10A", categorySlug: "charge-controllers" },
  // row 124 holds a stray price with no product name — not an item.
  { row: 125, name: "TV Backlight Booster 32-63 inches", sourceLabel: "TV BRICK booster 32-63 inches", categorySlug: "displays" },
  { row: 126, name: "Female Jack Connector", sourceLabel: "Female Jack", categorySlug: "accessories" },
];

const DOCX_TABLE_ROW_LABEL = "Word price list row";

type ParsedRow = {
  row: number;
  price: number | null;
  imageFiles: string[];
};

const clean = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim();

const parsePrice = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
};

const slugify = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

const formatNumber = (value: number): string => new Intl.NumberFormat("en-US").format(value);

function detectImageMime(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  throw new Error("Unsupported image type in docx media.");
}

/**
 * Walks the docx once and returns, per table row, the retail price and the
 * media files referenced by the image cell — the document's own layout is the
 * only thing that ties a photo to a product.
 */
function parseDocx(): { rows: ParsedRow[]; mediaDir: string } {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "word-list-"));
  const mediaDir = path.join(workDir, "word", "media");
  fs.mkdirSync(mediaDir, { recursive: true });
  execFileSync("unzip", ["-o", "-q", DOCX, "-d", workDir]);

  const docPath = path.join(workDir, "word", "document.xml");
  const relsPath = path.join(workDir, "word", "_rels", "document.xml.rels");
  const doc = fs.readFileSync(docPath, "utf8");
  const rels = fs.readFileSync(relsPath, "utf8");

  const relMap = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    relMap.set(match[1], match[2]);
  }

  // Split into table rows, then cells: the name cell, image cell and price cell
  // keep their order inside <w:tr>.
  const rows: ParsedRow[] = [];
  const tableMatch = doc.match(/<w:tbl>[\s\S]*<\/w:tbl>/);
  if (!tableMatch) throw new Error("No table found in the docx.");
  const tableXml = tableMatch[0];

  const rowBlocks = tableXml.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/g) ?? [];
  rowBlocks.forEach((rowXml, index) => {
    const cells = rowXml.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/g) ?? [];
    const texts: string[] = [];
    const embeds: string[] = [];
    for (const cell of cells) {
      const paragraphs = cell.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g) ?? [];
      const lines: string[] = [];
      for (const paragraph of paragraphs) {
        const text = [...paragraph.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)]
          .map((match) => match[1])
          .join("");
        if (text.trim()) lines.push(text.trim());
      }
      texts.push(clean(lines.join(" ")));
      for (const match of cell.matchAll(/<a:blip[^>]*r:embed="([^"]+)"/g)) {
        embeds.push(match[1]);
      }
    }

    const priceText = texts.find((text) => /^[\d,]+$/.test(text)) ?? "";
    const imageFiles = embeds
      .map((embed) => relMap.get(embed))
      .filter((target): target is string => Boolean(target))
      .map((target) => path.basename(target));

    rows.push({ row: index + 1, price: parsePrice(priceText), imageFiles });
  });

  return { rows, mediaDir };
}

async function uploadImage(mediaDir: string, mediaFile: string): Promise<{ url: string; thumbUrl: string }> {
  const buffer = fs.readFileSync(path.join(mediaDir, mediaFile));
  const mimeType = detectImageMime(buffer);
  const dataUri = `data:${mimeType};base64,${buffer.toString("base64")}`;
  const publicId = `word-${path.parse(mediaFile).name}`;

  const result = await cloudinary.uploader.upload(dataUri, {
    folder: CLOUDINARY_FOLDER,
    public_id: publicId,
    resource_type: "image",
    format: "webp",
    quality: "auto:good",
    transformation: [{ width: 1800, height: 1800, crop: "limit" }],
    overwrite: true,
    invalidate: true,
  });

  const thumbUrl = cloudinary.url(result.public_id, {
    width: 480,
    height: 480,
    crop: "fill",
    format: "webp",
    quality: "auto:good",
  });

  return { url: result.secure_url, thumbUrl };
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const cloudKey = process.env.CLOUDINARY_API_KEY;
  const cloudSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !cloudKey || !cloudSecret) {
    throw new Error("Cloudinary credentials are missing from .env.local.");
  }
  cloudinary.config({ cloud_name: cloudName, api_key: cloudKey, api_secret: cloudSecret, secure: true });

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);
  console.log(`Reading ${DOCX}...`);
  const { rows, mediaDir } = parseDocx();
  console.log(`  Table rows parsed: ${rows.length}`);
  console.log(`  Mapped items: ${ITEMS.length}`);

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected.");

  // Sanity-check the mapping against the parsed rows.
  const problems: string[] = [];
  for (const item of ITEMS) {
    const row = rows.find((candidate) => candidate.row === item.row);
    if (!row) {
      problems.push(`row ${item.row} not found in the document`);
      continue;
    }
    if (row.price === null) problems.push(`row ${item.row} (${item.sourceLabel}) has no price`);
  }
  if (problems.length) {
    console.log("\nRows needing attention (imported as drafts):");
    for (const problem of problems) console.log(`  - ${problem}`);
  }

  const categories = await Category.find({}).select("name slug parent").lean();
  const categoryBySlug = new Map(categories.map((category) => [category.slug, category]));
  const missing = [...new Set(ITEMS.map((item) => item.categorySlug))].filter(
    (slug) => !categoryBySlug.has(slug),
  );
  if (missing.length) throw new Error(`Category slugs missing from the database: ${missing.join(", ")}`);

  // Upload the photos embedded in the document (unique files only).
  const needed = new Set(ITEMS.flatMap((item) => rows.find((row) => row.row === item.row)?.imageFiles ?? []));
  console.log(`\nUploading ${needed.size} embedded photos to Cloudinary...`);
  const imageUrls = new Map<string, { url: string; thumbUrl: string }>();
  let uploaded = 0;
  for (const mediaFile of needed) {
    if (APPLY) {
      const result = await uploadImage(mediaDir, mediaFile);
      imageUrls.set(mediaFile, result);
      uploaded += 1;
      if (uploaded % 10 === 0) console.log(`  Uploaded ${uploaded}/${needed.size}...`);
    } else {
      imageUrls.set(mediaFile, { url: `(dry-run) ${CLOUDINARY_FOLDER}/word-${path.parse(mediaFile).name}`, thumbUrl: "" });
    }
  }
  console.log(`  Uploaded ${uploaded} photos.`);

  const products = await Product.find({ tags: "word-list" }).select("name mpn specs").lean();
  const importedRows = new Set<string>();
  for (const product of products) {
    const sourceRow = (product.specs as Array<{ label: string; value: string }> | undefined)?.find(
      (spec) => spec.label === DOCX_TABLE_ROW_LABEL,
    )?.value;
    if (sourceRow) importedRows.add(sourceRow);
  }

  const maxSku = (
    await Product.find({ mpn: /^SHS-\d+$/ }).select("mpn").sort({ mpn: -1 }).limit(1).lean()
  )[0]?.mpn;
  let nextSkuNumber = maxSku ? Number(String(maxSku).replace("SHS-", "")) + 1 : 1;
  console.log(`Next SKU: SHS-${String(nextSkuNumber).padStart(4, "0")}`);

  const report = {
    mode: APPLY ? "apply" : "dry-run",
    created: [] as Array<{ sku: string; name: string; category: string; price: number | null; image: string }>,
    skipped: [] as Array<{ row: number; name: string; reason: string }>,
    errors: [] as string[],
    summary: { created: 0, skipped: 0, errors: 0 },
  };

  let created = 0;
  let skipped = 0;

  for (const item of ITEMS) {
    const row = rows.find((candidate) => candidate.row === item.row);
    const rowLabel = String(item.row);
    if (importedRows.has(rowLabel)) {
      skipped += 1;
      report.skipped.push({ row: item.row, name: item.name, reason: "Already imported." });
      continue;
    }

    const category = categoryBySlug.get(item.categorySlug)!;
    const price = row?.price ?? null;
    const draft = price === null || price <= 0;
    const mediaFile = row?.imageFiles[0];
    const image = (mediaFile && imageUrls.get(mediaFile)?.url) || PLACEHOLDER_IMAGE;
    const thumbUrl = mediaFile ? imageUrls.get(mediaFile)?.thumbUrl ?? null : null;
    const sku = `SHS-${String(nextSkuNumber).padStart(4, "0")}`;
    nextSkuNumber += 1;

    const specs = [
      { label: "Model", value: item.sourceLabel },
      { label: "Category", value: category.name },
      { label: DOCX_TABLE_ROW_LABEL, value: rowLabel },
      { label: "Source", value: `Word price list, ${SOURCE_DATE}` },
      { label: "Retail price (RWF)", value: price !== null ? formatNumber(price) : "Not listed" },
      ...(draft ? [{ label: "Verification", value: "Price is missing on the source row; confirm with the shop." }] : []),
    ];

    const description = [
      `${item.name}.`,
      `Category: ${category.name}.`,
      price !== null
        ? `Retail price: RWF ${formatNumber(price)}.`
        : "Retail price is missing on the source row — confirm with the shop.",
      `Source: shop word price list, row ${item.row} (${SOURCE_DATE}).`,
    ].join("\n\n");

    const doc = {
      name: item.name,
      pageTitle: item.name,
      slug: `${slugify(item.name)}-${sku.toLowerCase()}`,
      slugHistory: [],
      publishStatus: draft ? ("draft" as const) : ("active" as const),
      tags: ["price-list", "word-list", category.slug],
      seoTitle: "",
      seoDescription: "",
      noindex: false,
      brand: "",
      gtin: "",
      mpn: sku,
      lowStockThreshold: 5,
      archivedAt: null,
      description,
      shortDescription: `${item.name} — ${category.name}.`.slice(0, 400),
      price: price ?? 0,
      priceMax: null,
      image,
      gallery: [image],
      category: category._id,
      badge: null,
      rating: 0,
      reviewCount: 0,
      ratingAverage: 0,
      ratingCount: 0,
      stock: draft ? 0 : 50,
      status: draft ? ("out_of_stock" as const) : ("in_stock" as const),
      compareAtPrice: null,
      images: [{ src: image, thumbSrc: thumbUrl, alt: item.name }],
      options: { colors: [], sizes: [] },
      variants: [],
      detailsIntro: description,
      features: [],
      detailBanner: null,
      shippingReturns: "Contact us for shipping and return information.",
      sizeGuide: null,
      relatedProductIds: [],
      cardTitle: null,
      cardSubtitle: null,
      specs,
      highlights: [],
      featuredOrder: null,
      bestSellerOrder: null,
      campaignIds: [],
      popularityScore: 0,
    };

    if (APPLY) {
      try {
        await Product.create(doc);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        report.errors.push(`${sku} ${item.name}: ${message}`);
        console.error(`  ERROR ${sku} ${item.name}: ${message}`);
        continue;
      }
    }

    created += 1;
    report.created.push({
      sku,
      name: item.name,
      category: category.name,
      price,
      image,
    });
    console.log(`  CREATE ${sku} ${item.name} [${category.name}] ${price !== null ? `RWF ${formatNumber(price)}` : "no price"}${mediaFile ? "" : " (no photo)"}`);
  }

  if (APPLY) {
    const wordListCount = await Product.countDocuments({ tags: "word-list" });
    console.log("\nDatabase verification:");
    console.log(`  Products tagged word-list: ${wordListCount}`);
    const perCategory = await Product.aggregate([
      { $match: { tags: "word-list" } },
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]);
    for (const entry of perCategory) {
      const name = categoryBySlug.get(
        categories.find((category) => String(category._id) === String(entry._id))?.slug ?? "",
      )?.name;
      console.log(`  ${name ?? entry._id}: ${entry.count}`);
    }
  }

  report.summary = { created, skipped, errors: report.errors.length };
  console.log("\nImport summary:");
  console.log(`  Created: ${created}`);
  console.log(`  Skipped: ${skipped}`);
  console.log(`  Errors: ${report.errors.length}`);

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(`\nReport: ${REPORT_PATH}`);

  await mongoose.disconnect();
  console.log("Disconnected.");
}

main().catch(async (error) => {
  console.error("Word price list import failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});