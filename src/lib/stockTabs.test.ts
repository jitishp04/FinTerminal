import { describe, expect, it } from "vitest";
import { STOCK } from "./pages";
import { stockTabs } from "./stockTabs";

const tabs = (symbol: string, type?: string | null, open = "") => stockTabs(symbol, type, STOCK.tabs.find(({ slug }) => slug === open)!).map(({ title }) => title);

describe("stockTabs", () => {
  it("has them all for a US company", () => {
    expect(tabs("KO", "EQUITY")).toEqual(["Overview", "Trend", "Financials", "Buy zone", "Valuation", "Filings", "Insiders", "Options", "News"]);
    expect(tabs("BRK-B", "EQUITY")).toHaveLength(9);
  });

  it("leaves out what a fund doesn't have", () => {
    expect(tabs("SPY", "ETF")).toEqual(["Overview", "Trend", "Buy zone", "Filings", "Options", "News"]);
    expect(tabs("VFIAX", "MUTUALFUND")).toEqual(["Overview", "Trend", "Buy zone", "News"]);
  });

  it("leaves out what only covers the US for a listing anywhere else", () => {
    expect(tabs("VOLV-B.ST", "EQUITY")).toEqual(["Overview", "Trend", "Buy zone", "News"]);
    expect(tabs("VOD.L", "EQUITY")).toEqual(["Overview", "Trend", "Buy zone", "News"]);
  });

  it("has no buy zone for what DCA doesn't grade", () => {
    expect(tabs("^GSPC", "INDEX")).toEqual(["Overview", "Trend", "Buy zone", "News"]);
    for (const [symbol, type] of [["EURUSD=X", "CURRENCY"], ["GC=F", "FUTURE"], ["BTC-USD", "CRYPTOCURRENCY"]]) {
      expect(tabs(symbol, type)).toEqual(["Overview", "Trend", "News"]);
    }
  });

  it("goes by how the symbol is written until its quote is in", () => {
    expect(tabs("KO")).toHaveLength(9);
    for (const [symbol, type] of [["VOLV-B.ST", "EQUITY"], ["^GSPC", "INDEX"], ["EURUSD=X", "CURRENCY"], ["GC=F", "FUTURE"], ["BTC-USD", "CRYPTOCURRENCY"]]) {
      expect(tabs(symbol)).toEqual(tabs(symbol, type));
    }
  });

  it("has only the first for a symbol Yahoo doesn't know", () => {
    expect(tabs("ZZZZZ", null)).toEqual(["Overview"]);
    expect(tabs("ZZZZZ", null, "trend")).toEqual(["Overview", "Trend"]);
  });

  it("keeps the tab that's open, in its place", () => {
    expect(tabs("SPY", "ETF", "financials")).toEqual(["Overview", "Trend", "Financials", "Buy zone", "Filings", "Options", "News"]);
  });
});
