import { describe, expect, it } from "vitest";
import { STOCK } from "./pages";
import { firstStock, parseChoice, pickList, sortStocks, type StockRow, tabFor } from "./stockList";

const ROWS: StockRow[] = [
  { symbol: "PEP", name: "PepsiCo, Inc.", weight: 0.05, move: -1.2 },
  { symbol: "FUND", name: "Made-up Fund A", weight: 0.2 },
  { symbol: "KO", name: "The Coca-Cola Company", weight: 0.1, move: 0.5 },
  { symbol: "NEW", name: "AB Volvo", move: 2 },
];
const symbols = (rows: StockRow[]) => rows.map(({ symbol }) => symbol).join(" ");

describe("sortStocks", () => {
  it.each([
    ["size", "FUND KO PEP NEW"],
    ["move", "NEW KO PEP FUND"],
    ["name", "NEW FUND PEP KO"],
  ] as const)("sorts by %s, with those that have none last", (sort, expected) => {
    expect(symbols(sortStocks(ROWS, sort))).toBe(expected);
  });

  it("leaves a watchlist, which has no sizes, in the order you put it", () => {
    expect(symbols(sortStocks(ROWS.map((row) => ({ ...row, weight: undefined })), "size"))).toBe("PEP FUND KO NEW");
  });

  it("keeps the order you're going through, with anything new after it", () => {
    expect(symbols(sortStocks(ROWS, "move", ["KO", "FUND", "PEP"]))).toBe("KO FUND PEP NEW");
  });

  it("doesn't touch the rows it's given", () => {
    sortStocks(ROWS, "name", ["KO"]);
    expect(symbols(ROWS)).toBe("PEP FUND KO NEW");
  });
});

describe("pickList", () => {
  const lists = { own: ["KO", "PEP"], watched: ["KO", "NKE"] };

  it("goes by your last choice when both have the stock, or neither does", () => {
    for (const last of ["own", "watched"] as const) {
      expect(pickList(last, "KO", lists)).toBe(last);
      expect(pickList(last, "DIS", lists)).toBe(last);
      expect(pickList(last, undefined, lists)).toBe(last);
    }
  });

  it("shows the list that has the stock", () => {
    expect(pickList("own", "NKE", lists)).toBe("watched");
    expect(pickList("watched", "PEP", lists)).toBe("own");
  });

  it("shows the one with something in it", () => {
    expect(pickList("own", "DIS", { own: [], watched: ["KO"] })).toBe("watched");
    expect(pickList("own", "DIS", { own: [], watched: [] })).toBe("own");
  });
});

describe("firstStock", () => {
  const quote = {};

  it("is your largest holding with a price on Yahoo", () => {
    expect(firstStock([{ symbol: "PEP", value: 10, quote }, { symbol: "FUND", value: 90 }, { symbol: "KO", value: 20, quote }], ["NKE"])).toBe("KO");
  });

  it("is your largest at your own prices when Yahoo has none of them", () => {
    expect(firstStock([{ symbol: "A" }, { symbol: "FUND", value: 90 }], ["NKE"])).toBe("FUND");
  });

  it("is the first you added while Yahoo doesn't answer", () => {
    expect(firstStock([{ symbol: "PEP" }, { symbol: "KO" }], ["NKE"])).toBe("PEP");
  });

  it("is the first you watch when you own nothing, and none when that's empty too", () => {
    expect(firstStock([], ["NKE", "KO"])).toBe("NKE");
    expect(firstStock([], [])).toBeUndefined();
  });
});

describe("parseChoice", () => {
  it("reads what was saved", () => {
    expect(parseChoice('{"list":"watched","sort":"move"}')).toEqual({ list: "watched", sort: "move" });
  });

  it.each([null, "", "not json", "null", "3", '{"list":"mine","sort":"colour"}'])("falls back to what you own, largest first, for %j", (raw) => {
    expect(parseChoice(raw)).toEqual({ list: "own", sort: "size" });
  });
});

describe("tabFor", () => {
  const tab = (slug: string) => STOCK.tabs.find((each) => each.slug === slug)!;
  const from = (symbol: string, type: string | null | undefined, slug: string) => tabFor({ symbol, name: symbol, type }, tab(slug)).title;

  it("keeps the tab you're on, where the stock has it", () => {
    expect(from("PEP", "EQUITY", "financials")).toBe("Financials");
    expect(from("VOLV-B.ST", "EQUITY", "trend")).toBe("Trend");
  });

  it("opens the first tab where it doesn't", () => {
    expect(from("VOLV-B.ST", "EQUITY", "financials")).toBe("Overview");
    expect(from("SPY", "ETF", "insiders")).toBe("Overview");
    expect(from("SE0000000001", null, "trend")).toBe("Overview");
  });

  it("goes by the symbol until its quote is in", () => {
    expect(from("PEP", undefined, "financials")).toBe("Financials");
  });
});
