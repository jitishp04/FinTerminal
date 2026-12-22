import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkMatch, type MatchRow, matchRows } from "./portfolioMatch";
import type { Quote } from "./types";

const yahoo = vi.hoisted(() => ({ quotes: vi.fn(), isinSymbols: vi.fn() }));
vi.mock("./providers/quotes", () => ({ quotes: yahoo.quotes }));
vi.mock("./providers/yahoo", () => ({ isinSymbols: yahoo.isinSymbols }));

const quote = (symbol: string, currency: string, price: number): Quote => ({ symbol, name: `${symbol} name`, type: "EQUITY", currency, price });
// Made-up prices, with a dollar at 10 kronor and a pound at 13.
const YAHOO = [quote("KO", "USD", 70), quote("VOLV-B.ST", "SEK", 300), quote("VOD.L", "GBp", 100), quote("0P0001.ST", "SEK", 10), quote("USDSEK=X", "SEK", 10), quote("GBPSEK=X", "SEK", 13), quote("KO.DE", "EUR", 60)];
const ISINS: Record<string, string[]> = { FUND: ["0P0001.ST"], ELSEWHERE: ["KO.DE"] };

beforeEach(() => {
  yahoo.quotes.mockReset().mockImplementation(async (symbols: string[]) => YAHOO.filter(({ symbol }) => symbols.includes(symbol)));
  yahoo.isinSymbols.mockReset().mockImplementation(async (isin: string) => ISINS[isin] ?? []);
});

const row = (part: Partial<MatchRow>): MatchRow => ({ isin: "X", ticker: "KO", market: "XNYS", currency: "USD", price: 700, ...part });
const match = async (part: Partial<MatchRow>) => (await matchRows([row(part)], "SEK"))[0];

describe("matchRows", () => {
  it("takes the ticker on its exchange, in one request, when its currency and price fit", async () => {
    const rows = [row({}), row({ ticker: "VOLV B", market: "XSTO", currency: "SEK", price: 310 }), row({ ticker: "VOD", market: "XLON", currency: "GBP", price: 13 })];
    const matches = await matchRows(rows, "SEK");
    expect(matches.map(({ listing }) => [listing?.symbol, listing?.price])).toEqual([["KO", 700], ["VOLV-B.ST", 300], ["VOD.L", 13]]);
    expect(yahoo.quotes).toHaveBeenCalledTimes(1);
    expect(yahoo.isinSymbols).not.toHaveBeenCalled();
  });

  it("looks up the ISIN of a fund, or of a share on an exchange it doesn't know", async () => {
    expect((await match({ isin: "FUND", ticker: "Some Fund A", market: "FUND", currency: "SEK", price: 10.1 })).listing?.symbol).toBe("0P0001.ST");
  });

  it("doesn't take the same letters at another price, or the ISIN's listing in another currency", async () => {
    const elsewhere = await match({ isin: "ELSEWHERE", price: 90 });
    expect(elsewhere.listing).toBeUndefined();
    expect(elsewhere.others.map(({ symbol }) => symbol)).toEqual(["KO", "KO.DE"]);
    // No rate was asked for, so there's no price to compare.
    expect(elsewhere.others[1]).not.toHaveProperty("price");
  });

  it("has nothing for what Yahoo doesn't know", async () => {
    expect(await match({ isin: "UNKNOWN", ticker: "NOPE" })).toEqual({ isin: "UNKNOWN", others: [] });
  });

  it("keeps the symbol chosen before, whatever its price", async () => {
    expect((await match({ symbol: "VOLV-B.ST" })).listing?.symbol).toBe("VOLV-B.ST");
    expect(await match({ symbol: "NOPE" })).toEqual({ isin: "X", others: [] });
    expect(yahoo.isinSymbols).not.toHaveBeenCalled();
  });
});

describe("checkMatch", () => {
  it("keeps only what matching needs", () => {
    expect(checkMatch({ currency: "SEK", rows: [{ ...row({}), shares: 10, cost: 5 }] })).toEqual({ currency: "SEK", rows: [row({})] });
  });

  it("names what's wrong", () => {
    for (const [body, message] of [
      [undefined, "Send the rows as"],
      [{ currency: "SEK", rows: [] }, "Send the rows as"],
      [{ currency: "kr", rows: [row({})] }, "Send the rows as"],
      [{ currency: "SEK", rows: [null] }, "Each row needs"],
      [{ currency: "SEK", rows: [{ ...row({}), price: "700" }] }, "Each row needs"],
      [{ currency: "SEK", rows: [row({ symbol: "no good" })] }, "Invalid symbol: no good"],
      [{ currency: "SEK", rows: Array.from({ length: 51 }, () => row({})) }, "at most 50 symbols, and this file has 51"],
    ] as const) {
      expect(() => checkMatch(body), message).toThrow(message);
    }
  });
});
