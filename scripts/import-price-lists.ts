import dotenv from "dotenv";
import fs from "node:fs";
import mongoose from "mongoose";
import XLSX from "xlsx";
import { Category } from "../src/models/Category";
import { Product } from "../src/models/Product";
import { PRODUCT_PLACEHOLDER_IMAGE } from "../src/lib/product-image";

dotenv.config({ path: ".env.local" });

const FILE_A = "dataset/Electronic_Components_Price_List.xlsx";
const FILE_B = "dataset/Electronic_Components_Price_List(1).xlsx";
const PLACEHOLDER_IMAGE = PRODUCT_PLACEHOLDER_IMAGE;
const SOURCE_DATE = "02/12/2026";
const APPLY = !process.argv.includes("--dry-run");
const REPORT_PATH = APPLY
  ? "/tmp/opencode/price-list-import-report.json"
  : "/tmp/opencode/price-list-import-report-dry-run.json";

type Source = "A" | "B";

type PriceItem = {
  source: Source;
  sourceRow: number;
  sourceNo: string;
  rawPart: string;
  part: string;
  drawer: string;
  section: string;
  price: number | null;
  wholesale: number | null;
  notes: string;
  categorySlug: string;
  name: string;
  key: string;
  draft: boolean;
  flags: string[];
};

type MergedItem = PriceItem & {
  sources: Source[];
  sourceRows: number[];
  sourceEntries: Array<{ source: Source; row: number }>;
  drawers: string[];
  notesList: string[];
  flags: string[];
};

type CategoryLean = {
  _id: mongoose.Types.ObjectId;
  name: string;
  slug: string;
  image: string;
};

const CATEGORY_LABELS: Record<string, string> = {
  accessories: "Accessories",
  "diodes-rectifiers": "Diodes / Rectifiers",
  igbts: "IGBTs / transistors",
  "integrated-circuits": "Integrated Circuits",
  "logic-ics": "Logic ICs",
  mosfets: "MOSFETs",
  "memory-ics": "Memory ICs",
  "optoelectronics-sensors": "Optoelectronics / Sensors",
  potentiometers: "Potentiometers",
  resistors: "Resistors",
  switches: "Switches",
  transistors: "Transistors",
};

// The legacy catalog stored SHS-0049 as "12K OHM" without a wattage, but it
// belongs to the 2W resistor group and matches price list B's "12K 2W".
const EXISTING_RESISTOR_WATT_OVERRIDES: Record<string, number> = {
  "SHS-0049": 2,
};

// Price list B's bare "10K" sits in the 6C/R4C4 drawer beside the 12K 2W and
// 100Ω/2W parts and matches the existing 10K 2W stock. File A's 10K at A3-3.3
// is a separate 1/4W resistor and must not be merged with it.
const SOURCE_RESISTOR_WATT_OVERRIDES: Record<string, number> = {
  "B|6C / R4 C4|10K": 2,
};

const EXISTING_NAME_OVERRIDES: Record<string, string> = {
  "SHS-0049": "12KΩ 2W Fixed Resistor",
  "SHS-0068": "10KΩ 2W Fixed Resistor",
};

const FILE_A_TRANSISTORS = new Set([
  "BD136",
  "A92",
  "A42",
  "2N2907",
  "A970",
  "A733",
  "D669A",
  "2N5551",
  "2N5401",
  "MPS44",
  "C2060",
  "BC337",
  "MJE15032",
  "MJE15033",
  "A1837",
  "BD243",
  "BC327",
  "TIP41",
  "C4793",
  "D880",
  "D2012",
  "BD244C",
  "B857",
  "D1133",
  "B1375",
]);

const FILE_A_MOSFETS = new Set(["IRFPC50", "IRF740", "IRFZ44", "IRF3205", "IRF830"]);

const FILE_A_LOGIC = new Set([
  "74LS32",
  "74LS148",
  "74LS73",
  "74LS137",
  "74LS139",
  "CD4094",
  "HCF4066",
  "CD4051",
  "CD4052",
  "CD4070",
  "CD4046",
  "CD4060",
  "HCF4053",
  "CD4017",
  "CD4069",
]);

const TV_VERTICAL = /^(TDA8172|TA8403K|TA8427|TA8445|AN5539)$/i;
const AUDIO_IC =
  /^(TDA8571|TA8207K|TA2003?|BA5406|BA5412|BA5415|BA5417|LA4262|LA4445|LA4725|LM3886|LM386|AN7115|AN7522|MIX2018|LTK5112|LTK5328|HAA9802|CS3817EO|UPC1316|KA8206B|TBA810|TPA311\w*)$/i;
const SMPS_IC =
  /^(TNY|TOP|STR|CQ0765|5M0265R|44608P40|MC44603|MR4020|3B0365|3BD365J|A6259|VIPER22|LNK304GN|FAN7601|SK8050S)/i;
const PWM_IC = /^(TL494|UC3842|UC3844|UC3845|SG3524|KA3525|KA7500)$/i;
const REGULATOR_IC = /^(L78|L79|LM317|LM337|LM338|LM2576|LM2596|KA78R05|BA50BC0)/i;
const OPAMP_IC = /^(TL071|TL072|TL084|TLC272|NE5532|JRC4558|CA3130|CA3140|LM358|LM324|UA741)/i;
const COMPARATOR_IC = /^(LM311|LM339|LM393)/i;
const TIMER_IC = /^(NE555|NE556)$/i;
const DARLINGTON_IC = /^(ULN2003|ULN2803)$/i;
const MOTOR_DRIVER_IC = /^L293D$/i;
const DISPLAY_DRIVER_IC = /^LM3914/i;
const GATE_DRIVER_IC = /^FAN7392/i;
const MCU_IC = /^(PIC16F877A|ATMEGA328DIP)$/i;
const RTC_IC = /^DS1307/i;
const VOLTAGE_REF_IC = /^TL431/i;
const AUDIO_PROTECTION_IC = /^C1237/i;
const OLD_RADIO_IC = /^TA2003/i;

const clean = (value: unknown): string => String(value ?? "").replace(/\s+/g, " ").trim();

const parsePrice = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(String(value).replace(/,/g, "").trim());
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : null;
};

const normalizePart = (value: string): string =>
  value
    .toUpperCase()
    .replace(/Ω/g, "R")
    .replace(/µ/g, "U")
    .replace(/[^A-Z0-9.]+/g, "");

const formatNumber = (value: number): string => new Intl.NumberFormat("en-US").format(value);

const slugify = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

const generateSlug = (name: string, sku: string): string => `${slugify(name)}-${sku.toLowerCase()}`;

/** Parse a resistor label such as 1Ω, 1KΩ/1W, 620R/1W, 20K/0.5W or 12K 2W. */
function parseResistor(raw: string): { value: string; watt: number } | null {
  let value = raw.toUpperCase().replace(/Ω/g, "R").replace(/\s+/g, "").replace(/\?/g, "");
  let watt = 0.25;

  const slashWatt = value.match(/(?:^|\/)([0-9.]+)W$/);
  if (slashWatt) {
    watt = Number(slashWatt[1]);
    value = value.slice(0, slashWatt.index);
  } else {
    const joinedWatt = value.match(/^([0-9.]+[RKM])([0-9.]+)W$/);
    if (joinedWatt) {
      value = joinedWatt[1];
      watt = Number(joinedWatt[2]);
    }
  }

  value = value.replace(/\/+$/, "");
  value = value.replace(/^([0-9.]+)([KM])R$/, "$1$2");
  value = value.replace(/^([0-9.]+)([KM])OHM$/, "$1$2");
  value = value.replace(/^([0-9.]+)OHM$/, "$1R");

  if (!/^[0-9.]+[RKM]?$/.test(value)) return null;
  if (/^[0-9.]+$/.test(value)) value += "R";
  return { value, watt };
}

const formatResistance = (value: string): string => {
  if (value.endsWith("R")) return `${value.slice(0, -1)}Ω`;
  if (value.endsWith("K")) return `${value.slice(0, -1)}KΩ`;
  if (value.endsWith("M")) return `${value.slice(0, -1)}MΩ`;
  return `${value}Ω`;
};

const wattLabel = (watt: number): string => {
  if (watt === 0.25) return "1/4W";
  if (watt === 0.5) return "0.5W";
  return `${watt}W`;
};

function parseZener(raw: string): { voltage: string; watt: number } | null {
  const match = raw.match(/^([0-9.]+)\s*V\s*(?:ZD|VZ)(?:\s*([0-9.]+)\s*W)?/i);
  if (!match) return null;
  return { voltage: match[1], watt: match[2] ? Number(match[2]) : 0.5 };
}

function parseCapacitor(raw: string): { capacitance: string; voltage: string } | null {
  const match = raw.match(/([0-9.]+)\s*[µu]F\s*\/?\s*([0-9.]+)\s*V/i);
  if (!match) return null;
  return { capacitance: match[1], voltage: match[2] };
}

function parseVariableResistor(raw: string): string | null {
  if (!/\bVAR\b/i.test(raw) || /VARIABLE\s+CAPACITOR/i.test(raw)) return null;
  const value = raw.replace(/\bVAR\b/i, "").trim();
  return value || null;
}

function sourceLabel(source: Source): string {
  return source === "A" ? "Price list A" : "Price list B";
}

function categoryFor(part: string, source: Source, drawer: string, section: string): string {
  const p = clean(part);
  const upper = p.toUpperCase();

  if (source === "A") {
    if (/^A[123]-/.test(drawer)) return "resistors";
    if (/^B1-1\./.test(drawer)) return "resistors";
    if (drawer === "B1-2.1" || drawer === "B1-2.2" || drawer === "B1-2.3" || drawer === "B1-2.4") return "resistors";
    if (drawer === "B1-3.1" || drawer === "B1-3.2" || drawer === "B1-3.3" || drawer === "B1-4.2") return "resistors";
    if (FILE_A_TRANSISTORS.has(upper)) return "transistors";
    if (FILE_A_MOSFETS.has(upper)) return "mosfets";
    if (FILE_A_LOGIC.has(upper)) return "logic-ics";
    if (upper === "24C16") return "memory-ics";
    if (upper === "LM35") return "optoelectronics-sensors";
    if (upper.startsWith("DB-3")) return "diodes-rectifiers";
    return "integrated-circuits";
  }

  if (section === "Logic IC") return "logic-ics";
  if (section === "Transistors") return "transistors";
  if (section === "Voltage regulators") return "integrated-circuits";
  if (section === "Zener / diodes") return "diodes-rectifiers";

  if (section === "Power semiconductors") {
    if (/^(BTA|BT137|BT151)/.test(upper)) return "igbts";
    if (/^(IRG|RJP|30F124|30J124|30G122)/.test(upper)) return "igbts";
    if (/^(IRF|IRFB|IRFP|IRFZ|IRFPC|IXT|NCEP|CRSS|FB52|50N06|20N60)/.test(upper)) return "mosfets";
    if (/^TIP/.test(upper)) return "transistors";
    if (/^(RURP|U1560)/.test(upper)) return "diodes-rectifiers";
    if (/^BA50BC0/.test(upper)) return "integrated-circuits";
    return "integrated-circuits";
  }

  if (section === "IC / MOSFET") {
    if (/^IXGP/.test(upper)) return "igbts";
    if (/^(IRF|IRFP|IRFZ|IRFPC|IXT|K4145|33N25|10N60)/.test(upper)) return "mosfets";
    if (/^3BD365J/.test(upper)) return "integrated-circuits";
    if (/^CODE\s+ITAGARAGARA/.test(upper)) return "accessories";
    return "integrated-circuits";
  }

  if (section === "Capacitors / display / IC") {
    if (/^S(8550|8050)$/.test(upper)) return "transistors";
    if (/^TA8207K/.test(upper)) return "integrated-circuits";
    return "accessories";
  }

  if (section === "Sensors / IC / electronics") {
    if (/^2N2646/.test(upper)) return "transistors";
    if (/^(ULTRASONIC|SOUND SENSOR|RECEIVER)/.test(upper)) return "optoelectronics-sensors";
    if (/^REED/.test(upper)) return "switches";
    if (/^HY4008/.test(upper)) return "mosfets";
    return "integrated-circuits";
  }

  if (section === "Sensors / LED / accessories") {
    if (/FUSE/.test(upper)) return "accessories";
    if (/^IC SOCKET/.test(upper)) return "accessories";
    if (/^(SAP15|STA03)/.test(upper)) return "transistors";
    return "accessories";
  }

  if (section === "Fuse / IC / transistor") {
    if (/^FUSE/.test(upper)) return "accessories";
    if (/^TC4093/.test(upper)) return "logic-ics";
    if (/^(B772|MJE)/.test(upper)) return "transistors";
    return "integrated-circuits";
  }

  if (section === "Variable resistors / IC / resistors") {
    if (/^C2500/.test(upper)) return "transistors";
    if (/^TA8445/.test(upper)) return "integrated-circuits";
    if (/^4N25/.test(upper)) return "optoelectronics-sensors";
    if (/\bVAR\b/i.test(p) && !/VARIABLE\s+CAPACITOR/i.test(p)) return "potentiometers";
    if (/^VARIABLE CAPACITOR/.test(upper)) return "accessories";
    return "resistors";
  }

  if (section === "Logic / analog IC") {
    if (/^(CD4|TC4|74|HCF4)/.test(upper)) return "logic-ics";
    return "integrated-circuits";
  }

  return "integrated-circuits";
}

function resistorWattFor(source: Source, drawer: string, part: string, fallback: number): number {
  return SOURCE_RESISTOR_WATT_OVERRIDES[`${source}|${drawer}|${normalizePart(part)}`] ?? fallback;
}

function keyFor(item: Omit<PriceItem, "key" | "name" | "categorySlug" | "draft" | "flags">): string {
  const part = item.part;
  const resistor = parseResistor(part);
  if (
    resistor &&
    (item.source === "A" || /resistor/i.test(item.section) || /resistor/i.test(item.drawer) || /^\d+(\.\d+)?\s*(K|M|R|Ω)/i.test(part))
  ) {
    if (!/(POT|VAR|NTC|THERMISTOR)/i.test(part)) {
      const watt = resistorWattFor(item.source, item.drawer, part, resistor.watt);
      return `RESISTOR|${resistor.value}|${watt}`;
    }
  }

  const zener = parseZener(part);
  if (zener) return `ZENER|${zener.voltage}|${zener.watt}`;

  const capacitor = parseCapacitor(part);
  if (capacitor) return `CAPACITOR|${capacitor.capacitance}|${capacitor.voltage}`;

  const variable = parseVariableResistor(part);
  if (variable) {
    const parsed = parseResistor(variable);
    return `POT|${parsed ? parsed.value : normalizePart(variable)}`;
  }

  if (/^(UNREADABLE|CODE ITAGARAGARA)/i.test(part)) {
    return `UNIDENTIFIED|${item.source}|${normalizePart(item.drawer)}`;
  }
  if (/^10Ω 47K\?$/i.test(part) || /^10R 47K\?$/i.test(part)) {
    return `UNIDENTIFIED|${item.source}|${normalizePart(item.drawer)}`;
  }

  return `PART|${normalizePart(part)}`;
}

function buildName(part: string, categorySlug: string, source: Source, drawer: string): string {
  const resistor = parseResistor(part);
  const zener = parseZener(part);
  const capacitor = parseCapacitor(part);
  const variable = parseVariableResistor(part);

  if (categorySlug === "resistors") {
    if (/NTC|THERMISTOR/i.test(part)) return `${part} Thermistor`;
    if (resistor) {
      const watt = resistorWattFor(source, drawer, part, resistor.watt);
      return `${formatResistance(resistor.value)} ${wattLabel(watt)} Resistor`;
    }
    return `Unidentified Resistor (drawer ${drawer || "unknown"})`;
  }

  if (categorySlug === "potentiometers") {
    if (variable) {
      const parsed = parseResistor(variable);
      return `${parsed ? formatResistance(parsed.value) : variable} Variable Resistor`;
    }
    return `${part} Potentiometer`;
  }

  if (categorySlug === "diodes-rectifiers") {
    if (zener) return `${zener.voltage}V Zener Diode${zener.watt === 1 ? " 1W" : ""}`;
    if (/^DB-3/i.test(part)) return "DB-3 DIAC";
    if (/^1N4148/i.test(part)) return "1N4148 Signal Diode";
    if (/^1N400[0-9]/i.test(part)) return `${part} Rectifier Diode`;
    if (/^(RURP|U1560)/i.test(part)) return `${part} Ultrafast Rectifier Diode`;
    return `${part} Diode`;
  }

  if (categorySlug === "igbts") {
    if (/^BTA|^BT137/i.test(part)) return `${part} Triac`;
    if (/^BT151/i.test(part)) return `${part} Thyristor`;
    if (/^(IRG|IXGP|RJP|30F124|30J124|30G122)/i.test(part)) return `${part} IGBT`;
    return `${part} Power Semiconductor`;
  }

  if (categorySlug === "mosfets") return `${part} Power MOSFET`;
  if (categorySlug === "logic-ics") return `${part} Logic IC`;
  if (categorySlug === "memory-ics") return `${part} EEPROM Memory IC`;

  if (categorySlug === "transistors") {
    if (/^SAP15/i.test(part)) return "SAP15N/P Darlington Power Transistor";
    if (/^TIP/i.test(part)) return `${part} Power Transistor`;
    return `${part} Transistor`;
  }

  if (categorySlug === "optoelectronics-sensors") {
    if (/^ULTRASONIC/i.test(part)) return "Ultrasonic Sensor";
    if (/^SOUND SENSOR/i.test(part)) return "Sound Sensor";
    if (/^RECEIVER/i.test(part)) return "Wireless Receiver / Transmitter Module";
    if (/^4N25/i.test(part)) return "4N25 Optocoupler";
    if (/^LM35/i.test(part)) return "LM35 Temperature Sensor";
    return `${part} Sensor`;
  }

  if (categorySlug === "switches") {
    if (/^REED/i.test(part)) return "Reed Switch / Vibration Sensor";
    return `${part} Switch`;
  }

  if (categorySlug === "accessories") {
    if (/^CODE ITAGARAGARA/i.test(part)) return `Unidentified Component (drawer ${drawer || "unknown"})`;
    if (capacitor) return `${capacitor.capacitance}µF ${capacitor.voltage}V Capacitor`;
    if (/VARIABLE CAPACITOR/i.test(part)) return "Variable Capacitor";
    if (/^IC SOCKET/i.test(part)) return "IC Socket";
    if (/^RY240FUSE10A$/i.test(part)) return "RY240 10A Fuse";
    if (/FUSE/i.test(part)) return /^FUSE/i.test(part) ? part : `${part} Fuse`;
    return `${part} Accessory`;
  }

  // Integrated circuits
  if (TV_VERTICAL.test(part)) return `${part} TV Vertical Deflection IC`;
  if (OLD_RADIO_IC.test(part)) return `${part} Radio IC`;
  if (AUDIO_IC.test(part)) return `${part} Audio Amplifier IC`;
  if (SMPS_IC.test(part)) return `${part} SMPS Controller IC`;
  if (PWM_IC.test(part)) return `${part} PWM Controller IC`;
  if (REGULATOR_IC.test(part)) return `${part} Voltage Regulator`;
  if (OPAMP_IC.test(part)) return `${part} Operational Amplifier IC`;
  if (COMPARATOR_IC.test(part)) return `${part} Comparator IC`;
  if (TIMER_IC.test(part)) return `${part} Timer IC`;
  if (DARLINGTON_IC.test(part)) return `${part} Darlington Array IC`;
  if (MOTOR_DRIVER_IC.test(part)) return `${part} Motor Driver IC`;
  if (DISPLAY_DRIVER_IC.test(part)) return `${part} Display Driver IC`;
  if (GATE_DRIVER_IC.test(part)) return `${part} Gate Driver IC`;
  if (MCU_IC.test(part)) return `${part} Microcontroller IC`;
  if (/DS1307/i.test(part)) return "DS1307 Real-Time Clock IC";
  if (RTC_IC.test(part)) return `${part} Real-Time Clock IC`;
  if (VOLTAGE_REF_IC.test(part)) return `${part} Voltage Reference IC`;
  if (AUDIO_PROTECTION_IC.test(part)) return `${part} Audio Protection IC`;
  return `${part} Integrated Circuit`;
}

function draftReason(part: string, price: number | null): string | null {
  if (price === null || price <= 0) return "Price is missing in the source file.";
  if (/^UNREADABLE$/i.test(part)) return "Source label is unreadable.";
  if (/^CODE ITAGARAGARA$/i.test(part)) return "Source code is unreadable.";
  if (/^10Ω 47K\?$/i.test(part) || /^10R 47K\?$/i.test(part)) return "Source label contains two values: 10Ω 47K?";
  return null;
}

function parseFileA(): PriceItem[] {
  const wb = XLSX.readFile(FILE_A);
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" }) as unknown[][];
  const items: PriceItem[] = [];

  for (let i = 5; i < rows.length; i += 1) {
    const row = rows[i];
    const rawPart = clean(row[2]);
    if (!rawPart) continue;
    const drawer = clean(row[1]);
    const price = parsePrice(row[4]);
    const wholesale = parsePrice(row[3]);
    const notes = clean(row[5]);
    const part = rawPart;
    const categorySlug = categoryFor(part, "A", drawer, "");
    const reason = draftReason(part, price);
    const flags: string[] = [];
    if (reason) flags.push(reason);
    if (/\?/.test(part)) flags.push("Source value contains a question mark; verify before sale.");
    if (notes) flags.push(notes);

    const base = {
      source: "A" as const,
      sourceRow: i + 1,
      sourceNo: clean(row[0]),
      rawPart,
      part,
      drawer,
      section: "",
      price,
      wholesale,
      notes,
    };

    items.push({
      ...base,
      categorySlug,
      key: keyFor(base),
      name: buildName(part, categorySlug, "A", drawer),
      draft: Boolean(reason),
      flags,
    });
  }

  return items;
}

function parseFileB(): PriceItem[] {
  const wb = XLSX.readFile(FILE_B);
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: "" }) as unknown[][];
  const items: PriceItem[] = [];

  for (let i = 4; i < rows.length; i += 1) {
    const row = rows[i];
    const rawPart = clean(row[1]);
    if (!rawPart) continue;
    const section = clean(row[2]);
    const price = parsePrice(row[3]);
    const drawer = clean(row[4]);
    const notes = clean(row[5]);
    const part = rawPart;
    const categorySlug = categoryFor(part, "B", drawer, section);
    const reason = draftReason(part, price);
    const flags: string[] = [];
    if (reason) flags.push(reason);
    if (/genzura|yasibamye|yanditse|260/i.test(notes)) flags.push(notes);

    const base = {
      source: "B" as const,
      sourceRow: i + 1,
      sourceNo: clean(row[0]),
      rawPart,
      part,
      drawer,
      section,
      price,
      wholesale: null,
      notes,
    };

    items.push({
      ...base,
      categorySlug,
      key: keyFor(base),
      name: buildName(part, categorySlug, "B", drawer),
      draft: Boolean(reason),
      flags,
    });
  }

  return items;
}

function mergeItems(items: PriceItem[]): MergedItem[] {
  const groups = new Map<string, PriceItem[]>();
  for (const item of items) {
    const group = groups.get(item.key) ?? [];
    group.push(item);
    groups.set(item.key, group);
  }

  const merged: MergedItem[] = [];
  for (const [key, group] of groups) {
    const first = group[0];
    const prices = group.map((item) => item.price).filter((price): price is number => price !== null && price > 0);
    const price = prices.length ? Math.max(...prices) : null;
    const allNotes = [...new Set(group.map((item) => item.notes).filter(Boolean))];
    const allFlags = [...new Set(group.flatMap((item) => item.flags).filter(Boolean))];
    const drawers = [...new Set(group.map((item) => item.drawer).filter(Boolean))];
    const sources = [...new Set(group.map((item) => item.source))];
    const sourceRows = group.map((item) => item.sourceRow);
    const sourceEntries = group.map((item) => ({ source: item.source, row: item.sourceRow }));
    const draft = group.some((item) => item.draft) || price === null;
    const categorySlug = first.categorySlug;
    const name = buildName(first.part, categorySlug, first.source, drawers[0] ?? first.drawer);

    merged.push({
      ...first,
      key,
      price,
      draft,
      name,
      categorySlug,
      sources,
      sourceRows,
      sourceEntries,
      drawers,
      notesList: allNotes,
      flags: allFlags,
    });
  }

  return merged.sort((a, b) => {
    const sourceOrder = a.source === b.source ? 0 : a.source === "A" ? -1 : 1;
    return sourceOrder || a.sourceRow - b.sourceRow;
  });
}

function modelValueFor(item: MergedItem): string {
  const resistor = parseResistor(item.part);
  if (!resistor) return item.part;
  const watt = resistorWattFor(item.source, item.drawer, item.part, resistor.watt);
  if (watt !== 0.25 && !/[0-9.]+W$/i.test(item.part.trim())) {
    return `${item.part} ${wattLabel(watt)}`;
  }
  return item.part;
}

function specsFor(item: MergedItem): Array<{ label: string; value: string }> {
  const specs: Array<{ label: string; value: string }> = [
    { label: "Model", value: modelValueFor(item) },
    { label: "Component type", value: CATEGORY_LABELS[item.categorySlug] ?? item.categorySlug },
    { label: "Drawer location", value: item.drawers.join(", ") || "Not provided" },
    { label: "Price list", value: item.sources.map(sourceLabel).join(", ") },
    { label: "Source row", value: item.sourceEntries.map((entry) => `${entry.source} row ${entry.row}`).join(", ") },
    { label: "Source key", value: item.key },
  ];

  if (item.section) specs.push({ label: "Source photo section", value: item.section });
  if (item.price !== null) specs.push({ label: "Retail price (RWF)", value: String(item.price) });
  if (item.wholesale !== null) specs.push({ label: "Wholesale price (RWF)", value: String(item.wholesale) });
  if (item.notesList.length) specs.push({ label: "Source note", value: item.notesList.join(" | ") });
  if (item.flags.length) specs.push({ label: "Verification", value: [...new Set(item.flags)].join(" | ") });
  specs.push({ label: "Stock note", value: "Initial stock set to 50 because the price list does not include quantities." });

  return specs;
}

function descriptionFor(item: MergedItem): string {
  const lines = [
    `${item.name}.`,
    `Category: ${CATEGORY_LABELS[item.categorySlug] ?? item.categorySlug}.`,
    `Drawer location: ${item.drawers.join(", ") || "not provided"}.`,
    item.price !== null ? `Retail price: RWF ${formatNumber(item.price)}.` : "Retail price is missing in the source file.",
    `Source: ${item.sources.map(sourceLabel).join(" and ")} (${SOURCE_DATE}).`,
  ];
  if (item.notesList.length) lines.push(`Source notes: ${item.notesList.join(" | ")}.`);
  if (item.flags.length) lines.push(`Verification: ${[...new Set(item.flags)].join(" | ")}.`);
  return lines.join("\n\n").slice(0, 10000);
}

function shortDescriptionFor(item: MergedItem): string {
  return `${item.name} — ${CATEGORY_LABELS[item.categorySlug] ?? item.categorySlug}${
    item.drawers[0] ? ` (drawer ${item.drawers[0]})` : ""
  }.`.slice(0, 400);
}

function existingKeyFor(product: {
  specs?: Array<{ label: string; value: string }>;
  name: string;
  mpn?: string;
}): string | null {
  const model = product.specs?.find((spec) => spec.label === "Model")?.value?.trim();
  if (!model) return null;
  const resistor = parseResistor(model);
  if (resistor && !/POT|VAR|THERMISTOR|NTC/i.test(model)) {
    const watt = EXISTING_RESISTOR_WATT_OVERRIDES[String(product.mpn ?? "")] ?? resistor.watt;
    return `RESISTOR|${resistor.value}|${watt}`;
  }
  return `PART|${normalizePart(model)}`;
}

function upsertSpecs(
  existing: Array<{ label: string; value: string }>,
  incoming: Array<{ label: string; value: string }>,
): Array<{ label: string; value: string }> {
  const map = new Map(existing.map((spec) => [spec.label, spec.value]));
  for (const spec of incoming) map.set(spec.label, spec.value);
  return Array.from(map, ([label, value]) => ({ label, value }));
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is missing from .env.local");

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`);
  console.log("Reading price lists...");
  const aItems = parseFileA();
  const bItems = parseFileB();
  console.log(`  Price list A: ${aItems.length} rows`);
  console.log(`  Price list B: ${bItems.length} rows`);

  const allItems = [...aItems, ...bItems];
  const merged = mergeItems(allItems);
  console.log(`  Unique products after merging duplicate drawers/files: ${merged.length}`);

  const priceConflicts: Array<{
    key: string;
    part: string;
    prices: Array<{ source: Source; row: number; price: number; drawer: string }>;
  }> = [];
  for (const key of new Set(allItems.map((item) => item.key))) {
    const group = allItems.filter((item) => item.key === key && item.price !== null && item.price > 0);
    if (new Set(group.map((item) => item.price)).size > 1) {
      priceConflicts.push({
        key,
        part: group[0].part,
        prices: group.map((item) => ({
          source: item.source,
          row: item.sourceRow,
          price: item.price as number,
          drawer: item.drawer,
        })),
      });
    }
  }
  if (priceConflicts.length) {
    console.log(`\nMerged price conflicts: ${priceConflicts.length}`);
    for (const conflict of priceConflicts) {
      console.log(
        `  - ${conflict.part}: ${conflict.prices
          .map((entry) => `${entry.source} row ${entry.row} RWF ${entry.price}`)
          .join(" vs ")}`,
      );
    }
  }

  const categoryCounts = new Map<string, number>();
  for (const item of merged) {
    categoryCounts.set(item.categorySlug, (categoryCounts.get(item.categorySlug) ?? 0) + 1);
  }
  console.log("\nPlanned products by category:");
  for (const [slug, count] of [...categoryCounts].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`  ${CATEGORY_LABELS[slug] ?? slug}: ${count}`);
  }

  const drafts = merged.filter((item) => item.draft);
  console.log(`\nDraft items needing verification: ${drafts.length}`);
  for (const item of drafts) {
    console.log(`  - ${item.name} [${item.drawers.join(", ")}] price=${item.price ?? "missing"} reason=${item.flags.join(" | ") || "n/a"}`);
  }

  const mergedGroups = merged.filter((item) => item.sourceRows.length > 1 || item.drawers.length > 1);
  console.log(`\nMerged duplicate groups: ${mergedGroups.length}`);
  for (const item of mergedGroups.slice(0, 40)) {
    console.log(`  - ${item.part}: ${item.sources.join("/")} ${item.drawers.join(", ")} price=${item.price ?? "missing"}`);
  }

  console.log("\nConnecting to MongoDB...");
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 12000 });
  console.log("Connected.");

  const categories = (await Category.find({}).sort({ order: 1 }).lean()) as unknown as CategoryLean[];
  const categoryBySlug = new Map(categories.map((category) => [category.slug, category]));
  for (const slug of categoryCounts.keys()) {
    if (!categoryBySlug.has(slug)) throw new Error(`Category slug "${slug}" is missing from the database.`);
  }

  const products = await Product.find({})
    .select("name mpn slug specs price tags category publishStatus stock")
    .lean();
  const existingByKey = new Map<string, (typeof products)[number]>();
  const existingSourceKeys = new Set<string>();

  for (const product of products) {
    const key = existingKeyFor(
      product as { specs?: Array<{ label: string; value: string }>; name: string; mpn?: string },
    );
    if (key && !existingByKey.has(key)) existingByKey.set(key, product);
    const sourceKey = (product.specs as Array<{ label: string; value: string }> | undefined)?.find(
      (spec) => spec.label === "Source key",
    )?.value;
    if (sourceKey) existingSourceKeys.add(sourceKey);
  }

  const maxSku = products
    .map((product) => String(product.mpn ?? ""))
    .filter((mpn) => /^SHS-\d+$/.test(mpn))
    .sort()
    .at(-1);
  let nextSkuNumber = maxSku ? Number(maxSku.replace("SHS-", "")) + 1 : 1;
  console.log(`Next SKU: SHS-${String(nextSkuNumber).padStart(4, "0")}`);

  const report = {
    mode: APPLY ? "apply" : "dry-run",
    parsed: { a: aItems.length, b: bItems.length, unique: merged.length },
    categoryCounts: Object.fromEntries(categoryCounts),
    drafts: drafts.map((item) => ({ name: item.name, drawers: item.drawers, price: item.price, flags: item.flags })),
    mergedGroups: mergedGroups.map((item) => ({ part: item.part, drawers: item.drawers, price: item.price })),
    priceConflicts,
    created: [] as Array<{
      sku: string;
      part: string;
      key: string;
      name: string;
      category: string;
      price: number;
      drawers: string[];
    }>,
    updated: [] as Array<{ mpn: string; part: string; key: string; name: string; oldPrice: number; newPrice: number }>,
    skipped: [] as Array<{ key: string; name: string; reason: string }>,
    errors: [] as string[],
    summary: { created: 0, updated: 0, skipped: 0, errors: 0 },
  };

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of merged) {
    const existing = existingByKey.get(item.key);
    const incomingSpecs = specsFor(item);
    const category = categoryBySlug.get(item.categorySlug)!;

    if (existingSourceKeys.has(item.key)) {
      skipped += 1;
      report.skipped.push({ key: item.key, name: item.name, reason: "Already imported (source key exists)." });
      continue;
    }

    if (existing) {
      const oldPrice = Number(existing.price ?? 0);
      const newPrice = item.price ?? oldPrice;
      const existingSpecs = (existing.specs as Array<{ label: string; value: string }> | undefined) ?? [];
      const nextSpecs = upsertSpecs(existingSpecs, incomingSpecs);
      const nextTags = [...new Set([...((existing.tags as string[] | undefined) ?? []), "price-list"])];
      const nextName = EXISTING_NAME_OVERRIDES[String(existing.mpn ?? "")] ?? String(existing.name);

      if (APPLY) {
        await Product.updateOne(
          { _id: existing._id },
          {
            $set: {
              ...(newPrice > 0 && newPrice !== oldPrice ? { price: newPrice } : {}),
              ...(nextName !== existing.name ? { name: nextName, pageTitle: nextName } : {}),
              specs: nextSpecs,
              tags: nextTags,
            },
          },
        );
      }

      updated += 1;
      report.updated.push({
        mpn: String(existing.mpn ?? ""),
        part: item.part,
        key: item.key,
        name: String(existing.name),
        oldPrice,
        newPrice,
      });
      console.log(`  UPDATE ${existing.mpn} ${existing.name}: RWF ${oldPrice} -> ${newPrice}`);
      continue;
    }

    const sku = `SHS-${String(nextSkuNumber).padStart(4, "0")}`;
    nextSkuNumber += 1;
    // The price lists have no per-product photos, so keep the "coming soon"
    // placeholder until a real image is added for the product.
    const image = PLACEHOLDER_IMAGE;
    const stock = item.draft ? 0 : 50;
    const status = stock > 5 ? "in_stock" : stock > 0 ? "low_stock" : "out_of_stock";
    const description = descriptionFor(item);
    const shortDescription = shortDescriptionFor(item);
    const tags = ["price-list", String(category.name).toLowerCase()];
    if (item.categorySlug === "accessories") {
      if (parseCapacitor(item.part)) tags.push("capacitor");
      if (/FUSE/i.test(item.part)) tags.push("fuse");
      if (/IC SOCKET/i.test(item.part)) tags.push("ic-socket");
    }

    const doc = {
      name: item.name,
      pageTitle: item.name,
      slug: generateSlug(item.name, sku),
      slugHistory: [],
      publishStatus: item.draft ? ("draft" as const) : ("active" as const),
      tags,
      seoTitle: "",
      seoDescription: "",
      noindex: false,
      brand: "",
      gtin: "",
      mpn: sku,
      lowStockThreshold: 5,
      archivedAt: null,
      description,
      shortDescription,
      price: item.price ?? 0,
      priceMax: null,
      image,
      gallery: [image],
      category: category._id,
      badge: null,
      rating: 0,
      reviewCount: 0,
      ratingAverage: 0,
      ratingCount: 0,
      stock,
      status,
      compareAtPrice: null,
      images: [{ src: image, thumbSrc: null, alt: item.name }],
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
      specs: incomingSpecs,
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
      part: item.part,
      key: item.key,
      name: item.name,
      category: category.name,
      price: item.price ?? 0,
      drawers: item.drawers,
    });
    if (created % 50 === 0) console.log(`  Created ${created} products...`);
  }

  if (APPLY) {
    const finalProducts = await Product.countDocuments();
    const finalCategories = await Category.countDocuments();
    const active = await Product.countDocuments({ publishStatus: "active" });
    const draftCount = await Product.countDocuments({ publishStatus: "draft" });
    console.log("\nDatabase verification:");
    console.log(`  Categories: ${finalCategories}`);
    console.log(`  Products: ${finalProducts}`);
    console.log(`  Active products: ${active}`);
    console.log(`  Draft products: ${draftCount}`);
  }

  console.log("\nImport summary:");
  console.log(`  Created: ${created}`);
  console.log(`  Updated existing: ${updated}`);
  console.log(`  Skipped already imported: ${skipped}`);
  console.log(`  Errors: ${report.errors.length}`);

  report.summary = { created, updated, skipped, errors: report.errors.length };
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));
  console.log(`\nReport: ${REPORT_PATH}`);

  await mongoose.disconnect();
  console.log("Disconnected.");
}

main().catch(async (error) => {
  console.error("Import failed:", error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
