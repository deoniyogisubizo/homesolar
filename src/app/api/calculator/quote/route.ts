import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import { Product } from "@/models/Product";
import { Appliance } from "@/models/Appliance";

const SYSTEM_LOSSES = 0.15;
const BATTERY_DOD = 0.8;
const INVERTER_OVERSIZE = 1.25;

async function getApplianceCatalog(): Promise<Array<{ _id: Types.ObjectId; powerWatts: number; dailyHours: number }>> {
  const appliances = await Appliance.find({ active: true }).select("_id powerWatts dailyHours").lean();
  return appliances.map((a) => ({ _id: a._id, powerWatts: a.powerWatts, dailyHours: a.dailyHours }));
}

function calculateDailyConsumption(
  appliances: Array<{ applianceId: Types.ObjectId; quantity: number; dailyHours?: number }>,
  catalog: Map<string, { powerWatts: number; dailyHours: number }>,
): number {
  let totalWh = 0;
  for (const item of appliances) {
    const cat = catalog.get(item.applianceId.toString());
    if (!cat) continue;
    const hours = item.dailyHours ?? cat.dailyHours;
    totalWh += cat.powerWatts * hours * item.quantity;
  }
  return totalWh / 1000; // kWh
}

function recommendSystem(dailyConsumptionKwh: number, backupHours: number, peakSunHours = 5): {
  systemKw: number;
  panelCount: number;
  batteryKwh: number;
  inverterKw: number;
} {
  const systemKw = dailyConsumptionKwh / (peakSunHours * (1 - SYSTEM_LOSSES));
  const panelWatts = 550;
  const panelCount = Math.ceil((systemKw * 1000) / panelWatts);
  const batteryKwh = (dailyConsumptionKwh * backupHours) / BATTERY_DOD;
  const inverterKw = systemKw * INVERTER_OVERSIZE;
  return { systemKw: Math.round(systemKw * 10) / 10, panelCount, batteryKwh: Math.round(batteryKwh * 10) / 10, inverterKw: Math.round(inverterKw * 10) / 10 };
}

async function selectProducts(
  systemKw: number,
  batteryKwh: number,
  inverterKw: number,
): Promise<Array<{ productId: Types.ObjectId; variantSku: string; quantity: number; role: "panel" | "inverter" | "battery" | "accessory" }>> {
  const [panels, inverters, batteries, accessories] = await Promise.all([
    Product.find({ category: "solar-panels", publishStatus: "active" }).select("_id variants price").lean(),
    Product.find({ category: "inverters", publishStatus: "active" }).select("_id variants price").lean(),
    Product.find({ category: "batteries", publishStatus: "active" }).select("_id variants price").lean(),
    Product.find({ category: "accessories", publishStatus: "active" }).select("_id variants price").lean(),
  ]);

  const result: Array<{ productId: Types.ObjectId; variantSku: string; quantity: number; role: "panel" | "inverter" | "battery" | "accessory" }> = [];

  // Panels: use default 550W panel variant
  const panel = panels.find((p) => p.variants.some((v) => v.size === "550w"));
  if (panel) {
    const variant = panel.variants.find((v) => v.size === "550w")!;
    const count = Math.ceil((systemKw * 1000) / 550);
    result.push({ productId: panel._id, variantSku: variant.sku, quantity: count, role: "panel" });
  }

  // Inverter: find one close to inverterKw
  const inverter = inverters
    .map((p) => {
      const v = p.variants.find((v) => v.size && parseFloat(v.size) >= inverterKw);
      return v ? { product: p, variant: v, size: parseFloat(v.size!) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a!.size - inverterKw) - (b!.size - inverterKw))[0];
  if (inverter) {
    result.push({ productId: inverter.product._id, variantSku: inverter.variant.sku, quantity: 1, role: "inverter" });
  }

  // Battery: find LiFePO4 close to batteryKwh
  const battery = batteries
    .map((p) => {
      const v = p.variants.find((v) => v.size && parseFloat(v.size) >= batteryKwh);
      return v ? { product: p, variant: v, size: parseFloat(v.size!) } : null;
    })
    .filter(Boolean)
    .sort((a, b) => (a!.size - batteryKwh) - (b!.size - batteryKwh))[0];
  if (battery) {
    result.push({ productId: battery.product._id, variantSku: battery.variant.sku, quantity: 1, role: "battery" });
  }

  // Accessories: cable, MC4, etc.
  const cable = accessories.find((p) => p.variants.some((v) => v.sku.includes("CABLE")));
  if (cable) {
    result.push({ productId: cable._id, variantSku: cable.variants[0].sku, quantity: 1, role: "accessory" });
  }

  return result;
}

function estimateCost(products: Array<{ productId: Types.ObjectId; variantSku: string; quantity: number }>, productMap: Map<string, { variants: Array<{ sku: string; price: number }> }>): number {
  let total = 0;
  for (const item of products) {
    const product = productMap.get(item.productId.toString());
    if (!product) continue;
    const variant = product.variants.find((v) => v.sku === item.variantSku);
    if (variant) total += variant.price * item.quantity;
  }
  return Math.round(total * 100) / 100;
}

function determineBudgetTier(cost: number): "starter" | "standard" | "premium" {
  if (cost < 500000) return "starter";
  if (cost < 1500000) return "standard";
  return "premium";
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const { appliances, backupHours, tariffPerKwh } = body as {
      appliances: Array<{ applianceId: string; quantity: number; dailyHours?: number }>;
      roofAreaSqm?: number | null;
      roofOrientation?: string | null;
      backupHours: number;
      tariffPerKwh: number;
      targetMonthlyBill?: number | null;
    };

    if (!Array.isArray(appliances) || appliances.length === 0) {
      return NextResponse.json({ ok: false, error: "At least one appliance is required" }, { status: 400 });
    }

    await connectToDatabase();

    const catalog = new Map((await getApplianceCatalog()).map((a) => [a._id.toString(), { powerWatts: a.powerWatts, dailyHours: a.dailyHours }]));

    const applianceItems = appliances.map((a) => ({
      applianceId: new Types.ObjectId(a.applianceId),
      quantity: a.quantity,
      dailyHours: a.dailyHours,
    }));

    const dailyConsumptionKwh = calculateDailyConsumption(applianceItems, catalog);
    const { systemKw, panelCount, batteryKwh, inverterKw } = recommendSystem(dailyConsumptionKwh, backupHours);

    const recommendedProducts = await selectProducts(systemKw, batteryKwh, inverterKw);
    const productIds = recommendedProducts.map((p) => p.productId);
    const productDocs = await Product.find({ _id: { $in: productIds } }).select("_id variants").lean();
    const productMap = new Map(productDocs.map((p) => [p._id.toString(), { variants: p.variants }]));

    const estimatedCost = estimateCost(recommendedProducts, productMap);
    const budgetTier = determineBudgetTier(estimatedCost);

    const tariffSavingsMonthly = dailyConsumptionKwh * 30 * tariffPerKwh;
    const paybackMonths = tariffSavingsMonthly > 0 ? Math.round(estimatedCost / tariffSavingsMonthly) : null;

    const result = {
      dailyConsumptionKwh: Math.round(dailyConsumptionKwh * 100) / 100,
      recommendedSystemKw: systemKw,
      panelCount,
      batteryCapacityKwh: batteryKwh,
      inverterSizeKw: inverterKw,
      estimatedCost,
      budgetTier,
      recommendedProducts: recommendedProducts.map((p) => ({
        productId: p.productId,
        variantSku: p.variantSku,
        quantity: p.quantity,
        role: p.role,
      })),
      tariffSavingsMonthly: Math.round(tariffSavingsMonthly * 100) / 100,
      paybackMonths,
    };

    return NextResponse.json({ ok: true, result });
  } catch (e) {
    console.error("Calculator quote error:", e);
    return NextResponse.json({ ok: false, error: "Failed to calculate quote" }, { status: 500 });
  }
}