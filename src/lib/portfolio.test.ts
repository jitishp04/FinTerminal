import { describe, expect, it } from "vitest";
import { type Portfolio, putCash, putHolding, rateSymbols, readAmount, removeCash, removeHolding, valuePortfolio } from "./portfolio";
import { MAX_QUOTE_SYMBOLS, type Quote } from "./types";

// Made-up holdings and prices throughout.

const NOW = new Date(2026, 11, 22, 18, 0);
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime() / 1000;
const TODAY = at(22, 17);
const YESTERDAY = at(21, 22);

const quote = (symbol: string, currency: string | undefined, price: number, previousClose?: number, time: number | undefined = TODAY): Quote => ({
  symbol,
  name: symbol,
  type: "EQUITY",
  currency,
  price,
  previousClose,
  time,
});
const book = (...quotes: Quote[]) => new Map(quotes.map((each) => [each.symbol, each]));
const portfolio = (part: Partial<Portfolio>): Portfolio => ({ base: "SEK", holdings: [], cash: [], ...part });

describe("valuePortfolio", () => {
  it("values each holding and cash in the base currency, with weights that add up to 1", () => {
    const valued = valuePortfolio(
      portfolio({ holdings: [{ symbol: "KO", shares: 10 }, { symbol: "VOLV-B.ST", shares: 20 }], cash: [{ currency: "SEK", amount: 1000 }, { currency: "EUR", amount: 100 }] }),
      book(quote("KO", "USD", 70, 70), quote("VOLV-B.ST", "SEK", 300, 300)),
      book(quote("USDSEK=X", "SEK", 10, 10), quote("EURSEK=X", "SEK", 11, 11)),
      NOW,
    );
    expect(valued.holdings.map(({ value }) => value)).toEqual([7000, 6000]);
    expect(valued.cash.map(({ value }) => value)).toEqual([1000, 1100]);
    expect(valued.total).toBe(15100);
    const weights = [...valued.holdings, ...valued.cash].map(({ weight }) => weight ?? 0);
    expect(weights[0]).toBeCloseTo(7000 / 15100);
    expect(weights.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
  });

  it("reads a London price as pence, so 126.4 is £1.264", () => {
    const valued = valuePortfolio(portfolio({ holdings: [{ symbol: "VOD.L", shares: 1000 }] }), book(quote("VOD.L", "GBp", 126.4, 125)), book(quote("GBPSEK=X", "SEK", 13, 13)), NOW);
    expect(valued.total).toBeCloseTo(1000 * 1.264 * 13);
    expect(valued.today).toBeCloseTo(1000 * 0.014 * 13);
  });

  it("counts today's move from both the price and the exchange rate", () => {
    const valued = valuePortfolio(portfolio({ holdings: [{ symbol: "KO", shares: 10 }], cash: [{ currency: "USD", amount: 100 }] }), book(quote("KO", "USD", 72, 70)), book(quote("USDSEK=X", "SEK", 10.5, 10)), NOW);
    expect(valued.holdings[0].today).toBeCloseTo(10 * 72 * 10.5 - 10 * 70 * 10);
    expect(valued.cash[0].today).toBeCloseTo(50);
    expect(valued.today).toBeCloseTo(560 + 50);
    expect(valued.todayPercent).toBeCloseTo((100 * 610) / 8000);
  });

  it("doesn't call the last session's move today's: before New York opens, only the krona has moved", () => {
    const valued = valuePortfolio(portfolio({ holdings: [{ symbol: "KO", shares: 10 }] }), book(quote("KO", "USD", 72, 70, YESTERDAY)), book(quote("USDSEK=X", "SEK", 10.5, 10)), NOW);
    expect(valued.today).toBeCloseTo(10 * 72 * 0.5);
  });

  it("says what has no price or rate, and leaves it out of the total and the weights", () => {
    const valued = valuePortfolio(
      portfolio({ holdings: [{ symbol: "GONE", shares: 5 }, { symbol: "KO", shares: 10 }, { symbol: "ODD", shares: 1 }, { symbol: "VOLV-B.ST", shares: 1 }], cash: [{ currency: "EUR", amount: 5 }] }),
      book(quote("KO", "USD", 70), quote("ODD", undefined, 5), quote("VOLV-B.ST", "SEK", 300)),
      book(),
      NOW,
    );
    expect(valued.holdings.map(({ missing }) => missing)).toEqual(["no price", "no USD/SEK rate", "no currency for its price", undefined]);
    expect(valued.cash[0].missing).toBe("no EUR/SEK rate");
    expect(valued.holdings[1]).not.toHaveProperty("value");
    expect(valued.total).toBe(300);
    expect(valued.holdings[3].weight).toBe(1);
  });

  it("is nothing for an empty portfolio, with no percentages", () => {
    expect(valuePortfolio(portfolio({}), book(), book(), NOW)).toEqual({ holdings: [], cash: [], total: 0, today: 0 });
  });
});

describe("rateSymbols", () => {
  it("asks once for each currency that isn't the base, pence as pounds", () => {
    const held = portfolio({ holdings: ["A", "B", "C", "D", "E"].map((symbol) => ({ symbol, shares: 1 })), cash: [{ currency: "EUR", amount: 1 }, { currency: "SEK", amount: 1 }] });
    const quotes = book(quote("A", "USD", 1), quote("B", "USD", 1), quote("C", "GBp", 1), quote("D", "SEK", 1));
    expect(rateSymbols(held, quotes)).toEqual(["EURSEK=X", "GBPSEK=X", "USDSEK=X"]);
  });
});

describe("readAmount", () => {
  const read = (text: string) => {
    const result = readAmount(text, "the amount");
    return result.ok ? result.value : result.error;
  };

  it("takes a decimal point or comma, and spaces between thousands", () => {
    expect(["12", "12.5", "12,5", "0,125", "1 250,5", "1 250", "1,250.5", "1.250,5", "1,250,000", ".5"].map(read)).toEqual([12, 12.5, 12.5, 0.125, 1250.5, 1250, 1250.5, 1250.5, 1250000, 0.5]);
  });

  it("asks rather than guesses at 1,250", () => {
    expect(read("1,250")).toBe("Is the amount 1250 or 1.250? Type it one of those ways.");
  });

  it("refuses what isn't a number above 0", () => {
    for (const text of ["", "0", "-5", "ten", "1e5", "5 USD", "1,2,3", "1.2.3"]) expect(read(text)).toBe("Type the amount as a number above 0.");
  });
});

describe("editing", () => {
  const held = portfolio({ holdings: [{ symbol: "KO", shares: 10, cost: 60 }, { symbol: "PEP", shares: 5 }], cash: [{ currency: "SEK", amount: 100 }] });
  const errorOf = (result: ReturnType<typeof putHolding>) => (result.ok ? undefined : result.error);

  it("adds a holding, upper-cased, with its cost if there is one", () => {
    const added = putHolding(held, { symbol: " tsla ", shares: "2,5", cost: "" });
    expect(added.ok && added.portfolio.holdings.at(-1)).toEqual({ symbol: "TSLA", shares: 2.5 });
    const costed = putHolding(held, { symbol: "TSLA", shares: "1", cost: "210.4" });
    expect(costed.ok && costed.portfolio.holdings.at(-1)).toEqual({ symbol: "TSLA", shares: 1, cost: 210.4 });
  });

  it("changes a holding in its place, its symbol too", () => {
    const edited = putHolding(held, { symbol: "KO", shares: "12", cost: "" }, "KO");
    expect(edited.ok && edited.portfolio.holdings).toEqual([{ symbol: "KO", shares: 12 }, { symbol: "PEP", shares: 5 }]);
    const renamed = putHolding(held, { symbol: "KOF", shares: "12", cost: "" }, "KO");
    expect(renamed.ok && renamed.portfolio.holdings.map(({ symbol }) => symbol)).toEqual(["KOF", "PEP"]);
  });

  it("never holds a symbol twice, by adding or by renaming", () => {
    expect(errorOf(putHolding(held, { symbol: "ko", shares: "1", cost: "" }))).toContain("KO is already here");
    expect(errorOf(putHolding(held, { symbol: "PEP", shares: "1", cost: "" }, "KO"))).toContain("PEP is already here");
  });

  it("says what's wrong with what was typed", () => {
    expect(errorOf(putHolding(held, { symbol: "", shares: "1", cost: "" }))).toBe("Type a symbol, e.g. TSLA.");
    expect(errorOf(putHolding(held, { symbol: "no good", shares: "1", cost: "" }))).toBe("Invalid symbol: NO GOOD");
    expect(errorOf(putHolding(held, { symbol: "TSLA", shares: "", cost: "" }))).toBe("Type the number of shares as a number above 0.");
    expect(errorOf(putHolding(held, { symbol: "TSLA", shares: "1", cost: "x" }))).toBe("Type the average cost as a number above 0.");
  });

  it("holds as many symbols as one quote request takes, and still edits them", () => {
    const full = portfolio({ holdings: Array.from({ length: MAX_QUOTE_SYMBOLS }, (_, i) => ({ symbol: `S${i}`, shares: 1 })) });
    expect(errorOf(putHolding(full, { symbol: "TSLA", shares: "1", cost: "" }))).toBe("A portfolio holds at most 50 symbols.");
    expect(putHolding(full, { symbol: "S3", shares: "2", cost: "" }, "S3").ok).toBe(true);
  });

  it("adds, changes and removes cash", () => {
    const added = putCash(held, { currency: "usd", amount: "50" });
    expect(added.ok && added.portfolio.cash).toEqual([{ currency: "SEK", amount: 100 }, { currency: "USD", amount: 50 }]);
    const edited = putCash(held, { currency: "SEK", amount: "250" }, "SEK");
    expect(edited.ok && edited.portfolio.cash).toEqual([{ currency: "SEK", amount: 250 }]);
    expect(errorOf(putCash(held, { currency: "SEK", amount: "1" }))).toContain("SEK is already here");
    expect(errorOf(putCash(held, { currency: "kronor", amount: "1" }))).toBe("Type a currency's three letters, e.g. SEK.");
    expect(removeCash(held, "SEK").cash).toEqual([]);
    expect(removeHolding(held, "KO").holdings).toEqual([{ symbol: "PEP", shares: 5 }]);
  });
});
