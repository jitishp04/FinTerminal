import { describe, expect, it } from "vitest";
import { filterRows, isScreenId, rangePosition } from "./screens";
import type { ScreenRow } from "./types";

const row = (symbol: string, extra: Partial<ScreenRow> = {}): ScreenRow => ({ symbol, name: symbol, type: "EQUITY", price: 10, ...extra });
const symbols = (rows: ScreenRow[]) => rows.map(({ symbol }) => symbol);

describe("isScreenId", () => {
  it("takes the six equity screens and nothing else", () => {
    expect(isScreenId("undervalued_growth_stocks")).toBe(true);
    expect(isScreenId("most_shorted_stocks")).toBe(true);
    expect(isScreenId("day_gainers")).toBe(false);
    expect(isScreenId("top_mutual_funds")).toBe(false);
    expect(isScreenId("")).toBe(false);
  });
});

describe("rangePosition", () => {
  it("places the price between the 52-week low and high", () => {
    expect(rangePosition(row("A", { price: 15, week52Low: 10, week52High: 20 }))).toBe(0.5);
    expect(rangePosition(row("A", { price: 10, week52Low: 10, week52High: 20 }))).toBe(0);
  });

  it("keeps a price just outside the range, as after today's new high, at the end", () => {
    expect(rangePosition(row("A", { price: 21, week52Low: 10, week52High: 20 }))).toBe(1);
    expect(rangePosition(row("A", { price: 9, week52Low: 10, week52High: 20 }))).toBe(0);
  });

  it("has none without a range, or with an empty one", () => {
    expect(rangePosition(row("A", { week52High: 20 }))).toBeUndefined();
    expect(rangePosition(row("A", { week52Low: 10, week52High: 10 }))).toBeUndefined();
  });
});

describe("filterRows", () => {
  const rows = [
    row("MEGA", { marketCap: 3e12, peRatio: 35 }),
    row("MID", { marketCap: 5e9, peRatio: 12 }),
    row("SMALL", { marketCap: 1e9 }),
    row("NOCAP", { peRatio: 8 }),
  ];

  it("passes everything with no filter set", () => {
    expect(symbols(filterRows(rows, { minMarketCap: 0 }))).toEqual(["MEGA", "MID", "SMALL", "NOCAP"]);
  });

  it("keeps a market cap at or above the floor, and leaves out one that's missing", () => {
    expect(symbols(filterRows(rows, { minMarketCap: 5e9 }))).toEqual(["MEGA", "MID"]);
  });

  it("keeps a P/E within the range, ends included, and leaves out a missing one", () => {
    expect(symbols(filterRows(rows, { minMarketCap: 0, minPe: 8, maxPe: 12 }))).toEqual(["MID", "NOCAP"]);
    expect(symbols(filterRows(rows, { minMarketCap: 0, maxPe: 20 }))).toEqual(["MID", "NOCAP"]);
    expect(symbols(filterRows(rows, { minMarketCap: 0, minPe: 10 }))).toEqual(["MEGA", "MID"]);
  });

  it("applies the filters together", () => {
    expect(symbols(filterRows(rows, { minMarketCap: 2e9, maxPe: 20 }))).toEqual(["MID"]);
  });
});
