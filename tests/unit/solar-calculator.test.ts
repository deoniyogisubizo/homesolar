import { describe, expect, it } from "vitest";

/**
 * Pure calculation logic from the solar calculator API route, extracted here
 * so the formulas can be property-tested without a database.
 */

const SYSTEM_LOSSES = 0.15;
const BATTERY_DOD = 0.8;
const INVERTER_OVERSIZE = 1.25;

function calculateDailyConsumption(
  appliances: Array<{ powerWatts: number; dailyHours: number; quantity: number }>,
): number {
  let totalWh = 0;
  for (const item of appliances) {
    totalWh += item.powerWatts * item.dailyHours * item.quantity;
  }
  return totalWh / 1000;
}

function recommendSystem(dailyConsumptionKwh: number, backupHours: number, peakSunHours = 5) {
  const systemKw = dailyConsumptionKwh / (peakSunHours * (1 - SYSTEM_LOSSES));
  const panelCount = Math.ceil((systemKw * 1000) / 550);
  const batteryKwh = (dailyConsumptionKwh * backupHours) / BATTERY_DOD;
  const inverterKw = systemKw * INVERTER_OVERSIZE;
  return {
    systemKw: Math.round(systemKw * 10) / 10,
    panelCount,
    batteryKwh: Math.round(batteryKwh * 10) / 10,
    inverterKw: Math.round(inverterKw * 10) / 10,
  };
}

function determineBudgetTier(cost: number): "starter" | "standard" | "premium" {
  if (cost < 500000) return "starter";
  if (cost < 1500000) return "standard";
  return "premium";
}

describe("solar calculator formulas", () => {
  it("computes daily consumption from appliance list", () => {
    const result = calculateDailyConsumption([
      { powerWatts: 10, dailyHours: 5, quantity: 4 },
      { powerWatts: 150, dailyHours: 24, quantity: 1 },
    ]);
    expect(result).toBe(3.8); // 200 Wh + 3600 Wh
  });

  it("handle zero appliances", () => {
    expect(calculateDailyConsumption([])).toBe(0);
  });

  it("recommends system size with peak sun hours", () => {
    const result = recommendSystem(3.8, 6);
    // 3.8 / (5 * 0.85) = 0.894 kW
    expect(result.systemKw).toBeCloseTo(0.9, 1);
    expect(result.panelCount).toBe(2);
    expect(result.batteryKwh).toBeCloseTo(28.5, 1);
    expect(result.inverterKw).toBeCloseTo(1.1, 1);
  });

  it("increases panel count with consumption", () => {
    const small = recommendSystem(1, 4);
    const large = recommendSystem(10, 4);
    expect(large.panelCount).toBeGreaterThan(small.panelCount);
    expect(large.batteryKwh).toBeGreaterThan(small.batteryKwh);
  });

  it("determines budget tiers", () => {
    expect(determineBudgetTier(100000)).toBe("starter");
    expect(determineBudgetTier(800000)).toBe("standard");
    expect(determineBudgetTier(2000000)).toBe("premium");
  });

  it("system output is always positive for positive input", () => {
    for (const consumption of [0.5, 1.5, 3.8, 7.2, 12.5]) {
      const result = recommendSystem(consumption, 6);
      expect(result.systemKw).toBeGreaterThan(0);
      expect(result.panelCount).toBeGreaterThanOrEqual(1);
      expect(result.batteryKwh).toBeGreaterThan(0);
      expect(result.inverterKw).toBeGreaterThan(0);
    }
  });

  it("backup hours scale battery capacity linearly", () => {
    const short = recommendSystem(5, 4);
    const long = recommendSystem(5, 8);
    expect(long.batteryKwh).toBeCloseTo(short.batteryKwh * 2, 1);
  });
});