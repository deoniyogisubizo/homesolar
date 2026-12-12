import { describe, expect, it } from "vitest";
import {
  HIDDEN_NAV_CATEGORY_SLUGS,
  compareNavCategories,
  filterNavCategories,
  isNavHiddenCategorySlug,
  navPriorityRank,
  sortNavCategories,
} from "@/lib/catalog/nav-visibility";

const categories = [
  { slug: "solar-system", name: "Solar System", order: 2 },
  { slug: "electronics", name: "Electronics", order: 1 },
  { slug: "microcontrollers-boards", name: "Microcontrollers & Boards", order: 140 },
  { slug: "sensors-modules", name: "Sensors & Modules", order: 130 },
  { slug: "resistors", name: "Resistors", order: 10 },
  { slug: "accessories", name: "Accessories", order: 1 },
  { slug: "transistors", name: "Transistors", order: 12 },
];

describe("filterNavCategories", () => {
  it("keeps the categories the navigation shows", () => {
    const visible = filterNavCategories(categories).map((category) => category.slug);
    expect(visible).toEqual(["solar-system", "electronics", "resistors", "accessories", "transistors"]);
  });

  it("hides exactly the configured leaves", () => {
    expect(HIDDEN_NAV_CATEGORY_SLUGS).toContain("microcontrollers-boards");
    expect(HIDDEN_NAV_CATEGORY_SLUGS).toContain("sensors-modules");
    for (const category of categories) {
      const hidden = isNavHiddenCategorySlug(category.slug);
      if (category.slug === "microcontrollers-boards" || category.slug === "sensors-modules") {
        expect(hidden).toBe(true);
      } else {
        expect(hidden).toBe(false);
      }
    }
  });

  it("treats missing slugs as visible", () => {
    expect(isNavHiddenCategorySlug(null)).toBe(false);
    expect(isNavHiddenCategorySlug(undefined)).toBe(false);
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