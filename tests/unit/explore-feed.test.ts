import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import {
  ACCESSORIES_EXPLORE_CAP,
  AUDIO_EXPLORE_CAP,
  CAPACITORS_EXPLORE_CAP,
  EXPLORE_CATEGORY_CAPS,
  EXPLORE_FEED_PAGE_SIZE,
  isBrowseHiddenCategorySlug,
  mergeSeenIds,
  RESISTORS_EXPLORE_CAP,
  shouldResetRotation,
  SMALL_PART_EXPLORE_CAP,
  toObjectId,
} from "@/lib/explore-feed";

/** Builds an ObjectId from a short hex label, e.g. "a1" -> "a1000…0". */
const id = (label: string) => new Types.ObjectId(label.padEnd(24, "0").slice(0, 24));

describe("mergeSeenIds", () => {
  it("appends newly shown ids to the memory", () => {
    const seen = [id("a")];
    const merged = mergeSeenIds(seen, [id("b"), id("c")]);
    expect(merged.map(String)).toEqual([String(id("a")), String(id("b")), String(id("c"))]);
  });

  it("moves a re-shown id to the front so the cap evicts the oldest", () => {
    const first = id("a");
    const merged = mergeSeenIds([first, id("b")], [first]);
    expect(merged.map(String)).toEqual([String(id("b")), String(first)]);
  });

  it("collapses duplicates", () => {
    const merged = mergeSeenIds([id("a"), id("a")], [id("a"), id("b")]);
    expect(merged).toHaveLength(2);
    expect(new Set(merged.map(String)).size).toBe(2);
  });

  it("keeps only the newest ids at the cap", () => {
    const existing = Array.from({ length: 10 }, (_, index) => id(`c${index}`));
    const shown = Array.from({ length: 4 }, (_, index) => id(`d${index}`));
    const merged = mergeSeenIds(existing, shown, 6);
    expect(merged).toHaveLength(6);
    // The four newest plus the two most recent of the old set survive.
    expect(merged.map(String)).toEqual([
      String(id("c8")),
      String(id("c9")),
      String(id("d0")),
      String(id("d1")),
      String(id("d2")),
      String(id("d3")),
    ]);
  });

  it("accepts plain id strings and drops junk", () => {
    const merged = mergeSeenIds([String(id("a")), "not-an-id", ""], [String(id("b"))]);
    expect(merged.map(String)).toEqual([String(id("a")), String(id("b"))]);
  });
});

describe("shouldResetRotation", () => {
  it("resets when the unseen catalogue cannot fill half a page", () => {
    expect(shouldResetRotation(0, 80)).toBe(true);
    expect(shouldResetRotation(39, 80)).toBe(true);
  });

  it("keeps serving a half-full page of genuinely new products", () => {
    expect(shouldResetRotation(40, 80)).toBe(false);
    expect(shouldResetRotation(80, 80)).toBe(false);
  });
});

describe("toObjectId", () => {
  it("converts 24-character hex strings", () => {
    expect(String(toObjectId("507f1f77bcf86cd799439011"))).toBe("507f1f77bcf86cd799439011");
  });

  it("passes ObjectIds through and rejects anything else", () => {
    const objectId = id("a");
    expect(toObjectId(objectId)).toBe(objectId);
    expect(toObjectId("short")).toBeNull();
    expect(toObjectId(undefined)).toBeNull();
    expect(toObjectId("zzzzzzzzzzzzzzzzzzzzzzzz")).toBeNull();
  });
});

describe("explore feed caps", () => {
  it("leads the feed with accessories without becoming the whole shelf", () => {
    expect(ACCESSORIES_EXPLORE_CAP).toBeGreaterThan(EXPLORE_FEED_PAGE_SIZE / 4);
    expect(ACCESSORIES_EXPLORE_CAP).toBeLessThan(EXPLORE_FEED_PAGE_SIZE / 2);
  });

  it("gives resistors, capacitors and audio real shelf space", () => {
    for (const cap of [RESISTORS_EXPLORE_CAP, CAPACITORS_EXPLORE_CAP, AUDIO_EXPLORE_CAP]) {
      expect(cap).toBeGreaterThanOrEqual(EXPLORE_FEED_PAGE_SIZE / 10);
      expect(cap).toBeLessThan(ACCESSORIES_EXPLORE_CAP);
    }
  });

  it("leaves room for the main hardware on every page", () => {
    const allocated = Object.values(EXPLORE_CATEGORY_CAPS).reduce((sum, cap) => sum + cap, 0);
    expect(allocated + SMALL_PART_EXPLORE_CAP).toBeLessThan(EXPLORE_FEED_PAGE_SIZE);
  });

  it("maps every boosted category to its cap", () => {
    expect(EXPLORE_CATEGORY_CAPS).toEqual({
      accessories: ACCESSORIES_EXPLORE_CAP,
      resistors: RESISTORS_EXPLORE_CAP,
      capacitors: CAPACITORS_EXPLORE_CAP,
      audio: AUDIO_EXPLORE_CAP,
    });
  });
});

describe("browse-hidden categories", () => {
  it("keeps microcontrollers and sensors off every browse surface", () => {
    expect(isBrowseHiddenCategorySlug("microcontrollers-boards")).toBe(true);
    expect(isBrowseHiddenCategorySlug("sensors-modules")).toBe(true);
  });

  it("leaves the rest of the catalogue browsable", () => {
    expect(isBrowseHiddenCategorySlug("accessories")).toBe(false);
    expect(isBrowseHiddenCategorySlug("resistors")).toBe(false);
    expect(isBrowseHiddenCategorySlug("capacitors")).toBe(false);
    expect(isBrowseHiddenCategorySlug("audio")).toBe(false);
    expect(isBrowseHiddenCategorySlug(null)).toBe(false);
  });
});