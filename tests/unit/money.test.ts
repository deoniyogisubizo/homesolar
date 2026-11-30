import { describe, expect, it } from "vitest";
import {
  addMoney,
  percentOfMoney,
  mulMoney,
  subMoney,
  toMinor,
  fromMinor,
  roundMoney,
  minMoney,
  maxMoney,
  moneyEquals,
  formatMoney,
  formatMoneyWithSymbol,
} from "@/lib/money";

describe("money helpers", () => {
  it("converts to and from minor units without float drift", () => {
    expect(toMinor(0.1)).toBe(10);
    expect(toMinor(0.29)).toBe(29);
    expect(fromMinor(29)).toBe(0.29);
    expect(toMinor(1234.56)).toBe(123456);
    expect(fromMinor(123456)).toBe(1234.56);
  });

  it("rounds half-up without EPSILON bias", () => {
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(2.675)).toBe(2.68);
    expect(roundMoney(0.125)).toBe(0.13);
    expect(roundMoney(-1.005)).toBe(-1.01);
  });

  it("multiplies unit price by integer quantity in minor units", () => {
    expect(mulMoney(0.29, 3)).toBe(0.87);
    expect(mulMoney(199.99, 100)).toBe(19999);
    expect(mulMoney(0.1, 3)).toBe(0.3);
    expect(mulMoney(1234.56, 15)).toBe(18518.4);
    expect(mulMoney(1234.56, 0.15)).toBe(0);
  });

  it("adds and subtracts without drift", () => {
    expect(addMoney(0.1, 0.2, 0.3)).toBe(0.6);
    expect(subMoney(0.6, 0.3)).toBe(0.3);
    expect(addMoney(0.29, 0.29)).toBe(0.58);
  });

  it("computes percentages accurately", () => {
    expect(percentOfMoney(199.99, 10)).toBe(20);
    expect(percentOfMoney(250000, 18)).toBe(45000);
    expect(percentOfMoney(0.29, 50)).toBe(0.15);
  });

  it("clamps to min and max", () => {
    expect(minMoney(5, 3, 7)).toBe(3);
    expect(maxMoney(5, 3, 7)).toBe(7);
  });

  it("compares amounts by minor units", () => {
    expect(moneyEquals(0.1 + 0.2, 0.3)).toBe(true);
    expect(moneyEquals(0.29 + 0.29, 0.58)).toBe(true);
    expect(moneyEquals(0.29 + 0.29, 0.59)).toBe(false);
  });

  it("formats money with and without symbol", () => {
    expect(formatMoney(1234.5)).toBe("1,234.50");
    expect(formatMoney(0.29)).toBe("0.29");
    expect(formatMoneyWithSymbol(250000, "FRw", 0)).toBe("FRw250,000");
  });

  it("handles non-finite values gracefully", () => {
    expect(toMinor(NaN)).toBe(0);
    expect(toMinor(Infinity)).toBe(0);
    expect(fromMinor(NaN)).toBe(0);
    expect(roundMoney(Infinity)).toBe(0);
    expect(mulMoney(NaN, 5)).toBe(0);
  });
});