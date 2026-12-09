import fs from "node:fs";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";
import { PRODUCT_PLACEHOLDER_IMAGE } from "../src/lib/product-image";

dotenv.config({ path: ".env.local" });

/**
 * Imports sensor products from the SENSORS data array.
 * Run with: npx tsx scripts/import-sensors.ts [--dry-run] [--force]
 */

const APPLY = process.argv.includes("--force");
const DRY_RUN = !APPLY;
const REPORT_PATH = DRY_RUN
  ? "/tmp/opencode/sensors-import-report-dry-run.json"
  : "/tmp/opencode/sensors-import-report.json";

// USD to RWF conversion rate (approximate)
const USD_TO_RWF = 1350;

// Sensor data from the provided list
const SENSORS = [
  // Temperature & Humidity
  {
    subcat: "Temperature & Humidity",
    name: "DHT11 Temperature/Humidity Sensor",
    part: "DHT11",
    description: "Low-cost digital sensor with calibrated output for basic climate sensing.",
    specs: "Temp 0–50°C ±2°C; RH 20–80% ±5%; 1 Hz sampling",
    voltage: "3.3–5.5 V",
    interface: "Single-wire digital",
    package: "4-pin module",
    applications: "Room monitors, hobby weather stations, smart greenhouse",
    price_usd: 1.5,
  },
  {
    subcat: "Temperature & Humidity",
    name: "DHT22 (AM2302) Temp/Humidity Sensor",
    part: "DHT22",
    description: "Higher-accuracy digital temperature and humidity sensor.",
    specs: "Temp -40–80°C ±0.5°C; RH 0–100% ±2–5%; 0.5 Hz sampling",
    voltage: "3.3–6 V",
    interface: "Single-wire digital",
    package: "4-pin module",
    applications: "Cold rooms, HVAC, indoor climate logging",
    price_usd: 4.0,
  },
  {
    subcat: "Temperature & Humidity",
    name: "SHT31 Digital Humidity/Temp Sensor",
    part: "SHT31-DIS",
    description: "High-accuracy I2C sensor with calibrated, linearised output.",
    specs: "Temp -40–125°C ±0.2°C; RH 0–100% ±2%; 16-bit",
    voltage: "2.4–5.5 V",
    interface: "I2C",
    package: "DFN-8 / breakout",
    applications: "Medical storage, data centers, smart thermostats",
    price_usd: 9.0,
  },
  {
    subcat: "Temperature & Humidity",
    name: "BME280 Temp/Humidity/Pressure Sensor",
    part: "BME280",
    description: "Combined environmental sensor for temperature, humidity and barometric pressure.",
    specs: "Pressure 300–1100 hPa ±1 hPa; RH 0–100% ±3%; Temp -40–85°C ±1°C",
    voltage: "1.71–3.6 V",
    interface: "I2C / SPI",
    package: "LGA-8 / breakout",
    applications: "Weather stations, indoor air, drones, wearables",
    price_usd: 5.5,
  },
  {
    subcat: "Temperature & Humidity",
    name: "DS18B20 Waterproof Temperature Probe",
    part: "DS18B20",
    description: "Digital 1-Wire thermometer, multiple sensors share one pin.",
    specs: "Temp -55–125°C ±0.5°C (-10 to +85°C); 9–12-bit",
    voltage: "3.0–5.5 V",
    interface: "1-Wire",
    package: "TO-92 / steel probe",
    applications: "Water tanks, fridges, aquariums, soil temp",
    price_usd: 2.5,
  },
  {
    subcat: "Temperature & Humidity",
    name: "LM35 Analog Temperature Sensor",
    part: "LM35DZ",
    description: "Precision analog temperature sensor with linear output.",
    specs: "10 mV/°C; -55–150°C; ±0.5°C at 25°C",
    voltage: "4–30 V",
    interface: "Analog",
    package: "TO-92",
    applications: "Low-cost thermometers, battery packs, incubators",
    price_usd: 1.2,
  },
  {
    subcat: "Temperature & Humidity",
    name: "TMP36 Analog Temperature Sensor",
    part: "TMP36GZ",
    description: "Low-voltage analog temperature sensor, works down to 2.7 V.",
    specs: "10 mV/°C with 500 mV offset; -40–125°C; ±2°C",
    voltage: "2.7–5.5 V",
    interface: "Analog",
    package: "TO-92",
    applications: "Battery-powered IoT nodes, thermostats",
    price_usd: 1.5,
  },
  {
    subcat: "Temperature & Humidity",
    name: "MAX6675 K-Type Thermocouple Amplifier",
    part: "MAX6675",
    description: "Cold-junction compensated thermocouple-to-digital converter.",
    specs: "0–1024°C; 12-bit (0.25°C); ±3°C accuracy",
    voltage: "3.0–5.5 V",
    interface: "SPI",
    package: "SO-8 / module",
    applications: "Ovens, kilns, industrial heating, 3D printers",
    price_usd: 4.5,
  },
  {
    subcat: "Temperature & Humidity",
    name: "NTC Thermistor 10K",
    part: "NTC 10K B3950",
    description: "Passive temperature-dependent resistor, used with a voltage divider.",
    specs: "10 kΩ at 25°C; B=3950; -40–125°C",
    voltage: "Passive",
    interface: "Analog (resistive)",
    package: "Bead / probe",
    applications: "Hot-ends, battery packs, appliances, water heaters",
    price_usd: 0.4,
  },
  // Pressure
  {
    subcat: "Pressure",
    name: "BMP280 Barometric Pressure Sensor",
    part: "BMP280",
    description: "Absolute barometric pressure sensor with altitude estimation.",
    specs: "300–1100 hPa; ±1 hPa; temp ±1°C",
    voltage: "1.71–3.6 V",
    interface: "I2C / SPI",
    package: "LGA-8 / breakout",
    applications: "Altimeters, weather, indoor navigation",
    price_usd: 2.5,
  },
  {
    subcat: "Pressure",
    name: "BMP388 Barometric Pressure Sensor",
    part: "BMP388",
    description: "Higher-precision pressure sensor for drones and navigation.",
    specs: "300–1250 hPa; ±0.5 hPa; ±0.5 m relative altitude",
    voltage: "1.65–3.6 V",
    interface: "I2C / SPI",
    package: "LGA-10 / breakout",
    applications: "Drones, floor-level detection, wearables",
    price_usd: 8.0,
  },
  {
    subcat: "Pressure",
    name: "MS5611 Barometric Pressure Sensor",
    part: "MS5611-01BA03",
    description: "24-bit high-resolution barometer for precise altitude measurement.",
    specs: "10–1200 mbar; 0.012 mbar resolution (~10 cm)",
    voltage: "1.8–3.6 V",
    interface: "I2C / SPI",
    package: "5×3 mm LGA / breakout",
    applications: "Flight controllers, variometers",
    price_usd: 9.5,
  },
  // Motion / IMU
  {
    subcat: "Motion / IMU",
    name: "MPU-6050 6-Axis Accel + Gyro",
    part: "MPU-6050 (GY-521)",
    description: "3-axis accelerometer and 3-axis gyroscope with digital motion processor.",
    specs: "Accel ±2/4/8/16 g; Gyro ±250–2000 °/s; 16-bit ADC",
    voltage: "2.375–3.46 V (module 3–5 V)",
    interface: "I2C",
    package: "GY-521 module",
    applications: "Self-balancing robots, drones, gesture control",
    price_usd: 3.5,
  },
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function buildSpecs(sensor: typeof SENSORS[0]): Array<{ label: string; value: string }> {
  return [
    { label: "Part Number", value: sensor.part },
    { label: "Specifications", value: sensor.specs },
    { label: "Operating Voltage", value: sensor.voltage },
    { label: "Interface", value: sensor.interface },
    { label: "Package", value: sensor.package },
    { label: "Applications", value: sensor.applications },
    { label: "Subcategory", value: sensor.subcat },
  ];
}

function assignCategory(subcat: string): { superCategory: string; leafCategory: string } {
  // All sensors go under Electronics -> Sensors & Modules
  return { superCategory: "electronics", leafCategory: "sensors-modules" };
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected to MongoDB Atlas.");

  // Get categories
  const categories = await Category.find({}).select("name slug parent").lean();
  const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));

  const leafCategory = categoryBySlug.get("sensors-modules");
  if (!leafCategory) {
    throw new Error('Leaf category "sensors-modules" not found');
  }

  // Check existing products
  const existingProducts = await Product.find({}).select("name mpn slug").lean();
  const existingByName = new Map(existingProducts.map(p => [p.name.toLowerCase(), p]));

  // Generate SKUs
  const maxSku = (
    await Product.find({ mpn: /^SHS-\d+$/ }).select("mpn").sort({ mpn: -1 }).limit(1).lean()
  )[0]?.mpn;
  let nextSkuNumber = maxSku ? Number(String(maxSku).replace("SHS-", "")) + 1 : 1;

  const report = {
    mode: APPLY ? "apply" : "dry-run",
    created: [] as Array<{ sku: string; name: string; category: string; price: number | null; priceRwf: number | null }>,
    updated: [] as Array<{ sku: string; name: string }>,
    skipped: [] as Array<{ name: string; reason: string }>,
    errors: [] as string[],
    summary: { created: 0, updated: 0, skipped: 0, errors: 0 },
  };

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const sensor of SENSORS) {
    const existing = existingByName.get(sensor.name.toLowerCase());
    const categoryInfo = assignCategory(sensor.subcat);
    const leafCat = categoryBySlug.get(categoryInfo.leafCategory);

    if (!leafCat) {
      skipped += 1;
      report.skipped.push({ name: sensor.name, reason: `Category not found` });
      continue;
    }

    // Convert USD to RWF, or null if no price
    const priceRwf = sensor.price_usd != null ? Math.round(sensor.price_usd * USD_TO_RWF) : null;
    const price = priceRwf; // Store in RWF

    const sku = existing?.mpn || `SHS-${String(nextSkuNumber).padStart(4, "0")}`;
    if (!existing) nextSkuNumber += 1;

    const dbSpecs = [
      ...buildSpecs(sensor),
      { label: "Price (USD)", value: sensor.price_usd != null ? `$${sensor.price_usd}` : "Not listed" },
      { label: "Price (RWF)", value: priceRwf != null ? `${priceRwf.toLocaleString()} RWF` : "Not set" },
      { label: "Source", value: "Sensor catalog import" },
    ];

    const description = [
      sensor.description,
      `Part: ${sensor.part}`,
      `Specifications: ${sensor.specs}`,
      `Operating Voltage: ${sensor.voltage}`,
      `Interface: ${sensor.interface}`,
      `Package: ${sensor.package}`,
      `Applications: ${sensor.applications}`,
    ].join("\n\n");

    const doc = {
      name: sensor.name,
      pageTitle: sensor.name,
      slug: existing?.slug || `${slugify(sensor.name)}-${sku.toLowerCase()}`,
      slugHistory: existing ? existing.slugHistory : [],
      publishStatus: "active" as const,
      tags: ["sensor-catalog", leafCat.slug],
      seoTitle: "",
      seoDescription: "",
      noindex: false,
      brand: "",
      gtin: "",
      mpn: sku,
      lowStockThreshold: 5,
      archivedAt: null,
      description,
      shortDescription: `${sensor.name} — ${sensor.specs}`.slice(0, 400),
      price, // null if no price, otherwise RWF amount
      priceMax: null,
      image: PRODUCT_PLACEHOLDER_IMAGE,
      gallery: [PRODUCT_PLACEHOLDER_IMAGE],
      category: leafCat._id,
      badge: null,
      rating: 0,
      reviewCount: 0,
      ratingAverage: 0,
      ratingCount: 0,
      stock: 0,
      status: "out_of_stock" as const,
      compareAtPrice: null,
      images: [{ src: PRODUCT_PLACEHOLDER_IMAGE, thumbSrc: null, alt: sensor.name }],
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
      specs: dbSpecs,
      highlights: [sensor.applications],
      featuredOrder: null,
      bestSellerOrder: null,
      campaignIds: [],
      popularityScore: 0,
    };

    if (existing) {
      // Update existing
      if (APPLY) {
        try {
          await Product.updateOne(
            { _id: existing._id },
            { $set: { ...doc, slugHistory: existing.slugHistory } }
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          report.errors.push(`${sku} ${sensor.name}: ${message}`);
          console.error(`  ERROR ${sku} ${sensor.name}: ${message}`);
          continue;
        }
      }
      updated += 1;
      report.updated.push({ sku, name: sensor.name });
      console.log(`  UPDATE ${sku} ${sensor.name} [${leafCat.name}] price: ${price != null ? priceRwf?.toLocaleString() + " RWF" : "null"}`);
    } else {
      // Create new
      if (APPLY) {
        try {
          await Product.create(doc);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          report.errors.push(`${sku} ${sensor.name}: ${message}`);
          console.error(`  ERROR ${sku} ${sensor.name}: ${message}`);
          continue;
        }
      }
      created += 1;
      report.created.push({ sku, name: sensor.name, category: leafCat.name, price, priceRwf });
      console.log(`  CREATE ${sku} ${sensor.name} [${leafCat.name}] price: ${price != null ? priceRwf?.toLocaleString() + " RWF" : "null"}`);
    }
  }

  if (APPLY) {
    const sensorCount = await Product.countDocuments({ tags: "sensor-catalog" });
    console.log("\nDatabase verification:");
    console.log(`  Products tagged sensor-catalog: ${sensorCount}`);
  }

  report.summary = { created, updated, skipped, errors: report.errors.length };
  console.log("\nImport summary:");
  console.log(`  Created: ${created}`);
  console.log(`  Updated: ${updated}`);
  console.log(`  Skipped: ${skipped}`);
  console.log(`  Errors: ${report.errors.length}`);

  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(`\nReport: ${REPORT_PATH}`);

  await mongoose.disconnect();
  console.log("Disconnected.");
}

main().catch(async (error) => {
  console.error("Import failed:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});