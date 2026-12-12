import { describe, expect, it } from "vitest";
import {
  compareNavCategories,
  filterNavCategories,
  isNavCategoryVisible,
  isNavHiddenCategorySlug,
  NAV_ALWAYS_VISIBLE_SLUGS,
  navPriorityRank,
  sortNavCategories,
  VISIBLE_NAV_CATEGORY_SLUGS,
} from "@/lib/catalog/nav-visibility";

const categories = [
  { slug: "solar-system", name: "Solar System", order: 2 },
  { slug: "electronics", name: "Electronics", order: 1 },
  { slug: "microcontrollers-boards", name: "Microcontrollers & Boards", order: 140 },
  { slug: "sensors-modules", name: "Sensors & Modules", order: 130 },
  { slug: "resistors", name: "Resistors", order: 10 },
  { slug: "accessories", name: "Accessories", order: 1 },
  { slug: "transistors", name: "Transistors", order: 12 },
  { slug: "solar-panels", name: "Solar Panels", order: 20 },
];

describe("filterNavCategories", () => {
  it("keeps exactly the navigation's curated list plus the solar tree", () => {
    const visible = filterNavCategories(categories).map((category) => category.slug);
    expect(visible).toEqual([
      "solar-system",
      "electronics",
      "resistors",
      "accessories",
      "transistors",
      "solar-panels",
    ]);
  });

  it("hides microcontrollers, sensors and every other leaf", () => {
    expect(isNavCategoryVisible("microcontrollers-boards")).toBe(false);
    expect(isNavCategoryVisible("sensors-modules")).toBe(false);
    expect(isNavCategoryVisible("mosfets")).toBe(false);
    expect(isNavCategoryVisible("switches")).toBe(false);
    expect(isNavCategoryVisible("logic-ics")).toBe(false);
    expect(isNavCategoryVisible("potentiometers")).toBe(false);
    expect(isNavCategoryVisible("voltage-regulators")).toBe(false);
    expect(isNavCategoryVisible("motors-pumps")).toBe(false);
    expect(isNavCategoryVisible("tools-equipment")).toBe(false);
  });

  it("keeps the electronics leaves the shop leads with", () => {
    expect([...VISIBLE_NAV_CATEGORY_SLUGS]).toEqual([
      "accessories",
      "audio",
      "integrated-circuits",
      "resistors",
      "transistors",
      "capacitors",
      "diodes-rectifiers",
      "inductors",
      "home-appliances",
    ]);
    for (const slug of VISIBLE_NAV_CATEGORY_SLUGS) {
      expect(isNavCategoryVisible(slug)).toBe(true);
    }
  });

  it("keeps the whole solar tree browsable", () => {
    expect([...NAV_ALWAYS_VISIBLE_SLUGS]).toContain("solar-system");
    expect([...NAV_ALWAYS_VISIBLE_SLUGS]).toContain("solar-panels");
    expect([...NAV_ALWAYS_VISIBLE_SLUGS]).toContain("solar-inverters");
    // The Electronics super category groups the leaves in the dropdown.
    expect([...NAV_ALWAYS_VISIBLE_SLUGS]).toContain("electronics");
  });

  it("treats missing slugs as hidden", () => {
    expect(isNavCategoryVisible(null)).toBe(false);
    expect(isNavCategoryVisible(undefined)).toBe(false);
    expect(isNavHiddenCategorySlug(null)).toBe(true);
  });

  it("keeps isNavHiddenCategorySlug as the inverse", () => {
    expect(isNavHiddenCategorySlug("accessories")).toBe(false);
    expect(isNavHiddenCategorySlug("sensors-modules")).toBe(true);
  });
});

describe("sortNavCategories", () => {
  it("lists the priority category first", () => {
    const sorted = sortNavCategories(categories).map((category) => category.slug);
    expect(sorted[0]).toBe("accessories");
  });

  it("keeps menu order for everything else", () => {
    const sorted = sortNavCategories(filterNavCategories(categories));
    expect(sorted.map((category) => category.slug)).toEqual([
      "accessories",
      "electronics",
      "solar-system",
      "resistors",
      "transistors",
      "solar-panels",
    ]);
  });

  it("falls back to name when order ties", () => {
    const sorted = sortNavCategories([
      { slug: "b", name: "Beta", order: 5 },
      { slug: "a", name: "Alpha", order: 5 },
    ]);
    expect(sorted.map((category) => category.slug)).toEqual(["a", "b"]);
  });

  it("does not mutate the input array", () => {
    const input = [...categories];
    sortNavCategories(input);
    expect(input.map((category) => category.slug)).toEqual(categories.map((category) => category.slug));
  });
});

describe("navPriorityRank", () => {
  it("ranks configured categories ahead of the rest", () => {
    expect(navPriorityRank("accessories")).toBe(0);
    expect(navPriorityRank("resistors")).toBe(Number.MAX_SAFE_INTEGER);
    expect(navPriorityRank(null)).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe("compareNavCategories", () => {
  it("orders a priority category before a lower order one", () => {
    const accessories = { slug: "accessories", name: "Accessories", order: 195 };
    const panels = { slug: "solar-panels", name: "Solar Panels", order: 20 };
    expect(compareNavCategories(accessories, panels)).toBeLessThan(0);
    expect(compareNavCategories(panels, accessories)).toBeGreaterThan(0);
  });
});