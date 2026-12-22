import { describe, expect, it } from "vitest";
import { type Holding, type Portfolio, putCash, putHolding as putDated, rateSymbols, readAmount, removeCash, removeHolding, valuePortfolio } from "./portfolio";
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
const putHolding = (held: Portfolio, typed: { symbol: string; shares: string; cost: string; paid: string; price?: string }, editing?: string) => putDated(held, { price: "", ...typed }, "2026-12-22", editing);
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

  it("counts a holding Yahoo has no price for at the one you gave, until Yahoo has one", () => {
    const own = { price: 100, currency: "EUR", date: "2026-12-01" };
    const mine = portfolio({ holdings: [{ symbol: "MYFUND", shares: 5, cost: 3, paid: { currency: "SEK", cost: 1000 }, own }] });
    const rates = book(quote("EURSEK=X", "SEK", 11, 10));
    expect(rateSymbols(mine, book())).toEqual(["EURSEK=X"]);
    const valued = valuePortfolio(mine, book(), rates, NOW);
    expect(valued.holdings[0]).toMatchObject({ value: 5500, today: 500, weight: 1, gain: { spent: 5000, total: 500, percent: expect.closeTo(10) } });
    expect(valued.holdings[0].gain).not.toHaveProperty("price");
    expect(valued.gain).toMatchObject({ total: 500, unsplit: 500 });

    const listed = book(quote("MYFUND", "SEK", 2000));
    expect(rateSymbols(mine, listed)).toEqual([]);
    expect(valuePortfolio(mine, listed, book(), NOW).total).toBe(10000);

    const noCost = portfolio({ holdings: [{ symbol: "MYFUND", shares: 5, own }] });
    expect(valuePortfolio(noCost, book(), rates, NOW).holdings[0]).toMatchObject({ value: 5500, needs: "SEK" });
    expect(valuePortfolio(noCost, book(), book(), NOW).holdings[0]).toMatchObject({ missing: "no EUR/SEK rate" });
  });

  it("is nothing for an empty portfolio, with no percentages", () => {
    expect(valuePortfolio(portfolio({}), book(), book(), NOW)).toEqual({ holdings: [], cash: [], total: 0, today: 0 });
  });
});

describe("gains", () => {
  /** One holding of 10 shares, valued with USD at 10 kronor and GBP at 13. */
  const one = (holding: Partial<Holding>, price: Quote) => {
    const valued = valuePortfolio(portfolio({ holdings: [{ symbol: price.symbol, shares: 10, ...holding }] }), book(price), book(quote("USDSEK=X", "SEK", 10, 10), quote("GBPSEK=X", "SEK", 13, 13)), NOW);
    return { ...valued.holdings[0], whole: valued.gain };
  };
  const sek = (cost: number) => ({ currency: "SEK", cost });

  it("splits a share that rose while the dollar fell: bought at $50 and 12 kr, now $75 and 10 kr", () => {
    const { gain, needs, oddRate } = one({ cost: 50, paid: sek(600) }, quote("KO", "USD", 75));
    // Paid 6,000 kr, worth 7,500. At 12 kr it would be worth 9,000: +3,000 from the share, -1,500 from the dollar.
    expect(gain).toEqual({ spent: 6000, total: 1500, percent: 25, price: 3000, rate: -1500 });
    expect(needs).toBeUndefined();
    expect(oddRate).toBeUndefined();
  });

  it("splits one where only the dollar moved, and one where only the share did", () => {
    expect(one({ cost: 50, paid: sek(400) }, quote("KO", "USD", 50)).gain).toEqual({ spent: 4000, total: 1000, percent: 25, price: 0, rate: 1000 });
    expect(one({ cost: 50, paid: sek(500) }, quote("KO", "USD", 40)).gain).toEqual({ spent: 5000, total: -1000, percent: -20, price: expect.closeTo(-1000), rate: expect.closeTo(0) });
  });

  it("reads a London cost in pence, like its price", () => {
    const { gain } = one({ cost: 100, paid: sek(12) }, quote("VOD.L", "GBp", 120));
    // £1 at 12 kr, now £1.20 at 13 kr.
    expect(gain?.total).toBeCloseTo(36);
    expect(gain?.price).toBeCloseTo(24);
    expect(gain?.rate).toBeCloseTo(12);
  });

  it("gives a share in the base currency no currency part, from either cost", () => {
    const expected = { spent: 2000, total: 1000, percent: 50, price: 1000, rate: 0 };
    expect(one({ cost: 200 }, quote("VOLV-B.ST", "SEK", 300)).gain).toEqual(expected);
    expect(one({ paid: sek(200) }, quote("VOLV-B.ST", "SEK", 300)).gain).toEqual(expected);
  });

  it("gives the gain it can, and says which cost is missing", () => {
    const totalOnly = one({ paid: sek(600) }, quote("KO", "USD", 75));
    expect(totalOnly.gain).toEqual({ spent: 6000, total: 1500, percent: 25 });
    expect(totalOnly.needs).toBe("USD");
    expect(totalOnly.whole).toEqual({ total: 1500, percent: 25, price: 0, rate: 0, unsplit: 1500 });
    for (const [holding, price, needs] of [
      [{ cost: 50 }, quote("KO", "USD", 75), "SEK"],
      [{}, quote("KO", "USD", 75), "USD and SEK"],
      [{}, quote("VOLV-B.ST", "SEK", 300), "SEK"],
      [{ cost: 50, paid: { currency: "EUR", cost: 45 } }, quote("KO", "USD", 75), "SEK"],
    ] as const) {
      expect(one(holding, price)).toMatchObject({ needs });
      expect(one(holding, price)).not.toHaveProperty("gain");
    }
  });

  it("asks nothing of a holding that has no value", () => {
    const valued = valuePortfolio(portfolio({ holdings: [{ symbol: "GONE", shares: 1, cost: 5 }] }), book(), book(), NOW);
    expect(valued.holdings[0]).toEqual({ symbol: "GONE", shares: 1, cost: 5, missing: "no price" });
    expect(valued).not.toHaveProperty("gain");
  });

  it("points out costs that can't both be right, such as kronor typed as dollars", () => {
    expect(one({ cost: 600, paid: sek(600) }, quote("KO", "USD", 75)).oddRate).toEqual({ pair: "USD/SEK", bought: 1, now: 10 });
    expect(one({ cost: 50, paid: sek(6000) }, quote("KO", "USD", 75)).oddRate).toEqual({ pair: "USD/SEK", bought: 120, now: 10 });
    expect(one({ cost: 50, paid: sek(300) }, quote("KO", "USD", 75)).oddRate).toBeUndefined();
  });

  it("adds the holdings up, in percent of what they cost, and the parts make the whole", () => {
    const valued = valuePortfolio(
      portfolio({
        holdings: [{ symbol: "KO", shares: 10, cost: 50, paid: sek(600) }, { symbol: "VOLV-B.ST", shares: 10, cost: 400 }, { symbol: "PEP", shares: 1, paid: sek(1000) }, { symbol: "MCD", shares: 1 }],
        cash: [{ currency: "SEK", amount: 5000 }],
      }),
      book(quote("KO", "USD", 75), quote("VOLV-B.ST", "SEK", 300), quote("PEP", "USD", 150), quote("MCD", "USD", 300)),
      book(quote("USDSEK=X", "SEK", 10)),
      NOW,
    );
    // 6,000 + 4,000 + 1,000 kr paid; gains of 1,500, -1,000 and 500.
    expect(valued.gain).toEqual({ total: 1000, percent: (100 * 1000) / 11000, price: 2000, rate: -1500, unsplit: 500 });
    expect(valued.gain!.price + valued.gain!.rate + valued.gain!.unsplit).toBe(valued.gain!.total);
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
    const added = putHolding(held, { symbol: " tsla ", shares: "2,5", cost: "", paid: "" });
    expect(added.ok && added.portfolio.holdings.at(-1)).toEqual({ symbol: "TSLA", shares: 2.5 });
    const costed = putHolding(held, { symbol: "TSLA", shares: "1", cost: "210.4", paid: "" });
    expect(costed.ok && costed.portfolio.holdings.at(-1)).toEqual({ symbol: "TSLA", shares: 1, cost: 210.4 });
  });

  it("changes a holding in its place, its symbol too", () => {
    const edited = putHolding(held, { symbol: "KO", shares: "12", cost: "", paid: "" }, "KO");
    expect(edited.ok && edited.portfolio.holdings).toEqual([{ symbol: "KO", shares: 12 }, { symbol: "PEP", shares: 5 }]);
    const targeted = putHolding({ ...held, holdings: held.holdings.map((each) => ({ ...each, target: 0.1 })) }, { symbol: "KOF", shares: "12", cost: "", paid: "" }, "KO");
    expect(targeted.ok && targeted.portfolio.holdings[0]).toEqual({ symbol: "KOF", shares: 12, target: 0.1 });
    const renamed = putHolding(held, { symbol: "KOF", shares: "12", cost: "", paid: "" }, "KO");
    expect(renamed.ok && renamed.portfolio.holdings.map(({ symbol }) => symbol)).toEqual(["KOF", "PEP"]);
  });

  it("saves the cost in the base currency, and keeps one from another base while the average cost is the same", () => {
    const added = putHolding(held, { symbol: "TSLA", shares: "1", cost: "200", paid: "2 100,5" });
    expect(added.ok && added.portfolio.holdings.at(-1)).toEqual({ symbol: "TSLA", shares: 1, cost: 200, paid: { currency: "SEK", cost: 2100.5 } });
    const paid = { currency: "SEK", cost: 600 };
    const inDollars = { ...held, base: "USD", holdings: [{ symbol: "KO", shares: 10, cost: 60, paid }] };
    const edit = (shares: string, cost: string, base = "") => {
      const edited = putHolding(inDollars, { symbol: "KO", shares, cost, paid: base }, "KO");
      return edited.ok && edited.portfolio.holdings[0];
    };
    expect(edit("8", "60")).toEqual({ symbol: "KO", shares: 8, cost: 60, paid });
    expect(edit("12", "62")).toEqual({ symbol: "KO", shares: 12, cost: 62 });
    expect(edit("12", "62", "62")).toEqual({ symbol: "KO", shares: 12, cost: 62, paid: { currency: "USD", cost: 62 } });
    expect(errorOf(putHolding(held, { symbol: "TSLA", shares: "1", cost: "", paid: "x" }))).toBe("Type the average cost in SEK as a number above 0.");
    const cleared = putHolding({ ...held, holdings: [{ symbol: "KO", shares: 10, paid }] }, { symbol: "KO", shares: "10", cost: "", paid: "" }, "KO");
    expect(cleared.ok && cleared.portfolio.holdings[0]).toEqual({ symbol: "KO", shares: 10 });
  });

  it("keeps an imported holding's ISIN, and dates a price of your own when it changes", () => {
    const own = { name: "My Fund", price: 100, currency: "EUR", date: "2026-12-01" };
    const imported = { ...held, holdings: [{ symbol: "MYFUND", shares: 5, isin: "SE0001234567", own }] };
    const edit = (shares: string, price: string) => {
      const edited = putHolding(imported, { symbol: "MYFUND", shares, cost: "", paid: "", price }, "MYFUND");
      return edited.ok && edited.portfolio.holdings[0];
    };
    expect(edit("6", "100")).toEqual({ symbol: "MYFUND", shares: 6, isin: "SE0001234567", own });
    expect(edit("5", "110,5")).toEqual({ symbol: "MYFUND", shares: 5, isin: "SE0001234567", own: { ...own, price: 110.5, date: "2026-12-22" } });
    expect(edit("5", "")).toEqual({ symbol: "MYFUND", shares: 5, isin: "SE0001234567" });
    const added = putHolding(held, { symbol: "MYFUND", shares: "5", cost: "", paid: "", price: "20" });
    expect(added.ok && added.portfolio.holdings.at(-1)).toEqual({ symbol: "MYFUND", shares: 5, own: { price: 20, currency: "SEK", date: "2026-12-22" } });
    expect(errorOf(putHolding(held, { symbol: "MYFUND", shares: "5", cost: "", paid: "", price: "x" }))).toBe("Type the price as a number above 0.");
  });

  it("never holds a symbol twice, by adding or by renaming", () => {
    expect(errorOf(putHolding(held, { symbol: "ko", shares: "1", cost: "", paid: "" }))).toContain("KO is already here");
    expect(errorOf(putHolding(held, { symbol: "PEP", shares: "1", cost: "", paid: "" }, "KO"))).toContain("PEP is already here");
  });

  it("says what's wrong with what was typed", () => {
    expect(errorOf(putHolding(held, { symbol: "", shares: "1", cost: "", paid: "" }))).toBe("Type a symbol, e.g. TSLA.");
    expect(errorOf(putHolding(held, { symbol: "no good", shares: "1", cost: "", paid: "" }))).toBe("Invalid symbol: NO GOOD");
    expect(errorOf(putHolding(held, { symbol: "TSLA", shares: "", cost: "", paid: "" }))).toBe("Type the number of shares as a number above 0.");
    expect(errorOf(putHolding(held, { symbol: "TSLA", shares: "1", cost: "x", paid: "" }))).toBe("Type the average cost as a number above 0.");
  });

  it("holds as many symbols as one quote request takes, and still edits them", () => {
    const full = portfolio({ holdings: Array.from({ length: MAX_QUOTE_SYMBOLS }, (_, i) => ({ symbol: `S${i}`, shares: 1 })) });
    expect(errorOf(putHolding(full, { symbol: "TSLA", shares: "1", cost: "", paid: "" }))).toBe("A portfolio holds at most 50 symbols.");
    expect(putHolding(full, { symbol: "S3", shares: "2", cost: "", paid: "" }, "S3").ok).toBe(true);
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
