import { describe, expect, it } from "vitest";
import { formatCommand, parseCommand, type Command } from "./commands";
import { companyQuery, type Known, suggest } from "./suggest";

const command = (input: string): Command => {
  const result = parseCommand(input);
  if (!result.ok) throw new Error(result.error);
  return result.command;
};

/** Suggestions as command strings; `current` is what's on screen. */
const offered = (input: string, current?: string, known?: Known) =>
  suggest(input, current === undefined ? undefined : command(current), known).map((each) => formatCommand(each.command));

const KO = { symbol: "KO", name: "The Coca-Cola Company", exchange: "NYSE" };
const COKE = { symbol: "COKE", name: "Coca-Cola Consolidated, Inc.", exchange: "NASDAQ" };
const MSFT = { symbol: "MSFT", name: "Microsoft Corporation", exchange: "NASDAQ" };
const VOLVO = [
  { symbol: "VOLV-B.ST", name: "AB Volvo (publ)", exchange: "Stockholm" },
  { symbol: "VLVLY", name: "AB Volvo (publ)", exchange: "OTC Markets" },
];
const found = (query: string, ...companies: Known["mine"] & object): Known => ({ found: { query, companies } });

describe("suggest", () => {
  it("offers nothing for empty input", () => {
    expect(offered("   ")).toEqual([]);
  });

  it.each(["aapl gp", "W GP", "eco unrate", "WEI"])("puts the exact command first: %s", (input) => {
    expect(offered(input)[0]).toBe(input.toUpperCase());
  });

  it.each([
    ["movers", "MOST"],
    ["yield curve", "CURV"],
    ["yield cu", "CURV"],
    ["currencies", "FX"],
    ["?", "HELP"],
  ])("finds functions by plain words: %s → %s", (input, expected) => {
    expect(offered(input)[0]).toBe(expected);
  });

  it.each(["aapl chart", "chart aapl", "AAPL ch", "aapl price chart"])("pairs a ticker with a function: %s", (input) => {
    expect(offered(input)[0]).toBe("AAPL GP");
  });

  it("pairs ECO with a series id", () => {
    expect(offered("economy unrate")[0]).toBe("ECO UNRATE");
  });

  it("reuses the panel's ticker for a bare function", () => {
    expect(offered("des", "AAPL GP")[0]).toBe("AAPL DES");
    expect(offered("financials", "TSLA CF")[0]).toBe("TSLA FA");
  });

  it("falls back to the example ticker when the panel has none", () => {
    expect(offered("des", "WEI")[0]).toBe("MSFT DES");
    expect(offered("des")[0]).toBe("MSFT DES");
  });

  it("offers every page of a stock for its ticker, the one on screen first", () => {
    const known = found("MSFT", MSFT);
    expect(offered("msft", "AAPL DES", known)).toEqual(["MSFT DES", "MSFT GP", "MSFT FA", "MSFT CF", "MSFT INS", "MSFT DCA", "MSFT DCF", "MSFT THS", "MSFT OMON", "MSFT N"]);
    expect(offered("msft", "WEI", known)[0]).toBe("MSFT GP");
  });

  it("takes a ticker's word for it while Yahoo is being asked", () => {
    expect(suggest("msft")).toEqual([{ command: { fn: "GP", symbol: "MSFT", args: [] }, guess: true }]);
  });

  it("offers N both ways: for the panel's symbol, and on its own", () => {
    expect(offered("news", "AAPL DES").slice(0, 2)).toEqual(["AAPL N", "N"]);
    expect(offered("news")[0]).toBe("N");
    expect(offered("aapl news")).toContain("AAPL N");
    expect(offered("headlines tsla")).toContain("TSLA N");
  });

  it("lists functions before a ticker that shares the name", () => {
    expect(offered("gold")).toEqual(["CMDTY", "GOLD GP"]);
    expect(offered("w")[0]).toBe("W");
  });

  it.each(["settings", "dark", "desk", "look"])("finds Settings by %j", (text) => {
    expect(offered(text)).toContain("SET");
  });

  it("offers nothing when nothing matches", () => {
    expect(offered("zz zz zz")).toEqual([]);
  });

  describe("by name", () => {
    it("finds a company, with its exchange, in Yahoo's order", () => {
      const known = found("VOLVO", ...VOLVO);
      expect(offered("volvo", undefined, known).slice(0, 2)).toEqual(["VOLV-B.ST GP", "VLVLY GP"]);
      expect(suggest("volvo", undefined, known)[0].company).toEqual(VOLVO[0]);
    });

    it("puts yours before Yahoo's, once", () => {
      const known = { mine: [COKE], ...found("COCA-COLA", KO, COKE) };
      expect(offered("coca-cola", undefined, known).filter((each) => each.endsWith(" GP"))).toEqual(["COKE GP", "KO GP"]);
    });

    it("still opens a ticker Yahoo's search doesn't know", () => {
      expect(offered("zzzz gp", undefined, found("ZZZZ"))).toEqual(["ZZZZ GP"]);
    });

    it("puts the exact ticker before a name that starts the same", () => {
      expect(offered("ko", undefined, { mine: [{ symbol: "KONE.HE", name: "Kone Oyj" }], ...found("KO", KO) })[0]).toBe("KO GP");
    });

    it.each(["coca-cola buy zone", "Coca Cola buy zone", "buy zone coca-cola", "coca-cola dca"])("pairs a name with a page: %s", (input) => {
      expect(offered(input, undefined, { mine: [KO] })[0]).toBe("KO DCA");
    });

    it("pairs what Yahoo found with a page", () => {
      expect(offered("volvo chart", undefined, found("VOLVO", ...VOLVO)).slice(0, 2)).toEqual(["VOLV-B.ST GP", "VLVLY GP"]);
    });

    it("keeps the page on screen for another stock", () => {
      expect(offered("volvo", "KO DCA", found("VOLVO", ...VOLVO))[0]).toBe("VOLV-B.ST DCA");
    });

    it("reads a name however it's written", () => {
      const known = { mine: [{ symbol: "MCD", name: "McDonald's Corporation" }, { symbol: "SKA-B.ST", name: "Skånska AB" }] };
      expect(offered("mcdonalds", undefined, known)[0]).toBe("MCD GP");
      expect(offered("skanska", undefined, known)[0]).toBe("SKA-B.ST GP");
    });

    it("leaves out what Yahoo found for something else typed before", () => {
      expect(offered("micro", undefined, found("VOLVO", ...VOLVO, MSFT))).toEqual(["MSFT GP", "MICRO GP"]);
    });

    it("puts a page before companies that share its name", () => {
      expect(offered("yield curve", undefined, found("YIELD CURVE", { symbol: "DE000SLA8QW6.SG", name: "Solactive US Treasury Yield Curve Steepener" }))[0]).toBe("CURV");
    });
  });

  it.each([
    ["risk", "PORT RISK"],
    ["portfolio targets", "PORT TARGETS"],
    ["new money", "PORT MONEY"],
    ["portfolio", "PORT"],
  ])("finds the portfolio's tabs: %s → %s", (input, expected) => {
    expect(offered(input)[0]).toBe(expected);
  });

  it("caps the list", () => {
    expect(offered("co").length).toBeLessThanOrEqual(10);
    expect(suggest("c", undefined, {}, 2)).toHaveLength(2);
  });
});

describe("companyQuery", () => {
  it.each([
    ["coca-cola", "COCA-COLA"],
    ["coca-cola buy zone", "COCA-COLA"],
    ["ko dca", "KO"],
    ["bank of america chart", "BANK OF AMERICA"],
    ["bank of", "BANK OF"],
    ["buy zone", "BUY ZONE"],
    ["w", "W"],
    ["VOLV-B.ST", "VOLV-B.ST"],
  ])("asks Yahoo for the company in %j: %j", (input, expected) => {
    expect(companyQuery(input)).toBe(expected);
  });

  it.each(["", "  ", "port risk", "eco unrate"])("asks nothing for %j", (input) => {
    expect(companyQuery(input)).toBe("");
  });
});
