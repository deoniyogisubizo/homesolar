"use client";

import { useState, useCallback } from "react";
import { Plus, Minus, Trash2, Sparkles, Zap, Battery, Cpu, Sun, Package, ArrowRight, CheckCircle } from "lucide-react";
import { formatMoneyWithSymbol } from "@/lib/money";

interface ApplianceItem {
  applianceId: string;
  quantity: number;
  dailyHours?: number;
}

interface CalculatorResult {
  dailyConsumptionKwh: number;
  recommendedSystemKw: number;
  panelCount: number;
  batteryCapacityKwh: number;
  inverterSizeKw: number;
  estimatedCost: number;
  budgetTier: "starter" | "standard" | "premium";
  recommendedProducts: Array<{
    productId: string;
    variantSku: string;
    quantity: number;
    role: "panel" | "inverter" | "battery" | "accessory";
    name: string;
    price: number;
    image: string;
  }>;
  tariffSavingsMonthly?: number | null;
  paybackMonths?: number | null;
}

interface ApplianceWithDefaults {
  id: string;
  name: string;
  powerWatts: number;
  dailyHours: number;
  category: string;
  icon: string;
}

const DEFAULT_APPLIANCES: ApplianceWithDefaults[] = [
  { id: "led-bulb-5w", name: "LED Bulb (5W)", powerWatts: 5, dailyHours: 5, category: "Lighting", icon: "lightbulb" },
  { id: "led-bulb-10w", name: "LED Bulb (10W)", powerWatts: 10, dailyHours: 5, category: "Lighting", icon: "lightbulb" },
  { id: "refrigerator-150w", name: "Refrigerator (150W)", powerWatts: 150, dailyHours: 24, category: "Appliances", icon: "home" },
  { id: "freezer-100w", name: "Freezer (100W)", powerWatts: 100, dailyHours: 24, category: "Appliances", icon: "home" },
  { id: "tv-50w", name: "TV (50W)", powerWatts: 50, dailyHours: 4, category: "Electronics", icon: "tv" },
  { id: "laptop-65w", name: "Laptop (65W)", powerWatts: 65, dailyHours: 6, category: "Electronics", icon: "laptop" },
  { id: "phone-charger-10w", name: "Phone Charger (10W)", powerWatts: 10, dailyHours: 4, category: "Electronics", icon: "smartphone" },
  { id: "fan-50w", name: "Fan (50W)", powerWatts: 50, dailyHours: 8, category: "Appliances", icon: "fan" },
  { id: "water-pump-300w", name: "Water Pump (300W)", powerWatts: 300, dailyHours: 2, category: "Appliances", icon: "droplet" },
  { id: "microwave-1000w", name: "Microwave (1000W)", powerWatts: 1000, dailyHours: 0.5, category: "Appliances", icon: "microwave" },
  { id: "iron-1200w", name: "Iron (1200W)", powerWatts: 1200, dailyHours: 0.5, category: "Appliances", icon: "shirt" },
  { id: "washing-machine-500w", name: "Washing Machine (500W)", powerWatts: 500, dailyHours: 1, category: "Appliances", icon: "rotate-ccw" },
];

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  lightbulb: Sun,
  home: Package,
  tv: Package,
  laptop: Cpu,
  smartphone: Battery,
  fan: Zap,
  droplet: Zap,
  microwave: Zap,
  shirt: Zap,
  "rotate-ccw": Zap,
};

function StatCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-[6px] border border-line p-4">
      <div className="flex items-center gap-2 text-muted mb-1">
        {icon}
        <span className="text-[12px] font-medium">{label}</span>
      </div>
      <p className="text-[18px] font-semibold text-ink">{value}</p>
    </div>
  );
}

function ApplianceItemRow({
  item,
  appliance,
  onUpdateQuantity,
  onRemove,
}: {
  item: { applianceId: string; quantity: number; dailyHours?: number };
  appliance: ApplianceWithDefaults;
  onUpdateQuantity: (applianceId: string, delta: number) => void;
  onRemove: (applianceId: string) => void;
}) {
  const Icon = ICONS[appliance.icon] ?? Sun;
  return (
    <div key={item.applianceId} className="flex items-center gap-4 rounded-[6px] border border-line p-3">
      <div className="flex items-center gap-3">
        <Icon className="h-6 w-6 text-brand" />
        <div>
          <p className="font-medium text-ink">{appliance.name}</p>
          <p className="text-[12px] text-muted">{appliance.category} &#8226; {appliance.powerWatts}W \u00D7 {item.dailyHours}h/day</p>
        </div>
      </div>
      <div className="flex items-center gap-2 ml-auto">
        <button
          onClick={() => onUpdateQuantity(item.applianceId, -1)}
          className="h-8 w-8 rounded-[4px] border border-line flex items-center justify-center text-ink hover:bg-tile"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-12 text-center font-medium text-ink">{item.quantity}</span>
        <button
          onClick={() => onUpdateQuantity(item.applianceId, 1)}
          className="h-8 w-8 rounded-[4px] border border-line flex items-center justify-center text-ink hover:bg-tile"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          onClick={() => onRemove(item.applianceId)}
          className="h-8 w-8 rounded-[4px] border border-line flex items-center justify-center text-muted hover:text-danger hover:border-danger transition-colors"
          aria-label={"Remove " + appliance.name}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function AddApplianceButton({ appliance, onAdd, alreadyAdded }: { appliance: ApplianceWithDefaults; onAdd: () => void; alreadyAdded: boolean }) {
  const Icon = ICONS[appliance.icon] ?? Sun;
  return (
    <button
      key={appliance.id}
      onClick={onAdd}
      disabled={alreadyAdded}
      className={`px-3 py-2 rounded-[4px] text-[12px] font-medium transition-colors flex items-center gap-1.5 ${
        alreadyAdded
          ? "bg-tile text-muted cursor-not-allowed"
          : "border border-line text-ink hover:bg-brand-pale hover:border-brand"
      }`}
    >
      <Icon className="h-4 w-4" />
      {appliance.name}
    </button>
  );
}

function ApplianceCatalog({ appliances, onAddAppliance }: { appliances: { applianceId: string; quantity: number }[]; onAddAppliance: (applianceId: string) => void }) {
  return (
    <div className="mt-4 pt-4 border-t border-line">
      <h3 className="text-[14px] font-medium text-ink">Add from catalog</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {DEFAULT_APPLIANCES.map((appliance) => {
          const alreadyAdded = appliances.some((a) => a.applianceId === appliance.id);
          return (
            <AddApplianceButton
              key={appliance.id}
              appliance={appliance}
              onAdd={() => onAddAppliance(appliance.id)}
              alreadyAdded={alreadyAdded}
            />
          );
        })}
      </div>
    </div>
  );
}

function ApplianceList({
  appliances,
  onUpdateQuantity,
  onRemoveAppliance,
  onAddAppliance,
}: {
  appliances: { applianceId: string; quantity: number; dailyHours?: number }[];
  onUpdateQuantity: (applianceId: string, delta: number) => void;
  onRemoveAppliance: (applianceId: string) => void;
  onAddAppliance: (applianceId: string) => void;
}) {
  if (appliances.length === 0) {
    return (
      <p className="text-muted text-center py-4">No appliances added yet. Browse the catalog below.</p>
    );
  }

  return (
    <>
      <div className="mt-4 space-y-3">
        {appliances.map((item) => {
          const appliance = DEFAULT_APPLIANCES.find((a) => a.id === item.applianceId)!;
          return (
            <ApplianceItemRow
              key={item.applianceId}
              item={item}
              appliance={appliance}
              onUpdateQuantity={onUpdateQuantity}
              onRemove={onRemoveAppliance}
            />
          );
        })}
      </div>
      <ApplianceCatalog appliances={appliances} onAddAppliance={onAddAppliance} />
    </>
  );
}

function SystemParameters({
  roofAreaSqm,
  setRoofAreaSqm,
  roofOrientation,
  setRoofOrientation,
  backupHours,
  setBackupHours,
  tariffPerKwh,
  setTariffPerKwh,
  targetMonthlyBill,
  setTargetMonthlyBill,
}: {
  roofAreaSqm: number | "";
  setRoofAreaSqm: (v: number | "") => void;
  roofOrientation: string;
  setRoofOrientation: (v: string) => void;
  backupHours: number;
  setBackupHours: (v: number) => void;
  tariffPerKwh: number;
  setTariffPerKwh: (v: number) => void;
  targetMonthlyBill: number | "";
  setTargetMonthlyBill: (v: number | "") => void;
}) {
  return (
    <div className="rounded-[8px] border border-line bg-white p-6 space-y-4">
      <h2 className="text-[16px] font-semibold text-ink">System parameters</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1">Roof area (m\u00B2)</label>
          <input
            type="number"
            min="1"
            max="1000"
            step="1"
            value={roofAreaSqm}
            onChange={(e) => setRoofAreaSqm(e.target.value === "" ? "" : Number(e.target.value))}
            className="w-full h-10 rounded-[4px] border border-line bg-white px-4 text-ink outline-none placeholder:text-muted focus:border-brand"
            placeholder="Optional"
          />
        </div>
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1">Roof orientation</label>
          <select
            value={roofOrientation}
            onChange={(e) => setRoofOrientation(e.target.value)}
            className="w-full h-10 rounded-[4px] border border-line bg-white px-4 text-ink outline-none focus:border-brand"
          >
            <option value="south">South (optimal)</option>
            <option value="east">East</option>
            <option value="west">West</option>
            <option value="north">North</option>
            <option value="flat">Flat</option>
          </select>
        </div>
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1">Backup hours</label>
          <input
            type="number"
            min="1"
            max="72"
            step="1"
            value={backupHours}
            onChange={(e) => setBackupHours(Number(e.target.value))}
            className="w-full h-10 rounded-[4px] border border-line bg-white px-4 text-ink outline-none focus:border-brand"
          />
        </div>
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1">Tariff (FRw/kWh)</label>
          <input
            type="number"
            min="0"
            max="10000"
            step="1"
            value={tariffPerKwh}
            onChange={(e) => setTariffPerKwh(Number(e.target.value))}
            className="w-full h-10 rounded-[4px] border border-line bg-white px-4 text-ink outline-none focus:border-brand"
          />
        </div>
        <div>
          <label className="block text-[13px] font-medium text-ink mb-1">Target monthly bill (FRw)</label>
          <input
            type="number"
            min="0"
            max="10000000"
            step="1000"
            value={targetMonthlyBill}
            onChange={(e) => setTargetMonthlyBill(e.target.value === "" ? "" : Number(e.target.value))}
            className="w-full h-10 rounded-[4px] border border-line bg-white px-4 text-ink outline-none placeholder:text-muted focus:border-brand"
            placeholder="Optional"
          />
        </div>
      </div>
    </div>
  );
}

interface ResultsPanelProps {
  result: CalculatorResult;
}

function ResultsPanel({ result }: ResultsPanelProps) {
  return (
    <div className="rounded-[8px] border border-line bg-white p-6 sticky top-24">
      <h2 className="text-[18px] font-semibold text-ink flex items-center gap-2">
        <CheckCircle className="h-5 w-5 text-success" />
        Recommended system
      </h2>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <StatCard label="Daily consumption" value={result.dailyConsumptionKwh + " kWh"} icon={<Zap className="h-5 w-5" />} />
        <StatCard label="System size" value={result.recommendedSystemKw + " kW"} icon={<Sun className="h-5 w-5" />} />
        <StatCard label="Panels (550W)" value={result.panelCount + " pcs"} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Battery capacity" value={result.batteryCapacityKwh + " kWh"} icon={<Battery className="h-5 w-5" />} />
        <StatCard label="Inverter size" value={result.inverterSizeKw + " kW"} icon={<Cpu className="h-5 w-5" />} />
        <StatCard label="Budget tier" value={result.budgetTier} icon={<Sparkles className="h-5 w-5" />} />
      </div>

      <div className="mt-6 pt-6 border-t border-line">
        <p className="text-[16px] font-semibold text-ink">
          Estimated cost: <span className="text-brand">{formatMoneyWithSymbol(result.estimatedCost, "FRw")}</span>
        </p>
        {result.tariffSavingsMonthly && (
          <p className="mt-1 text-[13px] text-muted">
            Potential monthly savings: {formatMoneyWithSymbol(result.tariffSavingsMonthly, "FRw")}
          </p>
        )}
        {result.paybackMonths && (
          <p className="mt-1 text-[13px] text-muted">Estimated payback: {result.paybackMonths} months</p>
        )}
      </div>

      <div className="mt-6">
        <h3 className="text-[16px] font-semibold text-ink mb-3">Recommended products</h3>
        <div className="space-y-3">
          {result.recommendedProducts.map((item, index) => (
            <div key={item.productId + "-" + index} className="flex items-center gap-4 rounded-[6px] border border-line p-3">
              <img src={item.image} alt={item.name} width={60} height={60} className="w-14 h-14 rounded-[4px] object-cover" />
              <div className="flex-1 min-w-0">
                <p className="font-medium text-ink truncate">{item.name}</p>
                <p className="text-[12px] text-muted capitalize">{item.role} \u00D7 {item.quantity}</p>
              </div>
              <p className="shrink-0 font-semibold text-ink">{formatMoneyWithSymbol(Number(item.price) * Number(item.quantity), "FRw")}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 pt-6 border-t border-line">
        <button className="w-full h-12 rounded-[6px] bg-brand text-white font-semibold text-[14px] hover:bg-brand-dark flex items-center justify-center gap-2">
          Get quote via WhatsApp
          <ArrowRight className="h-5 w-5" />
        </button>
        <p className="mt-2 text-center text-[12px] text-muted">We&apos;ll send you a detailed quote and follow up on WhatsApp.</p>
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-[8px] border border-dashed border-line bg-tile p-8 text-center sticky top-24">
      <Zap className="h-12 w-12 mx-auto text-muted" />
      <h3 className="mt-4 text-[16px] font-semibold text-ink">Your system recommendation will appear here</h3>
      <p className="mt-2 text-muted">Add appliances and click Calculate system to get started.</p>
    </div>
  );
}

export function SolarCalculator() {
  const [appliances, setAppliances] = useState<ApplianceItem[]>([
    { applianceId: "led-bulb-10w", quantity: 4, dailyHours: 5 },
    { applianceId: "refrigerator-150w", quantity: 1, dailyHours: 24 },
    { applianceId: "tv-50w", quantity: 1, dailyHours: 4 },
    { applianceId: "fan-50w", quantity: 2, dailyHours: 8 },
  ]);
  const [roofAreaSqm, setRoofAreaSqm] = useState<number | "">(50);
  const [roofOrientation, setRoofOrientation] = useState<string>("south");
  const [backupHours, setBackupHours] = useState<number>(6);
  const [tariffPerKwh, setTariffPerKwh] = useState<number>(250);
  const [targetMonthlyBill, setTargetMonthlyBill] = useState<number | "">("");

  const [result, setResult] = useState<CalculatorResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const calculate = useCallback(async () => {
    if (appliances.length === 0) {
      setError("Add at least one appliance");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/calculator/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appliances,
          roofAreaSqm: roofAreaSqm ? Number(roofAreaSqm) : null,
          roofOrientation: roofOrientation || null,
          backupHours,
          tariffPerKwh,
          targetMonthlyBill: targetMonthlyBill ? Number(targetMonthlyBill) : null,
        }),
      });
      const data = await response.json();
      if (data.ok) {
        setResult(data.result as CalculatorResult);
      } else {
        setError(data.error ?? "Calculation failed");
      }
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }, [appliances, roofAreaSqm, roofOrientation, backupHours, tariffPerKwh, targetMonthlyBill]);

  const addAppliance = (applianceId: string) => {
    setAppliances((prev) => {
      const existing = prev.find((a) => a.applianceId === applianceId);
      if (existing) {
        return prev.map((a) => (a.applianceId === applianceId ? { ...a, quantity: a.quantity + 1 } : a));
      }
      return [...prev, { applianceId, quantity: 1 }];
    });
  };

  const updateQuantity = (applianceId: string, delta: number) => {
    setAppliances((prev) =>
      prev
        .map((a) => (a.applianceId === applianceId ? { ...a, quantity: Math.max(1, a.quantity + delta) } : a))
        .filter((a) => a.quantity > 0),
    );
  };

  const removeAppliance = (applianceId: string) => {
    setAppliances((prev) => prev.filter((a) => a.applianceId !== applianceId));
  };

  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_420px]">
      <section className="space-y-6">
        <div className="rounded-[8px] border border-line bg-white p-6">
          <h2 className="text-[16px] font-semibold text-ink flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-brand" />
            Your appliances
          </h2>
          <p className="mt-2 text-[13px] text-muted">Select the appliances you want to power and their daily usage.</p>

          <ApplianceList
            appliances={appliances}
            onUpdateQuantity={updateQuantity}
            onRemoveAppliance={removeAppliance}
            onAddAppliance={addAppliance}
          />
        </div>

        <SystemParameters
          roofAreaSqm={roofAreaSqm}
          setRoofAreaSqm={setRoofAreaSqm}
          roofOrientation={roofOrientation}
          setRoofOrientation={setRoofOrientation}
          backupHours={backupHours}
          setBackupHours={setBackupHours}
          tariffPerKwh={tariffPerKwh}
          setTariffPerKwh={setTariffPerKwh}
          targetMonthlyBill={targetMonthlyBill}
          setTargetMonthlyBill={setTargetMonthlyBill}
        />

        <div className="rounded-[8px] border border-line bg-white p-6">
          <button
            onClick={calculate}
            disabled={loading || appliances.length === 0}
            className="w-full h-12 rounded-[6px] bg-brand text-white font-semibold text-[14px] hover:bg-brand-dark disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {loading ? "Calculating..." : "Calculate system"}
            <Zap className="h-5 w-5" />
          </button>
          {error && <p className="mt-3 text-danger text-[13px]">{error}</p>}
        </div>
      </section>

      <section className="space-y-6">
        {result ? <ResultsPanel result={result as CalculatorResult} /> : <EmptyState />}
      </section>
    </div>
  );
}